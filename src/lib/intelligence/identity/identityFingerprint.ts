/**
 * RETRACE Identity Fingerprint Engine
 *
 * Implements Section 6:
 * Distinguishes OBJECT IDENTITY from CONTENT INTEGRITY (e.g. SHA-256 hash).
 *
 * Invariant:
 * Identity fingerprints are deterministic conceptual identifiers, NOT cryptographic
 * proof of original authenticity or real-world authorship.
 */

import { UniversalObjectType } from '@/types';

/**
 * Computes a deterministic identity fingerprint for a digital object.
 *
 * Accepts either:
 * - computeIdentityFingerprint(canonicalIdentity: string)
 * - computeIdentityFingerprint(objectType: UniversalObjectType, canonicalIdentity: string, extra?)
 */
export function computeIdentityFingerprint(
  arg1: UniversalObjectType | string,
  arg2?: string,
  extra?: { pageId?: string; owner?: string; repo?: string; sha256?: string }
): string {
  let objectType: string;
  let canonicalIdentity: string;

  if (arg2 === undefined) {
    canonicalIdentity = (arg1 || '').trim().toLowerCase();
    if (canonicalIdentity.startsWith('local://file/') || canonicalIdentity.startsWith('file:')) {
      objectType = 'FILE';
    } else if (canonicalIdentity.startsWith('github.com/')) {
      objectType = 'GITHUB_REPOSITORY';
    } else if (canonicalIdentity.includes('.wikipedia.org/')) {
      objectType = 'WIKIPEDIA_PAGE';
    } else if (canonicalIdentity.startsWith('http://') || canonicalIdentity.startsWith('https://')) {
      objectType = 'WEB_PAGE';
    } else {
      objectType = 'OBJECT';
    }
  } else {
    objectType = (arg1 || '').toString();
    canonicalIdentity = (arg2 || '').trim().toLowerCase();
  }

  const cleanId = canonicalIdentity;

  switch (objectType) {
    case 'FILE':
    case 'file':
    case 'IMAGE':
    case 'image':
    case 'DOCUMENT':
    case 'document': {
      const hash = extra?.sha256
        ? extra.sha256.trim().toLowerCase()
        : cleanId.replace(/^local:\/\/file\//, '').replace(/^file:sha256:/, '');
      return `idfp-sha256-${hash.slice(0, 32)}`;
    }

    case 'GITHUB_REPOSITORY': {
      if (extra?.owner && extra?.repo) {
        return `idfp-gh-${extra.owner.toLowerCase()}:${extra.repo.toLowerCase()}`;
      }
      const parts = cleanId.replace(/^github\.com\//, '').split('/');
      if (parts.length >= 2) {
        return `idfp-gh-${parts[0]}:${parts[1]}`;
      }
      return `idfp-gh-${cleanId}`;
    }

    case 'WIKIPEDIA_PAGE':
    case 'wikipedia_page': {
      if (extra?.pageId) {
        return `idfp-wiki-pageid-${extra.pageId}`;
      }
      return `idfp-wiki-${cleanId.replace(/\.wikipedia\.org\/wiki\//, ':')}`;
    }

    case 'WEB_PAGE':
    case 'PUBLIC_WEB_PAGE':
    case 'url':
    case 'URL': {
      return `idfp-web-${cleanId.replace(/^https?:\/\//, '')}`;
    }

    case 'REVISION':
    case 'EVENT': {
      return `idfp-event-${cleanId}`;
    }

    default:
      return `idfp-${cleanId}`;
  }
}
