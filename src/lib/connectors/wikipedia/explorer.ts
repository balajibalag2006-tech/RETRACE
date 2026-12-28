/**
 * RETRACE Wikipedia Explorer Helpers (Phase 6)
 *
 * Official MediaWiki API read-only utilities:
 * - Article summary & official Edit on Wikipedia URL builder
 * - On-demand historical revision content retrieval
 * - Evidence-supported revert detection
 * - Public contributor statistics & year/month distribution
 *
 * Epistemic Guarantees:
 * - Never auto-publishes edits or collects passwords.
 * - Editor identity is strictly public pseudonym / IP as reported by MediaWiki.
 * - Revert flags are derived strictly from tags, SHA-1 matches, or explicit edit summaries.
 */

import { MediaWikiRevisionRaw } from './types';

export interface WikipediaArticleSummary {
  title: string;
  extract: string;
  pageUrl: string;
  editUrl: string;
  language: string;
}

export interface WikipediaContributorStat {
  editor: string;
  editCount: number;
  minorEdits: number;
  revertsDetected: number;
  earliestEdit: string;
  latestEdit: string;
}

export interface WikipediaRevisionContentResult {
  success: boolean;
  revisionId: string;
  timestamp?: string;
  user?: string;
  comment?: string;
  size?: number;
  content?: string;
  error?: string;
}

/**
 * Generates the official Wikipedia edit URL so users can explicitly edit on Wikipedia.
 */
export function buildOfficialWikipediaEditUrl(canonicalUrl: string): string | null {
  try {
    const parsed = new URL(canonicalUrl);
    if (!parsed.hostname.toLowerCase().endsWith('wikipedia.org')) return null;
    const match = parsed.pathname.match(/^\/wiki\/(.+)$/);
    if (!match) return null;
    const title = decodeURIComponent(match[1]);
    return `${parsed.origin}/w/index.php?title=${encodeURIComponent(title)}&action=edit`;
  } catch {
    return null;
  }
}

/**
 * Extracts language + title + MediaWiki API endpoint from a canonical Wikipedia URL.
 */
export function parseCanonicalWikipediaRef(canonicalUrl: string): {
  language: string;
  title: string;
  apiEndpoint: string;
} | null {
  try {
    const parsed = new URL(canonicalUrl);
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('wikipedia.org')) return null;
    const match = parsed.pathname.match(/^\/wiki\/(.+)$/);
    if (!match) return null;
    const language = host.split('.')[0] || 'en';
    return {
      language,
      title: decodeURIComponent(match[1]).replace(/_/g, ' '),
      apiEndpoint: `${parsed.origin}/w/api.php`,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches article summary extract via official MediaWiki API.
 */
export async function fetchWikipediaSummary(
  canonicalUrl: string,
  signal?: AbortSignal
): Promise<WikipediaArticleSummary | null> {
  const ref = parseCanonicalWikipediaRef(canonicalUrl);
  if (!ref) return null;

  const url = new URL(ref.apiEndpoint);
  url.searchParams.set('action', 'query');
  url.searchParams.set('prop', 'extracts|info');
  url.searchParams.set('exintro', '1');
  url.searchParams.set('explaintext', '1');
  url.searchParams.set('inprop', 'url');
  url.searchParams.set('titles', ref.title);
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');

  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages) return null;
    const page = pages[Object.keys(pages)[0]];
    if (!page || page.missing !== undefined) return null;
    return {
      title: page.title || ref.title,
      extract: typeof page.extract === 'string' ? page.extract : '',
      pageUrl: page.canonicalurl || canonicalUrl,
      editUrl: buildOfficialWikipediaEditUrl(page.canonicalurl || canonicalUrl) || canonicalUrl,
      language: ref.language,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches the historical wikitext content of a single revision on demand.
 */
export async function fetchWikipediaRevisionContent(
  canonicalUrl: string,
  revisionId: string,
  signal?: AbortSignal
): Promise<WikipediaRevisionContentResult> {
  const ref = parseCanonicalWikipediaRef(canonicalUrl);
  if (!ref) {
    return { success: false, revisionId, error: 'Invalid Wikipedia canonical URL.' };
  }

  const url = new URL(ref.apiEndpoint);
  url.searchParams.set('action', 'query');
  url.searchParams.set('prop', 'revisions');
  url.searchParams.set('revids', revisionId);
  url.searchParams.set('rvprop', 'ids|timestamp|user|comment|size|content');
  url.searchParams.set('rvslots', 'main');
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');

  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) {
      return { success: false, revisionId, error: `MediaWiki API returned HTTP ${res.status}.` };
    }
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages) {
      return { success: false, revisionId, error: 'Malformed MediaWiki response.' };
    }
    const page = pages[Object.keys(pages)[0]];
    const rev = page?.revisions?.[0];
    if (!rev) {
      return { success: false, revisionId, error: 'Revision content unavailable or suppressed.' };
    }
    const content =
      rev.slots?.main?.['*'] ??
      rev.slots?.main?.content ??
      rev['*'] ??
      '';
    return {
      success: true,
      revisionId: String(rev.revid || revisionId),
      timestamp: rev.timestamp,
      user: rev.user || 'UNKNOWN',
      comment: rev.comment || '',
      size: typeof rev.size === 'number' ? rev.size : undefined,
      content: String(content),
    };
  } catch (err) {
    return {
      success: false,
      revisionId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Detects evidence-supported reverts using MediaWiki tags, summary markers, or prior SHA-1 matches.
 */
export function isLikelyRevertRevision(
  rev: { comment?: string; tags?: string[]; sha1?: string },
  seenSha1s?: Set<string>
): boolean {
  const tags = (rev.tags || []).map((t) => t.toLowerCase());
  if (tags.some((t) => t.includes('revert') || t.includes('rollback') || t.includes('undo'))) {
    return true;
  }
  const comment = (rev.comment || '').toLowerCase();
  if (/\b(reverted|rvv?|undid revision|rollback)\b/.test(comment)) {
    return true;
  }
  if (rev.sha1 && seenSha1s && seenSha1s.has(rev.sha1)) {
    return true;
  }
  return false;
}

/**
 * Aggregates public contributor statistics from retrieved revisions.
 */
export function computeWikipediaContributorStats(
  revisions: Pick<MediaWikiRevisionRaw, 'user' | 'timestamp' | 'minor' | 'comment' | 'tags' | 'sha1'>[]
): WikipediaContributorStat[] {
  const map = new Map<string, WikipediaContributorStat>();
  const seenSha1s = new Set<string>();

  const chronological = [...revisions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  for (const rev of chronological) {
    const editor = rev.user && rev.user.trim() ? rev.user.trim() : 'UNKNOWN';
    const isRevert = isLikelyRevertRevision(rev, seenSha1s);
    if (rev.sha1) seenSha1s.add(rev.sha1);

    const existing = map.get(editor);
    if (!existing) {
      map.set(editor, {
        editor,
        editCount: 1,
        minorEdits: rev.minor ? 1 : 0,
        revertsDetected: isRevert ? 1 : 0,
        earliestEdit: rev.timestamp,
        latestEdit: rev.timestamp,
      });
    } else {
      existing.editCount += 1;
      if (rev.minor) existing.minorEdits += 1;
      if (isRevert) existing.revertsDetected += 1;
      if (rev.timestamp < existing.earliestEdit) existing.earliestEdit = rev.timestamp;
      if (rev.timestamp > existing.latestEdit) existing.latestEdit = rev.timestamp;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.editCount - a.editCount);
}
