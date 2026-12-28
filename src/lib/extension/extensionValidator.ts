/**
 * RETRACE Extension Ingestion Security Validator
 * Validates untrusted payload transfers from the browser extension before intake.
 */

import { validateTargetUrl } from '@/lib/security/urlValidator';
import { ExtensionIncomingPayload, ExtensionValidationResult } from './extensionTypes';

export const MAX_EXTENSION_PAYLOAD_BYTES = 64 * 1024; // 64 KB
export const MAX_TITLE_CHARS = 200;
export const MAX_DESC_CHARS = 500;
export const MAX_AUTHOR_CHARS = 100;

function sanitizeText(str?: string, maxLen?: number): string {
  if (!str || typeof str !== 'string') return '';
  // Strip HTML / script tags
  let cleaned = str.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  cleaned = cleaned.replace(/<[^>]+>/g, '');
  // Remove control characters except standard whitespace
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  cleaned = cleaned.trim();
  if (maxLen && cleaned.length > maxLen) {
    cleaned = cleaned.slice(0, maxLen).trim();
  }
  return cleaned;
}

export function validateExtensionPayload(raw: unknown): ExtensionValidationResult {
  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      error: 'Malformed payload: Root object is required.',
      rejectionCode: 'MALFORMED_FIELDS',
    };
  }

  // Byte size boundary check
  const serialized = JSON.stringify(raw);
  const byteSize = new TextEncoder().encode(serialized).length;
  if (byteSize > MAX_EXTENSION_PAYLOAD_BYTES) {
    return {
      valid: false,
      error: `Payload exceeds maximum permitted size (${byteSize} bytes > ${MAX_EXTENSION_PAYLOAD_BYTES} bytes limit).`,
      rejectionCode: 'OVERSIZED_PAYLOAD',
    };
  }

  const p = raw as Partial<ExtensionIncomingPayload>;

  // 1. Version check
  if (p.version !== '1.0.0') {
    return {
      valid: false,
      error: `Unsupported extension payload version '${p.version}'. Expected '1.0.0'.`,
      rejectionCode: 'INVALID_VERSION',
    };
  }

  // 2. Source ID check
  if (p.sourceId !== 'src-extension') {
    return {
      valid: false,
      error: `Unauthorized or unrecognized sourceId '${p.sourceId}'.`,
      rejectionCode: 'PROHIBITED_SOURCE',
    };
  }

  // 3. User confirmation check
  if (!p.provenance || p.provenance.userConfirmed !== true) {
    return {
      valid: false,
      error: 'Unconfirmed capture rejected. Explicit user confirmation is strictly mandatory.',
      rejectionCode: 'UNCONFIRMED_CAPTURE',
    };
  }

  // 4. Capture trigger check
  if (p.provenance.captureTrigger !== 'USER_EXPLICIT_POPUP_CLICK') {
    return {
      valid: false,
      error: `Invalid capture trigger '${p.provenance.captureTrigger}'. Only explicit user actions are accepted.`,
      rejectionCode: 'UNCONFIRMED_CAPTURE',
    };
  }

  // 5. Target URL safety validation
  if (!p.url || typeof p.url !== 'string') {
    return {
      valid: false,
      error: 'Target URL is missing or malformed.',
      rejectionCode: 'UNSAFE_URL',
    };
  }

  const urlValidation = validateTargetUrl(p.url, {
    // Standard public web check: http/https only, no loopback or private ranges
    allowedProtocols: ['http:', 'https:'],
    allowPrivateNetworks: false,
  });

  if (!urlValidation.valid) {
    return {
      valid: false,
      error: `URL security violation: ${urlValidation.reason}`,
      rejectionCode: 'UNSAFE_URL',
    };
  }

  // 6. Canonical URL check if provided
  let sanitizedCanonicalUrl: string | undefined;
  if (p.canonicalUrl && typeof p.canonicalUrl === 'string') {
    const canonicalVal = validateTargetUrl(p.canonicalUrl, {
      allowedProtocols: ['http:', 'https:'],
      allowPrivateNetworks: false,
    });
    if (canonicalVal.valid) {
      sanitizedCanonicalUrl = canonicalVal.sanitizedUrl;
    }
  }

  // 7. Sanitize metadata fields
  const sanitizedTitle = sanitizeText(p.title, MAX_TITLE_CHARS) || 'Untitled Page';
  const sanitizedDesc = sanitizeText(p.description, MAX_DESC_CHARS);
  const sanitizedAuthor = sanitizeText(p.author, MAX_AUTHOR_CHARS);

  // 8. Capture ID format check
  const captureId = typeof p.captureId === 'string' && p.captureId.trim().length > 0
    ? p.captureId.trim()
    : `cap-ext-${Date.now().toString(36)}`;

  // 9. Digest check
  const metadataDigest = typeof p.metadataDigest === 'string' && /^[a-f0-9]{64}$/i.test(p.metadataDigest)
    ? p.metadataDigest.toLowerCase()
    : '0'.repeat(64);

  const sanitizedPayload: ExtensionIncomingPayload = {
    version: '1.0.0',
    captureId,
    capturedAt: p.capturedAt || new Date().toISOString(),
    url: urlValidation.sanitizedUrl || p.url,
    canonicalUrl: sanitizedCanonicalUrl,
    title: sanitizedTitle,
    description: sanitizedDesc || undefined,
    author: sanitizedAuthor || undefined,
    publishedTime: p.publishedTime ? sanitizeText(p.publishedTime, 50) : undefined,
    language: p.language ? sanitizeText(p.language, 20) : undefined,
    sourceId: 'src-extension',
    sourceName: 'RETRACE Browser Extension',
    metadataDigest,
    provenance: {
      extensionVersion: sanitizeText(p.provenance.extensionVersion, 20) || '1.0.0',
      captureTrigger: 'USER_EXPLICIT_POPUP_CLICK',
      userConfirmed: true,
      clientEnvironment: sanitizeText(p.provenance.clientEnvironment, 200) || 'Browser Client',
    },
  };

  return {
    valid: true,
    sanitizedPayload,
  };
}
