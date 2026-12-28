/**
 * RETRACE Public Web URL Validator
 *
 * Implements Section 16 Security Boundaries:
 * - Requires strict HTTPS
 * - Rejects HTTP, javascript:, data:, file:
 * - Rejects localhost, 127.0.0.1, ::1, RFC1918, cloud metadata
 */

import { WebUrlInfo } from './types';
import { validateTargetUrl } from '@/lib/security/urlValidator';

export interface WebUrlValidationResult {
  valid: boolean;
  reason?: string;
  blockedType?: 'ssrf' | 'protocol' | 'host' | 'malformed';
  info?: WebUrlInfo;
}

export function validatePublicWebUrl(rawUrl: string): WebUrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return {
      valid: false,
      reason: 'Missing or empty URL provided.',
      blockedType: 'malformed',
    };
  }

  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();

  // 1. Unsafe protocols
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:')
  ) {
    return {
      valid: false,
      reason: 'Rejected unsafe protocol scheme. HTTPS is mandatory.',
      blockedType: 'protocol',
    };
  }

  // 2. Parse URL
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: 'Malformed URL: Could not parse standard URL components.',
      blockedType: 'malformed',
    };
  }

  // 3. Strict HTTPS enforcement
  if (parsedUrl.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'Insecure protocol: RETRACE requires HTTPS for external web metadata queries.',
      blockedType: 'protocol',
    };
  }

  // 4. SSRF and IP address filtering
  const boundaryCheck = validateTargetUrl(trimmed);
  if (!boundaryCheck.valid) {
    return {
      valid: false,
      reason: `SSRF boundary filter blocked URL: ${boundaryCheck.reason}`,
      blockedType: 'ssrf',
    };
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const canonicalUrl = parsedUrl.origin + parsedUrl.pathname + parsedUrl.search;

  return {
    valid: true,
    info: {
      url: trimmed,
      hostname,
      protocol: parsedUrl.protocol,
      canonicalUrl,
    },
  };
}
