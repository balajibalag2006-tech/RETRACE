/**
 * RETRACE Social Media Platform URL Detection & Normalization
 *
 * Reliable, SSRF-safe detection for:
 * Instagram, Facebook, YouTube, X (Twitter), LinkedIn, Reddit.
 *
 * Security guarantees:
 * - Rejects impersonating domains (e.g. instagram.com.attacker.com, evil-instagram.com).
 * - Rejects non-HTTP(S) schemes, embedded credentials, localhost, and private IPs.
 * - Strips tracking parameters (igsh, igshid, utm_*, fbclid, etc.) safely.
 * - Never routes recognized social media URLs to the generic Public Web fetcher.
 */

import { validateTargetUrl } from '@/lib/security/urlValidator';

export type DetectedSocialPlatform =
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'x'
  | 'linkedin'
  | 'reddit';

export interface SocialUrlDetectionResult {
  detected: boolean;
  valid: boolean;
  platform?: DetectedSocialPlatform;
  platformLabel?: string;
  contentType?: 'Post' | 'Reel' | 'IGTV' | 'Video' | 'Profile' | 'Thread' | 'Unknown';
  shortcode?: string;
  canonicalUrl?: string;
  originalUrl: string;
  strippedTrackingParams: string[];
  errorCode?: 'INVALID_INSTAGRAM_URL' | 'INVALID_INPUT' | 'SECURITY_BLOCKED';
  errorReason?: string;
  isImpersonationAttempt?: boolean;
}

const TRACKING_PARAMS = new Set([
  'igsh',
  'igshid',
  'fbclid',
  'ref',
  'ref_src',
  'ref_url',
  's',
  't',
  'si',
  'feature',
  'share_id',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
]);

const INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
]);

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'fb.watch',
]);

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
]);

const X_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
]);

const LINKEDIN_HOSTS = new Set([
  'linkedin.com',
  'www.linkedin.com',
  'm.linkedin.com',
]);

const REDDIT_HOSTS = new Set([
  'reddit.com',
  'www.reddit.com',
  'old.reddit.com',
  'redd.it',
]);

const SHORTCODE_REGEX = /^[A-Za-z0-9_-]{4,64}$/;

/**
 * Strips known tracking parameters while returning the list of removed parameter names.
 */
function stripTrackingParams(url: URL, stripAllQuery = false): string[] {
  const removed: string[] = [];
  const keys = Array.from(url.searchParams.keys());
  for (const key of keys) {
    const lower = key.toLowerCase();
    if (stripAllQuery || TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) {
      removed.push(key);
      url.searchParams.delete(key);
    }
  }
  url.hash = '';
  return removed;
}

/**
 * Parses and strictly validates an Instagram URL.
 * Supports:
 * - instagram.com/p/<shortcode>/
 * - instagram.com/reel/<shortcode>/
 * - instagram.com/reels/<shortcode>/
 * - instagram.com/tv/<shortcode>/
 * - www.instagram.com/p/<shortcode>/
 * - www.instagram.com/reel/<shortcode>/
 * - www.instagram.com/<username>/p/<shortcode>/
 * - www.instagram.com/<username>/reel/<shortcode>/
 */
