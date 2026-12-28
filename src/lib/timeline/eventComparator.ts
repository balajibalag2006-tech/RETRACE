/**
 * RETRACE Before-and-After Historical Event Comparator
 * Step 6 Section 6: State Comparison & Unsupported Content Comparison Prevention
 */

import { ComparisonResult, ComparisonFieldChange, HistoricalEvent } from './timelineTypes';

export const CONTENT_COMPARISON_UNAVAILABLE_MESSAGE =
  'Revision metadata available. Content-level comparison cannot be performed — no raw snapshot was captured.';

/**
 * Formats a duration in milliseconds into a concise human-readable string.
 */
export function formatTimeDifference(durationMs: number): string {
  if (durationMs < 0) durationMs = Math.abs(durationMs);
  if (durationMs === 0) return '0 seconds (identical timestamp)';

  const seconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    const remHours = hours % 24;
    return `${days} day${days > 1 ? 's' : ''}${remHours > 0 ? `, ${remHours} hr${remHours > 1 ? 's' : ''}` : ''}`;
  }
  if (hours > 0) {
    const remMinutes = minutes % 60;
    return `${hours} hour${hours > 1 ? 's' : ''}${remMinutes > 0 ? `, ${remMinutes} min` : ''}`;
  }
  if (minutes > 0) {
    const remSeconds = seconds % 60;
    return `${minutes} minute${minutes > 1 ? 's' : ''}${remSeconds > 0 ? `, ${remSeconds} sec` : ''}`;
  }
  return `${seconds} second${seconds > 1 ? 's' : ''}`;
}

/**
 * Compares two historical events or states.
 * Enforces metadata-only comparisons when content snapshots were not captured.
 */
export function compareHistoricalEvents(
  eventA: HistoricalEvent,
  eventB: HistoricalEvent
): ComparisonResult {
  // Determine chronological order: earlier vs later
  const timeA = new Date(eventA.sourceTime || eventA.observationTime).getTime();
  const timeB = new Date(eventB.sourceTime || eventB.observationTime).getTime();

  let earlier: HistoricalEvent;
  let later: HistoricalEvent;

  if (timeA <= timeB) {
    earlier = eventA;
    later = eventB;
  } else {
    earlier = eventB;
    later = eventA;
  }

  // Calculate time difference if both have valid source timestamps
  let timeDifferenceMs: number | null = null;
  let timeDifferenceFormatted: string | null = null;

  if (earlier.sourceTime && later.sourceTime) {
    const srcEarlierMs = new Date(earlier.sourceTime).getTime();
    const srcLaterMs = new Date(later.sourceTime).getTime();
    if (!isNaN(srcEarlierMs) && !isNaN(srcLaterMs)) {
      timeDifferenceMs = Math.abs(srcLaterMs - srcEarlierMs);
      timeDifferenceFormatted = formatTimeDifference(timeDifferenceMs);
    }
  }

  // Content comparison guard:
  // Step 6 Section 6 invariant: If actual revision content is unavailable,
  // explain that a content-level comparison cannot be performed.
  const canCompareContent = earlier.hasContentSnapshot === true && later.hasContentSnapshot === true;
  const contentComparisonNotice = canCompareContent
    ? 'Both historical states have verified snapshot contents available for comparison.'
    : CONTENT_COMPARISON_UNAVAILABLE_MESSAGE;

  // Extract comparable metadata
  const earlierFields: Record<string, unknown> = {
    title: earlier.title,
    eventType: earlier.eventType || earlier.lifecycle,
    source: earlier.sourceName || earlier.sourceId,
    sourceEventId: earlier.sourceEventId || earlier.revisionId,
    author: earlier.author || earlier.actorOrAuthor,
    comment: earlier.comment || earlier.description,
    sizeDiff: earlier.sizeDiff,
    epistemicState: earlier.epistemicState,
  };

  const laterFields: Record<string, unknown> = {
    title: later.title,
    eventType: later.eventType || later.lifecycle,
    source: later.sourceName || later.sourceId,
    sourceEventId: later.sourceEventId || later.revisionId,
    author: later.author || later.actorOrAuthor,
    comment: later.comment || later.description,
    sizeDiff: later.sizeDiff,
    epistemicState: later.epistemicState,
  };

  if (earlier.metadata) {
    for (const [k, v] of Object.entries(earlier.metadata)) {
      if (v !== undefined) earlierFields[k] = v;
    }
  }
  if (later.metadata) {
    for (const [k, v] of Object.entries(later.metadata)) {
      if (v !== undefined) laterFields[k] = v;
    }
  }

  const allKeys = Array.from(new Set([...Object.keys(earlierFields), ...Object.keys(laterFields)]));
  const metadataChanges: ComparisonFieldChange[] = [];

  for (const key of allKeys) {
    const valEarly = earlierFields[key];
    const valLate = laterFields[key];

    const hasEarly = valEarly !== undefined && valEarly !== null && valEarly !== 'UNKNOWN' && valEarly !== '';
    const hasLate = valLate !== undefined && valLate !== null && valLate !== 'UNKNOWN' && valLate !== '';

    if (!hasEarly && hasLate) {
      metadataChanges.push({
        field: key,
        earlierValue: valEarly ?? 'N/A',
        laterValue: valLate,
        changeType: 'added',
      });
    } else if (hasEarly && !hasLate) {
      metadataChanges.push({
        field: key,
        earlierValue: valEarly,
        laterValue: valLate ?? 'N/A',
        changeType: 'removed',
      });
    } else if (hasEarly && hasLate) {
      if (valEarly !== valLate) {
        metadataChanges.push({
          field: key,
          earlierValue: valEarly,
          laterValue: valLate,
          changeType: 'modified',
        });
      } else {
        metadataChanges.push({
          field: key,
          earlierValue: valEarly,
          laterValue: valLate,
          changeType: 'unchanged',
        });
      }
    }
  }

  return {
    earlierEvent: earlier,
    laterEvent: later,
    timeDifferenceMs,
    timeDifferenceFormatted,
    canCompareContent,
    contentComparisonNotice,
    metadataChanges,
    supportingEvidenceEarlier: earlier.evidenceIds || [],
    supportingEvidenceLater: later.evidenceIds || [],
  };
}
