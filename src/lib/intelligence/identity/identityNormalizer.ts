/**
 * RETRACE Identity Normalizer
 *
 * Implements Section 5 Canonicalization Rules:
 * - Wikipedia: normalize language + article URL + page ID where available.
 * - GitHub: normalize lowercase owner / repository.
 * - Public Web: normalize scheme, hostname, path. Strip harmless marketing trackers
 *   (utm_*, fbclid, gclid, etc.) while preserving identity-bearing query parameters.
 * - Files: normalize lowercase SHA-256 hash.
 * - Domain containment: Never canonicalize across distinct domains (e.g. www.example.com !== example.com).
 */

const SAFE_STRIP_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'zanpid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'ref',
  'source',
]);

/**
 * Normalizes a GitHub repository canonical identity.
 * Format: github.com/{owner}/{repo} (lowercase)
 */
export function normalizeGitHubIdentity(
  input: string,
  explicitOwner?: string,
  explicitRepo?: string
): { canonicalIdentity: string; owner: string; repo: string } | null {
  if (explicitOwner && explicitRepo) {
    const o = explicitOwner.trim().toLowerCase();
    const r = explicitRepo.trim().toLowerCase();
    return {
      canonicalIdentity: `github.com/${o}/${r}`,
      owner: o,
      repo: r,
    };
  }

  try {
    const raw = input.trim();
    const urlStr = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
    const parsed = new URL(urlStr);
    if (!parsed.hostname.toLowerCase().endsWith('github.com')) {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const o = parts[0].toLowerCase();
    const r = parts[1].replace(/\.git$/i, '').toLowerCase();
    return {
      canonicalIdentity: `github.com/${o}/${r}`,
      owner: o,
      repo: r,
    };
  } catch {
    return null;
  }
}

/**
 * Normalizes a Wikipedia page canonical identity.
 * Format: {lang}.wikipedia.org/wiki/{title}
 */
export function normalizeWikipediaIdentity(
  input: string,
  pageId?: string
): { canonicalIdentity: string; lang: string; title: string; pageId?: string } | null {
  try {
    const raw = input.trim();
    const urlStr = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
    const parsed = new URL(urlStr);
    const hostMatch = parsed.hostname.toLowerCase().match(/^([a-z0-9-]+)\.wikipedia\.org$/);
    if (!hostMatch) return null;

    const lang = hostMatch[1];
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    if (pathParts.length < 2 || pathParts[0] !== 'wiki') return null;

    const articleTitle = decodeURIComponent(pathParts.slice(1).join('/')).replace(/_/g, ' ');
    const canonicalTitle = encodeURIComponent(articleTitle.replace(/ /g, '_'));

    const canonicalIdentity = pageId
      ? `${lang}.wikipedia.org/wiki/${canonicalTitle}#pageid:${pageId}`
      : `${lang}.wikipedia.org/wiki/${canonicalTitle}`;
    return {
      canonicalIdentity,
      lang,
      title: articleTitle,
      pageId: pageId ? String(pageId) : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Normalizes a Public Web Page canonical URL without crossing domains.
 * Format: {scheme}://{hostname}{pathname}[?query]
 */
export function normalizeWebIdentity(input: string): {
  canonicalIdentity: string;
  hostname: string;
  pathname: string;
  canonicalUrl: string;
} | null {
  try {
    const raw = input.trim();
    const urlStr = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
    const parsed = new URL(urlStr);

    const hostname = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname || '/';

    // Filter out marketing tracking parameters, preserve functional parameters
    const cleanParams = new URLSearchParams();
    parsed.searchParams.forEach((val, key) => {
      if (!SAFE_STRIP_QUERY_PARAMS.has(key.toLowerCase())) {
        cleanParams.append(key, val);
      }
    });

    cleanParams.sort();
    const queryString = cleanParams.toString() ? `?${cleanParams.toString()}` : '';

    const canonicalUrl = `https://${hostname}${pathname}${queryString}`;
    const canonicalIdentity = canonicalUrl;

    return {
      canonicalIdentity,
      hostname,
      pathname,
      canonicalUrl,
    };
  } catch {
    return null;
  }
}

/**
 * Normalizes a local or uploaded file identity.
 * Uses lowercase SHA-256 integrity hash as primary identity anchor.
 */
export function normalizeFileIdentity(
  sha256: string,
  filename?: string
): { canonicalIdentity: string; sha256: string; filename: string } {
  const cleanHash = sha256.trim().toLowerCase();
  const cleanName = (filename || 'unnamed_file').trim();
  return {
    canonicalIdentity: `local://file/${cleanHash}`,
    sha256: cleanHash,
    filename: cleanName,
  };
}
