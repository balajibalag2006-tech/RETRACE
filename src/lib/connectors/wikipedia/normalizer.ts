/**
 * RETRACE Wikipedia Normalizer
 *
 * Sanitizes untrusted MediaWiki API payloads and maps them into
 * strictly normalized internal representations.
 *
 * Epistemic Rules:
 * - Never fabricate missing fields. If a field is unavailable, assign 'UNKNOWN'.
 * - Do not assume earliest revision is the "original creator" — only label as
 *   "Earliest revision found in retrieved history".
 * - Sanitize all user/comment strings to prevent HTML/XSS injection.
 */

import {
  MediaWikiPageRaw,
  MediaWikiRevisionRaw,
  NormalizedWikipediaPage,
  NormalizedWikipediaRevision,
} from './types';

/**
 * Strips HTML tags, script elements, and dangerous control characters from raw API strings.
 */
export function sanitizeText(text?: string | null): string {
  if (text === undefined || text === null) return 'UNKNOWN';
  if (typeof text !== 'string') return 'UNKNOWN';

  const trimmed = text.trim();
  if (trimmed === '') return 'UNKNOWN';

  // Strip script tags and HTML tags safely
  const cleaned = trimmed
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  return cleaned || 'UNKNOWN';
}

/**
 * Normalizes a single raw MediaWiki revision.
 */
export function normalizeRevision(
  raw: MediaWikiRevisionRaw,
  observedAt: string
): NormalizedWikipediaRevision {
  const revisionId = raw.revid ? String(raw.revid) : 'UNKNOWN';
  const parentRevisionId = raw.parentid ? String(raw.parentid) : undefined;
  const author = raw.user ? sanitizeText(raw.user) : 'UNKNOWN';
  const isAnonymous = Boolean(raw.anon);
  const timestamp = raw.timestamp || 'UNKNOWN';
  const byteSize = typeof raw.size === 'number' && !isNaN(raw.size) ? raw.size : undefined;
  const comment = raw.comment !== undefined && raw.comment !== null ? sanitizeText(raw.comment) : 'UNKNOWN';
  const isMinor = Boolean(raw.minor);

  return {
    revisionId,
    parentRevisionId,
    author,
    isAnonymous,
    timestamp,
    byteSize,
    comment,
    isMinor,
    observedAt,
  };
}

/**
 * Normalizes a MediaWiki page and its retrieved revisions.
 */
export function normalizePage(
  rawPage: MediaWikiPageRaw,
  language: string,
  hasMore: boolean,
  observedAt: string
): NormalizedWikipediaPage {
  const pageId = rawPage.pageid ? String(rawPage.pageid) : 'UNKNOWN';
  const title = sanitizeText(rawPage.title);
  const canonicalUrl =
    rawPage.canonicalurl ||
    `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  const namespace = typeof rawPage.ns === 'number' ? rawPage.ns : 0;

  const rawRevisions = Array.isArray(rawPage.revisions) ? rawPage.revisions : [];
  const normalizedRevisions = rawRevisions.map((rev) => normalizeRevision(rev, observedAt));

  // Sort chronologically ascending (oldest first, newest last) for timeline reconstruction
  normalizedRevisions.sort((a, b) => {
    const timeA = new Date(a.timestamp).getTime();
    const timeB = new Date(b.timestamp).getTime();
    if (isNaN(timeA) || isNaN(timeB)) return 0;
    return timeA - timeB;
  });

  const earliestRevisionDate =
    normalizedRevisions.length > 0 ? normalizedRevisions[0].timestamp : 'UNKNOWN';
  const latestRevisionDate =
    normalizedRevisions.length > 0
      ? normalizedRevisions[normalizedRevisions.length - 1].timestamp
      : 'UNKNOWN';

  return {
    pageId,
    title,
    canonicalUrl,
    language,
    namespace,
    earliestRevisionDate,
    latestRevisionDate,
    totalRevisionsRetrieved: normalizedRevisions.length,
    hasMoreRevisions: hasMore,
    revisions: normalizedRevisions,
  };
}