export function parseInstagramUrl(rawInput: string): SocialUrlDetectionResult {
  const originalUrl = (rawInput || '').trim();
  if (!originalUrl) {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'INVALID_INSTAGRAM_URL',
      errorReason: 'Please enter an Instagram post or reel URL.',
    };
  }

  const securityCheck = validateTargetUrl(originalUrl);
  if (!securityCheck.valid) {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'SECURITY_BLOCKED',
      errorReason: securityCheck.reason || 'URL blocked by RETRACE security boundary.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'INVALID_INSTAGRAM_URL',
      errorReason: 'Malformed URL format.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'INVALID_INSTAGRAM_URL',
      errorReason: 'Only HTTPS Instagram URLs are allowed.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'SECURITY_BLOCKED',
      errorReason: 'URLs with embedded credentials are strictly rejected.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();

  if (!INSTAGRAM_HOSTS.has(hostname)) {
    const looksLikeImpersonation =
      hostname.includes('instagram') || hostname.includes('instagr.am');
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: looksLikeImpersonation ? 'SECURITY_BLOCKED' : 'INVALID_INSTAGRAM_URL',
      isImpersonationAttempt: looksLikeImpersonation,
      errorReason: looksLikeImpersonation
        ? `Host '${hostname}' is not an official Instagram domain (impersonation blocked).`
        : `Host '${hostname}' is not Instagram.`,
    };
  }

  const strippedTrackingParams = stripTrackingParams(parsed, true);
  const segments = parsed.pathname.split('/').filter(Boolean);

  // /p/<shortcode>, /reel/<shortcode>, /reels/<shortcode>, /tv/<shortcode>
  let kindSegment = segments[0]?.toLowerCase();
  let shortcodeCandidate = segments[1];

  // /<username>/p/<shortcode> or /<username>/reel/<shortcode>
  if (
    segments.length >= 3 &&
    ['p', 'reel', 'reels', 'tv'].includes(segments[1].toLowerCase())
  ) {
    kindSegment = segments[1].toLowerCase();
    shortcodeCandidate = segments[2];
  }

  if (kindSegment && ['p', 'reel', 'reels', 'tv'].includes(kindSegment)) {
    if (!shortcodeCandidate || !SHORTCODE_REGEX.test(shortcodeCandidate)) {
      return {
        detected: true,
        valid: false,
        platform: 'instagram',
        platformLabel: 'Instagram',
        contentType: 'Unknown',
        originalUrl,
        strippedTrackingParams,
        errorCode: 'INVALID_INSTAGRAM_URL',
        errorReason: 'Instagram post/reel URL is missing a valid shortcode identifier.',
      };
    }

    const normalizedKind = kindSegment === 'reels' ? 'reel' : kindSegment;
    const contentType: SocialUrlDetectionResult['contentType'] =
      normalizedKind === 'p' ? 'Post' : normalizedKind === 'reel' ? 'Reel' : 'IGTV';
    const canonicalUrl = `https://www.instagram.com/${normalizedKind}/${shortcodeCandidate}/`;

    return {
      detected: true,
      valid: true,
      platform: 'instagram',
      platformLabel: 'Instagram',
      contentType,
      shortcode: shortcodeCandidate,
      canonicalUrl,
      originalUrl,
      strippedTrackingParams,
    };
  }

  // Valid Instagram domain, unrecognized/profile path
  if (segments.length === 1 && /^[A-Za-z0-9._]{1,30}$/.test(segments[0])) {
    return {
      detected: true,
      valid: true,
      platform: 'instagram',
      platformLabel: 'Instagram',
      contentType: 'Profile',
      canonicalUrl: `https://www.instagram.com/${segments[0]}/`,
      originalUrl,
      strippedTrackingParams,
    };
  }

  return {
    detected: true,
    valid: false,
    platform: 'instagram',
    platformLabel: 'Instagram',
    contentType: 'Unknown',
    originalUrl,
    strippedTrackingParams,
    errorCode: 'INVALID_INSTAGRAM_URL',
    errorReason: 'Unsupported Instagram URL path. Supported formats: /p/<code>/, /reel/<code>/, /tv/<code>/.',
  };
}

/**
 * Detects whether a URL belongs to any supported social media platform
 * (Instagram, Facebook, YouTube, X, LinkedIn, Reddit) and normalizes it safely.
 */
