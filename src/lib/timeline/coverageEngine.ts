/**
 * RETRACE Historical Gaps & Evidence Coverage Engine
 * Step 6 Section 7: Historical Coverage, Gaps & Epistemic Boundaries
 */

import { Observation, TraceObject } from '@/types';
import { HistoricalCoverageReport, HistoricalEvent, HistoricalGap } from './timelineTypes';
import { sortHistoricalEvents } from './eventSorter';
import { formatTimeDifference } from './eventComparator';

export const COMPLETE_HISTORY_UNAVAILABLE_DISCLAIMER =
  'Complete history unavailable. Earliest event in retrieved history is not proven to be the first event that ever existed. RETRACE reports only verified intervals backed by captured source evidence.';

/**
 * Calculates historical timeline coverage and detects evidential gaps.
 */
export function calculateHistoricalCoverage(
  events: HistoricalEvent[],
  observations: Observation[],
  trace?: TraceObject | null
): HistoricalCoverageReport {
  const traceObjectId = trace?.id || (events[0]?.objectId ?? 'unknown');

  // Filter to events with valid source time
  const eventsWithSourceTime = events.filter(
    (e) => e.sourceTime !== null && e.sourceTimeAvailability === 'available'
  );

  const sortedBySourceTime = sortHistoricalEvents(eventsWithSourceTime, {
    timeDimension: 'source_time',
    direction: 'oldest_first',
  });

  const earliestSourceEventTime = sortedBySourceTime.length > 0 ? sortedBySourceTime[0].sourceTime : null;
  const latestSourceEventTime =
    sortedBySourceTime.length > 0
      ? sortedBySourceTime[sortedBySourceTime.length - 1].sourceTime
      : null;

  // Observation time boundaries
  let firstObservedAt = trace?.firstObservedAt || '';
  let lastObservedAt = trace?.lastObservedAt || '';

  if (!firstObservedAt && events.length > 0) {
    const sortedByObs = sortHistoricalEvents(events, {
      timeDimension: 'observation_time',
      direction: 'oldest_first',
    });
    firstObservedAt = sortedByObs[0].observationTime;
    lastObservedAt = sortedByObs[sortedByObs.length - 1].observationTime;
  }

  // Missing and unreliable timestamp counts
  let missingTimestampCount = 0;
  let unreliableTimestampCount = 0;

  for (const ev of events) {
    if (ev.sourceTimeAvailability === 'unavailable') {
      missingTimestampCount++;
    } else if (
      ev.sourceTimeAvailability === 'unreliable' ||
      ev.sourceTimePrecision === 'approximate'
    ) {
      unreliableTimestampCount++;
    }
  }

  // Count distinct observations
  const obsSet = new Set(observations.map((o) => o.id));
  const distinctObservations = Math.max(obsSet.size, trace?.observationCount || (events.length > 0 ? 1 : 0));

  // Detect Gaps in Source Timeline
  const knownGaps: HistoricalGap[] = [];

  // Gap between consecutive source events if interval is large (> 90 days)
  const GAP_THRESHOLD_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

  for (let i = 0; i < sortedBySourceTime.length - 1; i++) {
    const cur = sortedBySourceTime[i];
    const next = sortedBySourceTime[i + 1];

    if (cur.sourceTime && next.sourceTime) {
      const timeCur = new Date(cur.sourceTime).getTime();
      const timeNext = new Date(next.sourceTime).getTime();
      const durationMs = timeNext - timeCur;

      if (durationMs > GAP_THRESHOLD_MS) {
        // Step 6 Section 7 invariant: If a gap's existence cannot be established reliably,
        // mark it UNKNOWN rather than asserting a definitive gap.
        const isPartial = trace?.metadata?.['isPartialHistory'] === true;
        const status = isPartial ? 'UNKNOWN' : 'CONFIRMED_GAP';

        knownGaps.push({
          id: `gap-${i}-${cur.id}-${next.id}`,
          from: cur.sourceTime,
          to: next.sourceTime,
          durationMs,
          description: `${formatTimeDifference(durationMs)} interval without recorded revisions between '${cur.title}' and '${next.title}'.`,
          status,
        });
      }
    }
  }

  // If source connector only retrieved partial history, note explicit unknown gap
  if (trace?.metadata?.['isPartialHistory'] === true) {
    knownGaps.push({
      id: `gap-partial-${trace.id}`,
      from: null,
      to: earliestSourceEventTime,
      durationMs: null,
      description: 'Prior source history exists on remote host but was not retrieved within pagination limit.',
      status: 'UNKNOWN',
    });
  }

  // If local file has no historical timestamp
  if (missingTimestampCount > 0 && eventsWithSourceTime.length === 0) {
    knownGaps.push({
      id: `gap-no-source-time-${traceObjectId}`,
      from: null,
      to: null,
      durationMs: null,
      description: 'Source creation and modification timestamps were not verifiable by browser sandbox APIs.',
      status: 'UNKNOWN',
    });
  }

  // Epistemic invariant: Complete history is unavailable for remote services
  const completeHistoryUnavailable = true;

  return {
    traceObjectId,
    totalEvents: events.length,
    distinctObservations,
    earliestSourceEventTime,
    latestSourceEventTime,
    firstObservedAt,
    lastObservedAt,
    missingTimestampCount,
    unreliableTimestampCount,
    knownGaps,
    completeHistoryUnavailable,
    coverageDisclaimer: COMPLETE_HISTORY_UNAVAILABLE_DISCLAIMER,
  };
}
