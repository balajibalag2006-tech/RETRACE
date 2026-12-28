/**
 * RETRACE Epistemic Safety & Evidence Integrity Verification
 *
 * Epistemic States:
 * - OBSERVED: Directly captured from an authorized source.
 * - VERIFIED: Supported by an explicit verification mechanism or independent evidence.
 * - INFERRED: Derived from available evidence. Must NEVER be presented as verified.
 * - UNKNOWN: Information is unavailable or cannot be verified.
 *
 * Immutable Invariants:
 * 1. A SHA-256 digest proves integrity of hashed bytes, NOT the truth of the event.
 * 2. Inferred evidence must NEVER be elevated to verified without explicit, independent external proofs.
 * 3. Unknown information cannot be claimed as verified.
 * 4. Every event must maintain explicit references to supporting evidence.
 */

import { EpistemicState } from '@/types/security';

export class EpistemicSafetyViolationError extends Error {
  constructor(message: string) {
    super(`[EPISTEMIC_VIOLATION] ${message}`);
    this.name = 'EpistemicSafetyViolationError';
  }
}

/**
 * Validates state transition between epistemic certainty levels.
 *
 * Prohibits:
 * - INFERRED -> VERIFIED (without external independent witness)
 * - UNKNOWN -> VERIFIED
 * - UNKNOWN -> OBSERVED (without authorized capture)
 */
export function validateEpistemicTransition(
  current: EpistemicState,
  target: EpistemicState,
  context: {
    hasIndependentVerificationProof?: boolean;
    hasAuthorizedSourceObservation?: boolean;
    evidenceIds?: string[];
  }
): { allowed: boolean; reason?: string } {
  if (current === target) {
    return { allowed: true };
  }

  // Attempting to declare INFERRED data as VERIFIED
  if (current === 'INFERRED' && target === 'VERIFIED') {
    if (!context.hasIndependentVerificationProof) {
      return {
        allowed: false,
        reason:
          'Prohibited: INFERRED evidence cannot be presented as VERIFIED without an independent external verification mechanism or cryptographic witness.',
      };
    }
  }

  // Attempting to declare OBSERVED data as VERIFIED
  if (current === 'OBSERVED' && target === 'VERIFIED') {
    if (!context.hasIndependentVerificationProof) {
      return {
        allowed: false,
        reason:
          'Prohibited: OBSERVED user-provided file artifact cannot automatically become VERIFIED without independent external verification proof.',
      };
    }
  }

  // Attempting to declare UNKNOWN as VERIFIED
  if (current === 'UNKNOWN' && target === 'VERIFIED') {
    if (!context.hasIndependentVerificationProof || !context.evidenceIds || context.evidenceIds.length === 0) {
      return {
        allowed: false,
        reason: 'Prohibited: UNKNOWN information cannot be claimed as VERIFIED without explicit evidence.',
      };
    }
  }

  // Attempting to declare UNKNOWN as OBSERVED
  if (current === 'UNKNOWN' && target === 'OBSERVED') {
    if (!context.hasAuthorizedSourceObservation) {
      return {
        allowed: false,
        reason: 'Prohibited: Information cannot be marked OBSERVED without capture from an authorized source.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Asserts that a target epistemic state is valid, throwing an explicit violation error if invalid.
 */
export function assertValidEpistemicState(
  current: EpistemicState,
  target: EpistemicState,
  context: {
    hasIndependentVerificationProof?: boolean;
    hasAuthorizedSourceObservation?: boolean;
    evidenceIds?: string[];
  }
): void {
  const result = validateEpistemicTransition(current, target, context);
  if (!result.allowed) {
    throw new EpistemicSafetyViolationError(result.reason || 'Invalid epistemic elevation attempted.');
  }
}

/**
 * Validates that any TraceEvent or TraceObject has a valid supporting evidence reference.
 * Rule: Every future trace must have a source/evidence reference.
 */
export function validateTraceEvidenceReference(trace: {
  id: string;
  sourceId?: string;
  evidenceIds?: string[];
  verificationStatus: string;
}): { valid: boolean; reason?: string } {
  const normalizedStatus = trace.verificationStatus.toUpperCase();

  // If status claims to be OBSERVED or VERIFIED, it MUST have evidence IDs and a valid source
  if (normalizedStatus === 'VERIFIED' || normalizedStatus === 'OBSERVED') {
    if (!trace.sourceId || trace.sourceId.trim() === '') {
      return {
        valid: false,
        reason: `Trace ${trace.id} claims ${normalizedStatus} status but lacks an origin source identifier.`,
      };
    }

    if (!trace.evidenceIds || trace.evidenceIds.length === 0) {
      return {
        valid: false,
        reason: `Trace ${trace.id} claims ${normalizedStatus} status but references zero supporting evidence items.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Returns human-readable epistemic definitions for display across UI and tooltips.
 */
export function getEpistemicStateDefinition(state: EpistemicState): {
  title: string;
  description: string;
  badgeClass: string;
  rule: string;
} {
  switch (state) {
    case 'VERIFIED':
      return {
        title: 'Verified',
        description: 'Supported by an explicit verification mechanism or independent evidence.',
        badgeClass: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
        rule: 'Requires multiple independent proofs or cryptographic witness tree.',
      };
    case 'OBSERVED':
      return {
        title: 'Observed',
        description: 'Directly captured from an authorized source with tamper-evident record.',
        badgeClass: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
        rule: 'Captured via authorized connector; byte integrity maintained.',
      };
    case 'INFERRED':
      return {
        title: 'Inferred',
        description: 'Derived from available evidence heuristics. Must never be treated as verified.',
        badgeClass: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
        rule: 'Heuristic deduction only. Explicitly flagged as tentative.',
      };
    case 'UNKNOWN':
      return {
        title: 'Unknown',
        description: 'Information is unavailable, unobserved, or cannot currently be verified.',
        badgeClass: 'text-zinc-400 bg-zinc-500/10 border-zinc-500/30',
        rule: 'Absence of evidence; never assume veracity.',
      };
  }
}
