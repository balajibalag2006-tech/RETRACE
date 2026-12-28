/**
 * RETRACE Evidence Coverage & Quality Indicators Engine
 *
 * Implements Step 7 Section 7:
 * Transparent, explainable quality metrics without misleading "truth scores"
 * or arbitrary confidence percentages.
 */

import { EvidenceItem } from '@/types';
import {
  InvestigationClaim,
  ExtendedConflictRecord,
  InvestigationCoverageReport,
} from './investigationTypes';
import { checkIndependentCorroboration } from './evidenceRelationships';

export const COVERAGE_EPISTEMIC_NOTICE =
  'Indicators reflect available locally captured records only. Absence of evidence does not constitute evidence of absence. Totality of history cannot be asserted.';

/**
 * Calculates evidence coverage, source independence, and quality indicators.
 */
export function calculateInvestigationCoverage(params: {
  evidenceItems: EvidenceItem[];
  claims: InvestigationClaim[];
  conflicts: ExtendedConflictRecord[];
  earliestSourceTimestamp?: string | null;
  latestSourceTimestamp?: string | null;
  unobservedIntervalCount?: number;
}): InvestigationCoverageReport {
  const { evidenceItems, claims, conflicts } = params;

  // Distinct sources
  const sourceSet = new Set<string>();
  let provenanceAvailableCount = 0;
  let missingSourceReferenceCount = 0;

  let earliestSrc: string | null = params.earliestSourceTimestamp || null;
  let latestSrc: string | null = params.latestSourceTimestamp || null;
  let firstObs: string | null = null;
  let lastObs: string | null = null;

  for (const ev of evidenceItems) {
    if (ev.sourceId) {
      sourceSet.add(ev.sourceId);
    } else {
      missingSourceReferenceCount++;
    }

    if (ev.provenanceChain && ev.provenanceChain.length > 0) {
      provenanceAvailableCount++;
    }

    // Observation boundaries
    if (ev.capturedAt) {
      if (!firstObs || ev.capturedAt < firstObs) firstObs = ev.capturedAt;
      if (!lastObs || ev.capturedAt > lastObs) lastObs = ev.capturedAt;
    }

    // Source boundaries
    if (ev.eventTime) {
      if (!earliestSrc || ev.eventTime < earliestSrc) earliestSrc = ev.eventTime;
      if (!latestSrc || ev.eventTime > latestSrc) latestSrc = ev.eventTime;
    }
  }

  // Conflict metrics
  const openConflicts = conflicts.filter((c) => c.status === 'OPEN').length;
  const resolvedConflicts = conflicts.filter((c) => c.status === 'RESOLVED').length;

  // Claims metrics
  const totalClaims = claims.length;
  const unsupportedClaims = claims.filter(
    (c) => c.reviewStatus === 'NEEDS_EVIDENCE' || c.reviewStatus === 'DRAFT'
  ).length;
  const contestedClaims = claims.filter(
    (c) => c.reviewStatus === 'CONTESTED' || c.reviewStatus === 'INCONCLUSIVE'
  ).length;
  const supportedClaims = claims.filter(
    (c) => c.reviewStatus === 'SUPPORTED_BY_AVAILABLE_EVIDENCE'
  ).length;

  // Independent Corroboration Ratio:
  // Formula: (Claims with supporting evidence from >= 2 distinct, independent sources) / (Total supported claims)
  // If no claims are supported, ratio is 0.0.
  const evMap = new Map(evidenceItems.map((e) => [e.id, e]));
  let corroboratedClaimCount = 0;

  for (const c of claims) {
    if (c.supportingEvidenceIds.length >= 2) {
      const items = c.supportingEvidenceIds.map((id) => evMap.get(id)).filter(Boolean) as EvidenceItem[];
      let hasIndependentPair = false;
      for (let i = 0; i < items.length && !hasIndependentPair; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const res = checkIndependentCorroboration(items[i], items[j]);
          if (res.isIndependent) {
            hasIndependentPair = true;
            break;
          }
        }
      }
      if (hasIndependentPair) {
        corroboratedClaimCount++;
      }
    }
  }

  const independentCorroborationRatio =
    supportedClaims > 0 ? Number((corroboratedClaimCount / supportedClaims).toFixed(2)) : 0.0;

  // Known Limitations list
  const knownLimitations: string[] = [];
  if (sourceSet.size === 1) {
    knownLimitations.push('Single source vulnerability: all evidence relies on one provider/connector.');
  }
  if (openConflicts > 0) {
    knownLimitations.push(`${openConflicts} active contradiction(s) remain unreviewed/unresolved.`);
  }
  if (unsupportedClaims > 0) {
    knownLimitations.push(`${unsupportedClaims} claim(s) lack supporting evidence in local vault.`);
  }
  if (missingSourceReferenceCount > 0) {
    knownLimitations.push(`${missingSourceReferenceCount} record(s) lack complete origin source references.`);
  }
  if (params.unobservedIntervalCount && params.unobservedIntervalCount > 0) {
    knownLimitations.push(`${params.unobservedIntervalCount} unobserved time gap(s) exist in the historical trace.`);
  }

  return {
    relevantEvidenceCount: evidenceItems.length,
    distinctSourceCount: sourceSet.size,
    distinctSourceIds: Array.from(sourceSet),
    provenanceAvailableCount,
    missingSourceReferenceCount,
    openConflictCount: openConflicts,
    resolvedConflictCount: resolvedConflicts,
    totalClaimsCount: totalClaims,
    unsupportedClaimCount: unsupportedClaims,
    contestedClaimCount: contestedClaims,
    supportedClaimCount: supportedClaims,
    earliestSourceTimestamp: earliestSrc,
    latestSourceTimestamp: latestSrc,
    firstObservationTimestamp: firstObs,
    lastObservationTimestamp: lastObs,
    unobservedIntervalCount: params.unobservedIntervalCount || 0,
    independentCorroborationRatio,
    knownLimitations,
    epistemicNotice: COVERAGE_EPISTEMIC_NOTICE,
  };
}
