/**
 * RETRACE Identity Resolver & Equivalence Engine
 *
 * Implements Section 3, 4, 7:
 * - "What digital object is this?"
 * - Separation of Display Name from Object Identity
 * - Deterministic equivalence detection: SAME_OBJECT, POSSIBLY_SAME, DIFFERENT_OBJECT, UNKNOWN
 * - ZERO AI or fuzzy heuristics.
 */

import { TraceObject, UniversalObjectType, ObjectEquivalence } from '@/types';
import { ResolvedIdentity } from './identityTypes';
import {
  normalizeFileIdentity,
  normalizeGitHubIdentity,
  normalizeWikipediaIdentity,
  normalizeWebIdentity,
} from './identityNormalizer';
import { computeIdentityFingerprint } from './identityFingerprint';

export interface IdentityInput {
  objectType?: UniversalObjectType | string;
  sourceType?: string;
  name?: string;
  displayName?: string;
  url?: string;
  canonicalUrl?: string;
  sha256?: string;
  externalIdentifiers?: Record<string, string>;
  metadata?: Record<string, string | number | boolean>;
}

/**
 * Resolves a digital object's canonical identity, display name, and identity fingerprint.
 */
export function resolveDigitalObjectIdentity(input: IdentityInput): ResolvedIdentity {
  const rawType = (input.objectType || '').toLowerCase();
  const rawUrl = input.canonicalUrl || input.url || '';
  const sha256 = input.sha256 ? input.sha256.trim().toLowerCase() : undefined;

  // 1. Files / Content-bearing local artifacts
  if (sha256 || rawType === 'file' || rawType === 'image' || rawType === 'document') {
    if (!sha256 || sha256 === 'unknown' || sha256 === 'unknown_digest') {
      return {
        canonicalIdentity: 'UNKNOWN',
        identityFingerprint: 'idfp-unknown',
        displayName: input.displayName || input.name || 'unnamed_file',
        objectType: (rawType === 'image' ? 'IMAGE' : rawType === 'document' ? 'DOCUMENT' : 'FILE') as UniversalObjectType,
        status: 'UNKNOWN',
        externalIdentifiers: input.externalIdentifiers || {},
        sourceType: input.sourceType || 'USER_PROVIDED',
        epistemicState: 'UNKNOWN',
      };
    }
    const filename = input.displayName || input.name || 'unnamed_file';
    const fileNorm = normalizeFileIdentity(sha256, filename);
    const objectType: UniversalObjectType =
      rawType === 'image' ? 'IMAGE' : rawType === 'document' ? 'DOCUMENT' : 'FILE';

    return {
      canonicalIdentity: fileNorm.canonicalIdentity,
      identityFingerprint: computeIdentityFingerprint(objectType, fileNorm.canonicalIdentity, { sha256 }),
      displayName: filename,
      objectType,
      status: 'RESOLVED',
      externalIdentifiers: { sha256, filename },
      sourceType: input.sourceType || 'USER_PROVIDED',
      epistemicState: 'OBSERVED',
      contentSha256: sha256,
    };
  }

  // 2. GitHub Public Repository
  const ghNorm = normalizeGitHubIdentity(
    rawUrl,
    input.externalIdentifiers?.owner || (input.metadata?.['Repository Owner'] as string),
    input.externalIdentifiers?.repo || (input.metadata?.['Repository Name'] as string)
  );
  if (ghNorm || rawType === 'github_repository' || rawUrl.includes('github.com')) {
    const canonical = ghNorm ? ghNorm.canonicalIdentity : rawUrl.toLowerCase();
    const owner = ghNorm?.owner || input.externalIdentifiers?.owner || 'unknown';
    const repo = ghNorm?.repo || input.externalIdentifiers?.repo || 'unknown';
    const displayName = input.displayName || input.name || `${owner}/${repo}`;

    return {
      canonicalIdentity: canonical,
      identityFingerprint: computeIdentityFingerprint('GITHUB_REPOSITORY', canonical, { owner, repo }),
      displayName,
      objectType: 'GITHUB_REPOSITORY',
      status: ghNorm ? 'RESOLVED' : 'AMBIGUOUS',
      externalIdentifiers: { owner, repo, ...(input.externalIdentifiers || {}) },
      sourceType: input.sourceType || 'GITHUB_PUBLIC',
      epistemicState: 'OBSERVED',
      canonicalUrl: `https://${canonical}`,
    };
  }

  // 3. Wikipedia Public Article
  const pageId =
    input.externalIdentifiers?.pageId ||
    input.externalIdentifiers?.wikiPageId ||
    (input.metadata?.['pageId'] ? String(input.metadata['pageId']) : undefined) ||
    (input.metadata?.['Page ID'] ? String(input.metadata['Page ID']) : undefined);
  const wikiNorm = normalizeWikipediaIdentity(rawUrl, pageId);
  if (wikiNorm || rawType === 'wikipedia_page' || rawUrl.includes('wikipedia.org')) {
    const canonical = wikiNorm ? wikiNorm.canonicalIdentity : rawUrl.toLowerCase();
    const displayName = input.displayName || input.name || wikiNorm?.title || 'Wikipedia Article';

    return {
      canonicalIdentity: canonical,
      identityFingerprint: computeIdentityFingerprint('WIKIPEDIA_PAGE', canonical, {
        pageId: wikiNorm?.pageId,
      }),
      displayName,
      objectType: 'WIKIPEDIA_PAGE',
      status: wikiNorm ? 'RESOLVED' : 'AMBIGUOUS',
      externalIdentifiers: {
        ...(wikiNorm?.pageId ? { pageId: wikiNorm.pageId } : {}),
        ...(wikiNorm?.lang ? { lang: wikiNorm.lang } : {}),
        ...(input.externalIdentifiers || {})
      },
      sourceType: input.sourceType || 'WIKIPEDIA_PUBLIC',
      epistemicState: 'OBSERVED',
      canonicalUrl: `https://${canonical.replace(/#pageid:.*$/, '')}`,
    };
  }

  // 4. Public Web Page
  const webNorm = normalizeWebIdentity(rawUrl);
  if (webNorm || rawType === 'web_page' || rawType === 'public_web_page' || rawUrl.startsWith('http')) {
    const canonical = webNorm ? webNorm.canonicalIdentity : rawUrl.toLowerCase();
    const displayName = input.displayName || input.name || webNorm?.canonicalUrl || rawUrl;

    return {
      canonicalIdentity: canonical,
      identityFingerprint: computeIdentityFingerprint('WEB_PAGE', canonical),
      displayName,
      objectType: 'WEB_PAGE',
      status: webNorm ? 'RESOLVED' : 'AMBIGUOUS',
      externalIdentifiers: {
        ...(webNorm?.hostname ? { hostname: webNorm.hostname } : {}),
        ...(input.externalIdentifiers || {})
      },
      sourceType: input.sourceType || 'PUBLIC_WEB',
      epistemicState: 'OBSERVED',
      canonicalUrl: webNorm?.canonicalUrl || rawUrl,
    };
  }

  // 5. Fallback generic object
  return {
    canonicalIdentity: 'UNKNOWN',
    identityFingerprint: 'idfp-unknown',
    displayName: input.displayName || input.name || 'Unknown Object',
    objectType: 'FILE',
    status: 'UNKNOWN',
    externalIdentifiers: input.externalIdentifiers || {},
    sourceType: input.sourceType || 'USER_PROVIDED',
    epistemicState: 'UNKNOWN',
  };
}