export function detectSocialPlatform(rawInput: string): SocialUrlDetectionResult {
  const originalUrl = (rawInput || '').trim();
  if (!originalUrl) {
    return { detected: false, valid: false, originalUrl, strippedTrackingParams: [] };
  }

  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return { detected: false, valid: false, originalUrl, strippedTrackingParams: [] };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { detected: false, valid: false, originalUrl, strippedTrackingParams: [] };
  }

  const host = parsed.hostname.toLowerCase();

  if (INSTAGRAM_HOSTS.has(host)) {
    return parseInstagramUrl(originalUrl);
  }

  // Flag obvious impersonation of Instagram
  if (host.includes('instagram') && !INSTAGRAM_HOSTS.has(host)) {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'SECURITY_BLOCKED',
      isImpersonationAttempt: true,
      errorReason: `Host '${host}' appears to impersonate Instagram and was rejected.`,
    };
  }

  const securityCheck = validateTargetUrl(originalUrl);
  if (!securityCheck.valid) {
    return {
      detected: false,
      valid: false,
      originalUrl,
      strippedTrackingParams: [],
      errorCode: 'SECURITY_BLOCKED',
      errorReason: securityCheck.reason || 'URL blocked by security policy.',
    };
  }

  const strippedTrackingParams = stripTrackingParams(parsed, false);

  if (FACEBOOK_HOSTS.has(host)) {
    return {
      detected: true,
      valid: true,
      platform: 'facebook',
      platformLabel: 'Facebook',
      contentType: parsed.pathname.includes('/reel') ? 'Reel' : parsed.pathname.includes('/video') || host === 'fb.watch' ? 'Video' : 'Post',
      canonicalUrl: parsed.toString(),
      originalUrl,
      strippedTrackingParams,
    };
  }

  if (YOUTUBE_HOSTS.has(host)) {
    const videoId = host === 'youtu.be'
      ? parsed.pathname.split('/').filter(Boolean)[0]
      : parsed.searchParams.get('v') || (parsed.pathname.includes('/shorts/') ? parsed.pathname.split('/shorts/')[1]?.split('/')[0] : undefined);
    return {
      detected: true,
      valid: true,
      platform: 'youtube',
      platformLabel: 'YouTube',
      contentType: 'Video',
      shortcode: videoId,
      canonicalUrl: parsed.toString(),
      originalUrl,
      strippedTrackingParams,
    };
  }

  if (X_HOSTS.has(host)) {
    const statusMatch = parsed.pathname.match(/\/status\/(\d+)/);
    return {
      detected: true,
      valid: true,
      platform: 'x',
      platformLabel: 'X (Twitter)',
      contentType: statusMatch ? 'Post' : 'Profile',
      shortcode: statusMatch?.[1],
      canonicalUrl: parsed.toString().replace(/^(https?:\/\/)(?:www\.|mobile\.)?twitter\.com/i, '$1x.com'),
      originalUrl,
      strippedTrackingParams,
    };
  }

  if (LINKEDIN_HOSTS.has(host)) {
    return {
      detected: true,
      valid: true,
      platform: 'linkedin',
      platformLabel: 'LinkedIn',
      contentType: parsed.pathname.includes('/posts/') || parsed.pathname.includes('/feed/update/') ? 'Post' : 'Profile',
      canonicalUrl: parsed.toString(),
      originalUrl,
      strippedTrackingParams,
    };
  }

  if (REDDIT_HOSTS.has(host)) {
    const postMatch = parsed.pathname.match(/\/comments\/([A-Za-z0-9]+)/);
    return {
      detected: true,
      valid: true,
      platform: 'reddit',
      platformLabel: 'Reddit',
      contentType: postMatch ? 'Thread' : 'Unknown',
      shortcode: postMatch?.[1],
      canonicalUrl: parsed.toString(),
      originalUrl,
      strippedTrackingParams,
    };
  }

  return {
    detected: false,
    valid: false,
    originalUrl,
    strippedTrackingParams: [],
  };
}

/**
 * Fast helper used by generic Public Web connector to avoid hijacking social URLs.
 */
export function isRecognizedSocialMediaUrl(rawInput: string): boolean {
  const res = detectSocialPlatform(rawInput);
  return res.detected || Boolean(res.isImpersonationAttempt);
}
