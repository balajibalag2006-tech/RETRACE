/**
 * RETRACE Identity Validator
 *
 * Enforces structural validity and safety boundaries for digital object identities.
 */

import { UniversalObjectType } from '@/types';
import { ResolvedIdentity } from './identityTypes';

const VALID_OBJECT_TYPES = new Set<UniversalObjectType>([
  'FILE',
  'IMAGE',
  'DOCUMENT',
  'URL',
  'WIKIPEDIA_PAGE',
  'GITHUB_REPOSITORY',
  'WEB_PAGE',
  'REVISION',
  'EVENT',
  'file',
  'url',
  'document',
  'entity',
  'snapshot',
  'image',
  'dataset',
  'wikipedia_page',
  'PUBLIC_WEB_PAGE',
]);

export interface IdentityValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates a ResolvedIdentity object.
 */
export function validateResolvedIdentity(identity: Partial<ResolvedIdentity>): IdentityValidationResult {
  if (!identity.canonicalIdentity || typeof identity.canonicalIdentity !== 'string') {
    return { valid: false, reason: 'Canonical identity must be a non-empty string.' };
  }

  if (identity.canonicalIdentity.trim().length === 0) {
    return { valid: false, reason: 'Canonical identity cannot be blank.' };
  }

  // Reject unsafe control characters
  if (/[\x00-\x1F\x7F]/.test(identity.canonicalIdentity)) {
    return { valid: false, reason: 'Canonical identity contains invalid control characters.' };
  }

  if (!identity.identityFingerprint || typeof identity.identityFingerprint !== 'string') {
    return { valid: false, reason: 'Identity fingerprint must be a non-empty string.' };
  }

  if (!identity.objectType || !VALID_OBJECT_TYPES.has(identity.objectType)) {
    return { valid: false, reason: `Invalid or unsupported objectType: '${identity.objectType}'.` };
  }

  return { valid: true };
}
