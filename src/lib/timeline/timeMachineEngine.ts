/**
 * RETRACE Time Machine Engine
 * Step 6 Section 5: Historical Inspection, Point-in-Time Reconstruction & Navigation
 */

import { EvidenceItem } from '@/types';
import { HistoricalEvent, TimeMachineState } from './timelineTypes';
import { sortHistoricalEvents } from './eventSorter';

export const HISTORICAL_STATE_UNAVAILABLE_MESSAGE =
  'Historical state unavailable — no supporting snapshot or revision was captured.';

/**
 * Evaluates the historical state at a given point in time or event index.
 */
export function inspectHistoricalState(
  events: HistoricalEvent[],
  allEvidence: EvidenceItem[],
  target: string | number, // ISO timestamp string or event index (0-based)
  traceObjectId: string
): TimeMachineState {
  // Ensure events are chronologically sorted (oldest first)
  const sorted = sortHistoricalEvents(events, {
    timeDimension: 'source_time',
    direction: 'oldest_first',
  });

  if (sorted.length === 0) {
    return {
      traceObjectId,
      selectedTimestamp: typeof target === 'string' ? target : null,
      selectedEvent: null,
      eventIndex: -1,
      totalEvents: 0,
      reconstructable: false,
      unavailableReason: HISTORICAL_STATE_UNAVAILABLE_MESSAGE,
      supportingEvidence: [],
      knownFields: {},
      changedFields: [],
      unchangedFields: [],
      unknownFields: ['content', 'author', 'timestamp', 'size'],
    };
  }

  let selectedIndex = 0;

  if (typeof target === 'number') {
    selectedIndex = Math.max(0, Math.min(target, sorted.length - 1));
  } else {
    const targetTimeMs = new Date(target).getTime();
    if (isNaN(targetTimeMs)) {
      selectedIndex = sorted.length - 1; // Default to latest if invalid date
    } else {
      // Find the most recent event on or before target time
      let candidateIndex = -1;
      for (let i = 0; i < sorted.length; i++) {
        const evTime = new Date(sorted[i].sourceTime || sorted[i].observationTime).getTime();
        if (evTime <= targetTimeMs) {
          candidateIndex = i;
        } else {
          break;
        }
      }
      selectedIndex = candidateIndex !== -1 ? candidateIndex : 0;
    }
  }

  const selectedEvent = sorted[selectedIndex];
  const previousEvent = selectedIndex > 0 ? sorted[selectedIndex - 1] : null;

  // Check if historical content snapshot was actually captured (Step 6 Section 5 invariant)
  const reconstructable = selectedEvent.hasContentSnapshot === true;
  const unavailableReason = reconstructable ? undefined : HISTORICAL_STATE_UNAVAILABLE_MESSAGE;

  // Find supporting evidence records
  const evidenceIdsSet = new Set(selectedEvent.evidenceIds || []);
  const supportingEvidence = allEvidence.filter(
    (ev) => evidenceIdsSet.has(ev.id) || (ev.traceObjectId === traceObjectId && selectedEvent.evidenceIds?.includes(ev.id))
  );

  // Field extraction & status breakdown
  const currentFields: Record<string, unknown> = {
    title: selectedEvent.title,
    eventType: selectedEvent.eventType || selectedEvent.lifecycle,
    source: selectedEvent.sourceName || selectedEvent.sourceId,
    epistemicState: selectedEvent.epistemicState,
    author: selectedEvent.author || selectedEvent.actorOrAuthor,
    sourceEventId: selectedEvent.sourceEventId || selectedEvent.revisionId,
    comment: selectedEvent.comment,
    sizeDiff: selectedEvent.sizeDiff,
  };

  if (selectedEvent.metadata) {
    for (const [k, v] of Object.entries(selectedEvent.metadata)) {
      if (v !== undefined) {
        currentFields[k] = v;
      }
    }
  }

  const previousFields: Record<string, unknown> = {};
  if (previousEvent) {
    previousFields.title = previousEvent.title;
    previousFields.eventType = previousEvent.eventType || previousEvent.lifecycle;
    previousFields.source = previousEvent.sourceName || previousEvent.sourceId;
    previousFields.epistemicState = previousEvent.epistemicState;
    previousFields.author = previousEvent.author || previousEvent.actorOrAuthor;
    previousFields.sourceEventId = previousEvent.sourceEventId || previousEvent.revisionId;
    previousFields.comment = previousEvent.comment;
    previousFields.sizeDiff = previousEvent.sizeDiff;
    if (previousEvent.metadata) {
      for (const [k, v] of Object.entries(previousEvent.metadata)) {
        if (v !== undefined) {
          previousFields[k] = v;
        }
      }
    }
  }

  const knownFields: Record<string, unknown> = {};
  const changedFields: { field: string; before: unknown; after: unknown }[] = [];
  const unchangedFields: { field: string; value: unknown }[] = [];
  const unknownFields: string[] = [];

  for (const [key, val] of Object.entries(currentFields)) {
    if (val === null || val === undefined || val === 'UNKNOWN' || val === '') {
      unknownFields.push(key);
    } else {
      knownFields[key] = val;
      if (previousEvent) {
        const prevVal = previousFields[key];
        if (prevVal === undefined || prevVal !== val) {
          changedFields.push({ field: key, before: prevVal ?? 'N/A', after: val });
        } else {
          unchangedFields.push({ field: key, value: val });
        }
      } else {
        // First event: all known fields are initial baseline values
        changedFields.push({ field: key, before: 'INITIAL', after: val });
      }
    }
  }

  // Content is unknown if no snapshot exists
  if (!reconstructable && !unknownFields.includes('contentSnapshot')) {
    unknownFields.push('contentSnapshot');
  }

  const selectedTimestamp =
    selectedEvent.sourceTime || selectedEvent.observationTime;

  return {
    traceObjectId,
    selectedTimestamp,
    selectedEvent,
    eventIndex: selectedIndex,
    totalEvents: sorted.length,
    reconstructable,
    unavailableReason,
    supportingEvidence,
    knownFields,
    changedFields,
    unchangedFields,
    unknownFields,
  };
}

/**
 * Navigation helpers for Time Machine inspection.
 */
export function getEarliestEvent(events: HistoricalEvent[]): HistoricalEvent | null {
  if (events.length === 0) return null;
  const sorted = sortHistoricalEvents(events, { direction: 'oldest_first' });
  return sorted[0];
}

export function getLatestEvent(events: HistoricalEvent[]): HistoricalEvent | null {
  if (events.length === 0) return null;
  const sorted = sortHistoricalEvents(events, { direction: 'oldest_first' });
  return sorted[sorted.length - 1];
}

export function getPreviousEvent(
  events: HistoricalEvent[],
  currentEventId: string
): HistoricalEvent | null {
  const sorted = sortHistoricalEvents(events, { direction: 'oldest_first' });
  const idx = sorted.findIndex((e) => e.id === currentEventId);
  if (idx <= 0) return null;
  return sorted[idx - 1];
}

export function getNextEvent(
  events: HistoricalEvent[],
  currentEventId: string
): HistoricalEvent | null {
  const sorted = sortHistoricalEvents(events, { direction: 'oldest_first' });
  const idx = sorted.findIndex((e) => e.id === currentEventId);
  if (idx === -1 || idx >= sorted.length - 1) return null;
  return sorted[idx + 1];
}