/**
 * Deterministic Equivalence Detection (Step 5 Section 7)
 *
 * Rules:
 * - Same SHA-256 => SAME_OBJECT
 * - Same canonical GitHub repository => SAME_OBJECT
 * - Same Wikipedia page ID or canonical identity => SAME_OBJECT
 * - Same normalized public URL => SAME_OBJECT
 * - Different verified identifiers => DIFFERENT_OBJECT
 * - Insufficient evidence => UNKNOWN
 * - POSSIBLY_SAME when deterministic clues indicate possible ambiguity.
 *
 * ZERO heuristic name matching.
 */
export function compareObjectIdentities(
  a: ResolvedIdentity | TraceObject,
  b: ResolvedIdentity | TraceObject
): { equivalence: ObjectEquivalence; reason: string } {
  // Extract identifiers from either ResolvedIdentity or TraceObject
  const shaA = ('contentSha256' in a && a.contentSha256) || ('sha256' in a && a.sha256) || null;
  const shaB = ('contentSha256' in b && b.contentSha256) || ('sha256' in b && b.sha256) || null;

  const fpA = ('identityFingerprint' in a && a.identityFingerprint) || null;
  const fpB = ('identityFingerprint' in b && b.identityFingerprint) || null;

  // 1. Exact SHA-256 match
  if (shaA && shaB) {
    if (shaA.toLowerCase() === shaB.toLowerCase()) {
      return {
        equivalence: 'SAME_OBJECT',
        reason: `Cryptographic SHA-256 integrity digest match (${shaA.slice(0, 16)}...).`,
      };
    } else {
      return {
        equivalence: 'DIFFERENT_OBJECT',
        reason: 'Cryptographic SHA-256 integrity digests differ.',
      };
    }
  }

  // 2. Exact Identity Fingerprint match
  if (fpA && fpB && fpA === fpB) {
    return {
      equivalence: 'SAME_OBJECT',
      reason: `Matching identity fingerprint (${fpA}).`,
    };
  }

  // 3. Exact Canonical Identity match
  const canonA = ('canonicalIdentity' in a && a.canonicalIdentity ? a.canonicalIdentity : '').toLowerCase();
  const canonB = ('canonicalIdentity' in b && b.canonicalIdentity ? b.canonicalIdentity : '').toLowerCase();

  if (canonA && canonB) {
    if (canonA === canonB) {
      return {
        equivalence: 'SAME_OBJECT',
        reason: `Matching canonical resource identity (${canonA}).`,
      };
    } else {
      return {
        equivalence: 'DIFFERENT_OBJECT',
        reason: `Different canonical identities ('${canonA}' vs '${canonB}').`,
      };
    }
  }

  // 4. Trace ID exact match
  const objIdA = 'id' in a ? (a as { id?: string }).id : undefined;
  const objIdB = 'id' in b ? (b as { id?: string }).id : undefined;
  if (objIdA && objIdB && objIdA === objIdB) {
    return {
      equivalence: 'SAME_OBJECT',
      reason: `Matching internal trace object ID (${objIdA}).`,
    };
  }

  // 5. Insufficient deterministic evidence
  return {
    equivalence: 'UNKNOWN',
    reason: 'Insufficient deterministic evidence to evaluate identity equivalence.',
  };
}

/**
 * Returns the ObjectEquivalence state directly (SAME_OBJECT, POSSIBLY_SAME, DIFFERENT_OBJECT, UNKNOWN).
 */
export function evaluateObjectEquivalence(
  a: ResolvedIdentity | TraceObject,
  b: ResolvedIdentity | TraceObject
): ObjectEquivalence {
  return compareObjectIdentities(a, b).equivalence;
}

