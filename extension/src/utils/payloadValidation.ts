/**
 * RETRACE Extension Payload Sanitizer and Validator
 */

import { ExtensionCapturedMetadata, ExtensionCapturePayload } from '../types';

export const MAX_PAYLOAD_SIZE_BYTES = 64 * 1024; // 64 KB limit
export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_AUTHOR_LENGTH = 100;

/**
 * Strips HTML markup, script tags, and non-printable control characters.
 */
export function sanitizeString(input?: string, maxLength?: number): string {
  if (!input || typeof input !== 'string') return '';
  // Remove script tags and contents
  let clean = input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  // Strip any remaining HTML tags
  clean = clean.replace(/<[^>]+>/g, '');
  // Remove non-printable control characters (except standard whitespace)
  clean = clean.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  // Normalize whitespace
  clean = clean.trim();

  if (maxLength && clean.length > maxLength) {
    clean = clean.slice(0, maxLength).trim();
  }
  return clean;
}

/**
 * Computes a SHA-256 digest of arbitrary UTF-8 text using browser SubtleCrypto.
 */
export async function computeBrowserSha256(text: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(text);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback for non-subtle crypto environments (e.g. testing)
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(64, '0');
}

/**
 * Creates and sanitizes a complete ExtensionCapturePayload.
 */
export async function createSanitizedCapturePayload(
  metadata: ExtensionCapturedMetadata,
  userConfirmed: boolean
): Promise<{ payload?: ExtensionCapturePayload; error?: string }> {
  if (!userConfirmed) {
    return { error: 'User confirmation is required before generating capture payload' };
  }

  const cleanTitle = sanitizeString(metadata.title, MAX_TITLE_LENGTH) || 'Untitled Page';
  const cleanDescription = sanitizeString(metadata.description, MAX_DESCRIPTION_LENGTH);
  const cleanAuthor = sanitizeString(metadata.author, MAX_AUTHOR_LENGTH);

  const capturedAt = new Date().toISOString();
  const nonce = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).substring(2, 10);
  const captureId = `cap-ext-${nonce}`;

  // Canonical serialization for digest calculation
  const canonicalString = JSON.stringify({
    url: metadata.url,
    canonicalUrl: metadata.canonicalUrl || null,
    title: cleanTitle,
    description: cleanDescription || null,
    author: cleanAuthor || null,
    capturedAt,
  });

  const metadataDigest = await computeBrowserSha256(canonicalString);

  const payload: ExtensionCapturePayload = {
    version: '1.0.0',
    captureId,
    capturedAt,
    url: metadata.url,
    canonicalUrl: metadata.canonicalUrl,
    title: cleanTitle,
    description: cleanDescription || undefined,
    author: cleanAuthor || undefined,
    publishedTime: metadata.publishedTime,
    language: metadata.language,
    sourceId: 'src-extension',
    sourceName: 'RETRACE Browser Extension',
    metadataDigest,
    provenance: {
      extensionVersion: '1.0.0',
      captureTrigger: 'USER_EXPLICIT_POPUP_CLICK',
      userConfirmed: true,
      clientEnvironment: typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser Client',
    },
  };

  const serialized = JSON.stringify(payload);
  if (new TextEncoder().encode(serialized).length > MAX_PAYLOAD_SIZE_BYTES) {
    return { error: 'Payload exceeds maximum permitted size of 64 KB' };
  }

  return { payload };
}
