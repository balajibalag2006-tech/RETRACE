/**
 * RETRACE Wikipedia URL Validator
 *
 * Validates, normalizes, and extracts article metadata from user-supplied Wikipedia URLs.
 * Reuses RETRACE's URL security validator to guarantee SSRF protection,
 * blocking private IPs, localhost, metadata endpoints, and non-HTTPS protocols.
 */

import { validateTargetUrl } from '@/lib/security/urlValidator';
import { WikipediaUrlInfo } from './types';

export interface WikipediaValidationResult {
  valid: boolean;
  info?: WikipediaUrlInfo;
  reason?: string;
  blockedType?: string;
}

// Strict regex for valid Wikipedia language subdomains (e.g., 'en', 'fr', 'de', 'es', 'zh', 'simple', 'zh-classical')
const WIKIPEDIA_HOST_REGEX = /^([a-z]{2,10}(?:-[a-z0-9]+)?)\.wikipedia\.org$/i;

/**
 * Validates and normalizes a Wikipedia URL.
 */
export function validateWikipediaUrl(inputUrl: string): WikipediaValidationResult {
  if (!inputUrl || typeof inputUrl !== 'string' || inputUrl.trim() === '') {
    return {
      valid: false,
      reason: 'Wikipedia URL must not be empty.',
      blockedType: 'malformed',
    };
  }

  const trimmed = inputUrl.trim();

  // 1. Run core SSRF & protocol validator first
  const baseValidation = validateTargetUrl(trimmed);
  if (!baseValidation.valid) {
    return {
      valid: false,
      reason: baseValidation.reason,
      blockedType: baseValidation.blockedType,
    };
  }

  // 2. Parse URL safely
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: 'Failed to parse URL structure.',
      blockedType: 'malformed',
    };
  }

  // Enforce HTTPS
  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'Only secure HTTPS Wikipedia URLs are permitted.',
      blockedType: 'protocol',
    };
  }

  // 3. Verify Wikipedia domain allowlist
  const hostname = parsed.hostname.toLowerCase();
  const hostMatch = hostname.match(WIKIPEDIA_HOST_REGEX);
  if (!hostMatch) {
    return {
      valid: false,
      reason: `Host '${hostname}' is not a recognized Wikipedia language domain (e.g., en.wikipedia.org).`,
      blockedType: 'domain_not_allowed',
    };
  }

  const language = hostMatch[1].toLowerCase();

  // 4. Extract article title
  let rawTitle = '';
  const pathname = parsed.pathname;

  if (pathname.startsWith('/wiki/')) {
    rawTitle = pathname.slice(6);
  } else if (
    pathname === '/w/index.php' ||
    pathname.startsWith('/w/index.php')
  ) {
    rawTitle = parsed.searchParams.get('title') || '';
  } else {
    return {
      valid: false,
      reason: 'URL path is not a recognized Wikipedia article route (/wiki/Title or /w/index.php?title=Title).',
      blockedType: 'invalid_path',
    };
  }

  if (!rawTitle || rawTitle.trim() === '') {
    return {
      valid: false,
      reason: 'No article title found in Wikipedia URL.',
      blockedType: 'missing_title',
    };
  }

  // Decode URI components safely and normalize title
  let decodedTitle: string;
  try {
    decodedTitle = decodeURIComponent(rawTitle.replace(/_/g, ' ')).trim();
  } catch {
    return {
      valid: false,
      reason: 'Malformed title encoding in Wikipedia URL.',
      blockedType: 'malformed_title',
    };
  }

  // Filter out any control chars or excessive length
  if (decodedTitle.length > 255 || /[\u0000-\u001F\u007F]/.test(decodedTitle)) {
    return {
      valid: false,
      reason: 'Invalid article title character sequence or length exceeded.',
      blockedType: 'invalid_title',
    };
  }

  // Canonicalize title for Wikipedia URL formatting (spaces become underscores)
  const canonicalPathTitle = encodeURIComponent(decodedTitle.replace(/ /g, '_'));
  const canonicalUrl = `https://${language}.wikipedia.org/wiki/${canonicalPathTitle}`;
  const apiEndpoint = `https://${language}.wikipedia.org/w/api.php`;

  const info: WikipediaUrlInfo = {
    rawUrl: trimmed,
    canonicalUrl,
    hostname,
    language,
    title: decodedTitle,
    apiEndpoint,
  };

  return {
    valid: true,
    info,
  };
}
