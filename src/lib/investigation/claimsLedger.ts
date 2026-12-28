/**
 * RETRACE Claims & Conclusion Ledger
 *
 * Implements Step 7 Section 6:
 * A transparent ledger for propositions regarding digital trace objects.
 *
 * Strict Rules:
 * 1. A claim is a proposition, NEVER automatically a fact.
 * 2. A claim without supporting evidence MUST remain NEEDS_EVIDENCE or DRAFT.
 * 3. A claim with contradicting evidence or active conflicts MUST be CONTESTED or INCONCLUSIVE.
 * 4. User-authored claims must NEVER be silently upgraded into verified facts.
 * 5. No AI-generated claims.
 */

import { InvestigationClaim, ClaimReviewStatus, ClaimOrigin } from './investigationTypes';
import { EpistemicState } from '@/types';

/**
 * Deterministically evaluates the review status of a claim based on its evidence and conflict profile.
 */
export function evaluateClaimReviewStatus(
  claim: Pick<
    InvestigationClaim,
    'supportingEvidenceIds' | 'contradictingEvidenceIds' | 'reviewStatus' | 'origin'
  >,
  hasActiveConflict = false
): ClaimReviewStatus {
  const hasSupporters = claim.supportingEvidenceIds.length > 0;
  const hasContradictions = claim.contradictingEvidenceIds.length > 0;

  // If there are contradictions or related active conflicts
  if (hasContradictions || hasActiveConflict) {
    if (hasSupporters) {
      return 'CONTESTED';
    }
    return 'INCONCLUSIVE';
  }

  // If no supporting evidence exists
  if (!hasSupporters) {
    if (claim.reviewStatus === 'DRAFT') {
      return 'DRAFT';
    }
    return 'NEEDS_EVIDENCE';
  }

  // Supported by at least one piece of evidence with 0 contradictions
  return 'SUPPORTED_BY_AVAILABLE_EVIDENCE';
}

/**
 * Factory for creating a claim.
 */
export function createClaim(params: {
  id?: string;
  caseId?: string | null;
  text: string;
  associatedTraceIds?: string[];
  supportingEvidenceIds?: string[];
  contradictingEvidenceIds?: string[];
  origin?: ClaimOrigin;
  epistemicState?: EpistemicState;
  reviewerExplanation?: string;
  derivationRule?: string;
  isDemo?: boolean;
}): InvestigationClaim {
  if (!params.text || params.text.trim().length === 0) {
    throw new Error('Claim text cannot be empty.');
  }

  const origin = params.origin || 'USER_AUTHORED';
  const supporting = params.supportingEvidenceIds || [];
  const contradicting = params.contradictingEvidenceIds || [];

  const initialStatus = evaluateClaimReviewStatus({
    supportingEvidenceIds: supporting,
    contradictingEvidenceIds: contradicting,
    reviewStatus: supporting.length === 0 ? 'NEEDS_EVIDENCE' : 'SUPPORTED_BY_AVAILABLE_EVIDENCE',
    origin,
  });

  // Epistemic state defaults: User claims are INFERRED unless observed, derived claims match origin rule
  const epistemicState: EpistemicState =
    params.epistemicState || (origin === 'USER_AUTHORED' ? 'INFERRED' : 'OBSERVED');

  const now = new Date().toISOString();

  return {
    id: params.id || `claim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    caseId: params.caseId || null,
    text: params.text.trim(),
    associatedTraceIds: params.associatedTraceIds || [],
    supportingEvidenceIds: supporting,
    contradictingEvidenceIds: contradicting,
    origin,
    epistemicState,
    reviewStatus: initialStatus,
    createdAt: now,
    updatedAt: now,
    reviewerExplanation: params.reviewerExplanation,
    derivationRule: params.derivationRule,
    isDemo: params.isDemo || false,
  };
}

/**
 * Updates a claim and re-evaluates its status.
 */
export function updateClaim(
  claim: InvestigationClaim,
  updates: Partial<InvestigationClaim>,
  hasActiveConflict = false
): InvestigationClaim {
  const merged: InvestigationClaim = {
    ...claim,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  // Re-evaluate review status
  merged.reviewStatus = evaluateClaimReviewStatus(merged, hasActiveConflict);

  return merged;
}

/**
 * Links or unlinks an evidence item to a claim.
 */
export function linkEvidenceToClaim(
  claim: InvestigationClaim,
  evidenceId: string,
  type: 'supports' | 'contradicts',
  action: 'add' | 'remove'
): InvestigationClaim {
  let supporters = [...claim.supportingEvidenceIds];
  let contradictions = [...claim.contradictingEvidenceIds];

  if (action === 'add') {
    if (type === 'supports') {
      if (!supporters.includes(evidenceId)) supporters.push(evidenceId);
      contradictions = contradictions.filter((id) => id !== evidenceId);
    } else {
      if (!contradictions.includes(evidenceId)) contradictions.push(evidenceId);
      supporters = supporters.filter((id) => id !== evidenceId);
    }
  } else {
    if (type === 'supports') {
      supporters = supporters.filter((id) => id !== evidenceId);
    } else {
      contradictions = contradictions.filter((id) => id !== evidenceId);
    }
  }

  const updated: InvestigationClaim = {
    ...claim,
    supportingEvidenceIds: supporters,
    contradictingEvidenceIds: contradictions,
    updatedAt: new Date().toISOString(),
  };

  updated.reviewStatus = evaluateClaimReviewStatus(updated);
  return updated;
}
