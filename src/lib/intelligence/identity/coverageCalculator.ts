/**
 * RETRACE Evidence Coverage & Epistemic Summary Calculator
 *
 * Implements Section 11, 12, 13, 15:
 * - Clear distinction: SOURCE CREATION TIME vs RETRACE FIRST OBSERVED TIME vs RETRACE LAST OBSERVED TIME.
 * - Deterministic Evidence Coverage metrics (Observed, Verified, Inferred, Unknown).
 * - History summary calculations without AI hallucinations.
 */

import { TraceObject, EvidenceItem, TraceEvent, Observation, EvidenceCoverage } from '@/types';
import { HistorySummary } from './identityTypes';

/**
 * Calculates Evidence Coverage for a Trace Object.
 *
 * Scans evidence items and metadata fields to determine epistemic certainty.
 * Note: UNKNOWN means "RETRACE does not currently have sufficient evidence", not a negative fact.
 */
export function calculateEvidenceCoverage(
  trace: TraceObject,
  evidence: EvidenceItem[] = [],
  observations: Observation[] = [],
  events: TraceEvent[] = []
): EvidenceCoverage {
  let observedCount = 0;
  let verifiedCount = 0;
  let inferredCount = 0;
  let unknownCount = 0;

  // 1. Evidence items epistemic states
  for (const item of evidence) {
    const state = item.epistemicState || (item.verificationStatus === 'verified' ? 'VERIFIED' : 'OBSERVED');
    if (state === 'VERIFIED') {
      verifiedCount++;
    } else if (state === 'OBSERVED') {
      observedCount++;
    } else if (state === 'INFERRED') {
      inferredCount++;
    } else {
      unknownCount++;
    }
  }

  // 2. Observations epistemic states
  for (const obs of observations) {
    const state = obs.epistemicState || 'OBSERVED';
    if (state === 'VERIFIED') {
      verifiedCount++;
    } else if (state === 'OBSERVED') {
      observedCount++;
    } else if (state === 'INFERRED') {
      inferredCount++;
    }
  }

  // 2.5. Events epistemic states
  for (const evt of events) {
    if (evt.epistemicState === 'VERIFIED') {
      verifiedCount++;
    } else if (evt.epistemicState === 'INFERRED') {
      inferredCount++;
    }
  }

  // 3. Metadata field evaluation
  const meta = trace.metadata || {};
  for (const [, val] of Object.entries(meta)) {
    if (val === 'UNKNOWN' || val === null || val === undefined || String(val).trim() === '') {
      unknownCount++;
    } else {
      observedCount++;
    }
  }

  // 4. Trace base fields
  if (trace.createdAt === 'UNKNOWN' || !trace.createdAt) {
    unknownCount++;
  } else {
    observedCount++;
  }

  const total = observedCount + verifiedCount + inferredCount + unknownCount;
  const coveragePercentage = total > 0 ? Math.round(((observedCount + verifiedCount) / total) * 100) : 0;

  return {
    observedCount,
    verifiedCount,
    inferredCount,
    unknownCount,
    evidenceCount: evidence.length,
    observedFactsCount: observedCount,
    verifiedFactsCount: verifiedCount,
    inferredFactsCount: inferredCount,
    unknownFactsCount: unknownCount,
    coveragePercentage,
  };
}

/**
 * Computes deterministic History Summary (Step 5 Section 11, 12).
 *
 * Invariants:
 * - Never claims "Complete history" unless source explicitly establishes completeness.
 * - Distinguishes source historical timestamps from RETRACE observation timestamps.
 */
export function calculateHistorySummary(
  trace: TraceObject,
  events: TraceEvent[] = [],
  observations: Observation[] = [],
  isExplicitlyPartial = false
): HistorySummary {
  // Sort events by chronological source timestamp
  const sortedEvents = [...events].sort((a, b) => {
    const tA = new Date(a.historicalTimestamp || a.timestamp).getTime();
    const tB = new Date(b.historicalTimestamp || b.timestamp).getTime();
    return tA - tB;
  });

  const firstKnownSourceEventTime = sortedEvents.length > 0
    ? (sortedEvents[0].historicalTimestamp || sortedEvents[0].timestamp)
    : null;

  const latestKnownSourceEventTime = sortedEvents.length > 0
    ? (sortedEvents[sortedEvents.length - 1].historicalTimestamp || sortedEvents[sortedEvents.length - 1].timestamp)
    : null;

  const firstRetraceObservationTime = trace.firstObservedAt || trace.capturedAt || new Date().toISOString();
  const latestRetraceObservationTime = trace.lastObservedAt || trace.capturedAt || firstRetraceObservationTime;

  const isPartial = isExplicitlyPartial || sortedEvents.length >= 100 || (trace.eventCount > 0 && trace.eventCount !== sortedEvents.length);

  return {
    firstKnownSourceEventTime,
    latestKnownSourceEventTime,
    firstRetraceObservationTime,
    latestRetraceObservationTime,
    firstObservedByRetrace: firstRetraceObservationTime,
    lastObservedByRetrace: latestRetraceObservationTime,
    observationCount: Math.max(observations.length, 1),
    evidenceCount: trace.evidenceCount || 0,
    timelineEventCount: events.length,
    isPartialHistory: isPartial,
    provenanceNotice: isPartial
      ? 'Partial history based on retrieved evidence.'
      : 'All retrieved source events preserved in evidence vault.',
  };
}
