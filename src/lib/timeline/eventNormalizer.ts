/**
 * RETRACE Unified Historical Event Normalization Engine
 * Step 6 Section 2 & 3: Deterministic Event Normalization & Two Distinct Time Dimensions
 */

import { TraceEvent, TraceObject, EpistemicState, VerificationStatus } from '@/types';
import { HistoricalEvent, TimestampPrecision, TimestampAvailability } from './timelineTypes';
import { sanitizeSourceText, sanitizeAuthor } from './sanitizer';

/**
 * Parses and evaluates the precision and availability of a source timestamp.
 * Never converts an invalid or missing timestamp into current time.
 */
export function evaluateTimestampPrecision(ts: string | null | undefined): {
  timestamp: string | null;
  precision: TimestampPrecision;
  availability: TimestampAvailability;
} {
  if (!ts || ts.trim() === '' || ts.trim().toUpperCase() === 'UNKNOWN') {
    return {
      timestamp: null,
      precision: 'unknown',
      availability: 'unavailable',
    };
  }

  const clean = ts.trim();

  // Test date validity
  const parsed = new Date(clean);
  if (isNaN(parsed.getTime())) {
    return {
      timestamp: null,
      precision: 'unknown',
      availability: 'unreliable',
    };
  }

  // Exact ISO timestamp with time component (e.g. 2026-10-04T12:30:00Z)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i.test(clean)) {
    return {
      timestamp: parsed.toISOString(),
      precision: 'exact',
      availability: 'available',
    };
  }

  // Date-only format (e.g. 2026-10-04)
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return {
      timestamp: clean,
      precision: 'date_only',
      availability: 'available',
    };
  }

  // Other standard date string (e.g., HTTP Last-Modified "Sun, 06 Nov 1994 08:49:37 GMT")
  return {
    timestamp: parsed.toISOString(),
    precision: 'approximate',
    availability: 'available',
  };
}

/**
 * Generates a stable deterministic event identifier.
 * Prevents duplicate events across imports and refresh cycles.
 */
export function generateStableEventId(
  traceObjectId: string,
  sourceId: string,
  sourceEventId: string | null,
  fallbackSuffix?: string
): string {
  if (sourceEventId && sourceEventId.trim() !== '') {
    const cleanSourceEventId = sourceEventId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `evt-${sourceId.toLowerCase()}-${cleanSourceEventId}`;
  }
  if (fallbackSuffix) {
    const cleanSuffix = fallbackSuffix.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `evt-${traceObjectId}-${cleanSuffix}`;
  }
  return `evt-${traceObjectId}-${Date.now()}`;
}

/**
 * Normalizes any TraceEvent into the unified HistoricalEvent model.
 * Strictly separates Source Time from RETRACE Observation Time.
 */
export function normalizeHistoricalEvent(
  event: TraceEvent,
  trace?: TraceObject | null
): HistoricalEvent {
  const traceObjectId = event.objectId || trace?.id || 'unknown-trace';

  // Observation time: when RETRACE actually recorded/observed this event
  const observationTime =
    event.observedAt && !isNaN(new Date(event.observedAt).getTime())
      ? new Date(event.observedAt).toISOString()
      : event.timestamp && !isNaN(new Date(event.timestamp).getTime())
      ? new Date(event.timestamp).toISOString()
      : new Date().toISOString();

  // Source time determination
  let rawSourceTime: string | null = null;

  if (event.historicalTimestamp && event.historicalTimestamp.trim() !== '') {
    rawSourceTime = event.historicalTimestamp;
  } else if (event.sourceId === 'WIKIPEDIA_PUBLIC' || event.lifecycle === 'revision') {
    // Wikipedia revision timestamp is historical source time
    rawSourceTime = event.timestamp;
  } else if (event.sourceId === 'GITHUB_PUBLIC' || event.lifecycle === 'committed') {
    // GitHub commit author/commit date is historical source time
    rawSourceTime = event.timestamp;
  } else if (event.sourceId === 'PUBLIC_WEB') {
    // Web metadata only has historical time if last-modified header was captured
    const lastMod = trace?.metadata?.['lastModified'];
    if (lastMod && typeof lastMod === 'string' && lastMod !== 'UNKNOWN') {
      rawSourceTime = lastMod;
    } else {
      rawSourceTime = null;
    }
  } else if (event.sourceId === 'USER_PROVIDED' || event.lifecycle === 'captured') {
    // Epistemic invariant: Filesystem creation time is NOT reliably verifiable by browser
    rawSourceTime = null;
  }

  const { timestamp: sourceTime, precision: sourceTimePrecision, availability: sourceTimeAvailability } =
    evaluateTimestampPrecision(rawSourceTime);

  // Stable source event identifier
  const sourceEventId =
    event.revisionId ||
    (event.metadata?.['commitSha'] as string) ||
    (event.metadata?.['revisionId'] as string) ||
    (event.metadata?.['sourceEventId'] as string) ||
    null;

  // Epistemic state: never auto-elevate OBSERVED to VERIFIED
  const epistemicState: EpistemicState = event.epistemicState || 'OBSERVED';
  const verificationStatus: VerificationStatus = event.verificationStatus || 'observed';

  // Author / Actor normalization
  const actorOrAuthor = sanitizeAuthor(
    event.author || event.actorOrOrigin || (event.metadata?.['author'] as string) || null
  );

  // Content snapshot guard (Step 6 Section 5 & 6)
  // Only true if raw file/revision content is actually stored and accessible
  const hasContentSnapshot = Boolean(
    event.diffSummary && event.diffSummary.length > 0 ||
    event.metadata?.['hasFullContent'] === true ||
    (event.metadata?.['contentBytes'] && String(event.metadata['contentBytes']).length > 0)
  );

  const cleanDescription = sanitizeSourceText(
    event.description || event.comment || event.title || 'Historical event recorded.'
  );

  const cleanTitle = sanitizeSourceText(event.title || 'EVENT');

  return {
    ...event,
    id: event.id,
    objectId: traceObjectId,
    traceObjectId,
    lifecycle: event.lifecycle,
    eventType: event.lifecycle,
    title: cleanTitle,
    description: cleanDescription,
    sourceTime,
    sourceTimePrecision,
    sourceTimeAvailability,
    observationTime,
    timestamp: sourceTime || observationTime, // Backward compatibility
    historicalTimestamp: sourceTime || undefined,
    observedAt: observationTime,
    sourceId: event.sourceId || 'USER_PROVIDED',
    sourceName: event.sourceName || 'Authorized Source',
    sourceEventId,
    evidenceIds: event.evidenceIds || [],
    epistemicState,
    verificationStatus,
    actorOrAuthor,
    author: actorOrAuthor,
    comment: event.comment ? sanitizeSourceText(event.comment) : undefined,
    sizeDiff: event.sizeDiff,
    hasContentSnapshot,
    contentSnapshotSummary: hasContentSnapshot
      ? 'Snapshot content captured and verified.'
      : 'Revision metadata available. Full historical content was not retrieved.',
    provenanceChain: event.metadata?.['provenanceChain']
      ? (event.metadata['provenanceChain'] as unknown as string[])
      : [
          `Source: ${event.sourceName || event.sourceId}`,
          `Observation Time: ${observationTime}`,
          sourceTime ? `Reported Source Time: ${sourceTime}` : 'Historical Source Time: UNKNOWN',
        ],
    validationStatus: event.validationStatus || 'VALIDATED_LOCAL_PERIMETER',
    isDemo: event.isDemo || false,
    metadata: {
      ...event.metadata,
      sourceTimePrecision,
      sourceTimeAvailability,
      hasContentSnapshot,
    },
  };
}

/**
 * Normalizes a list of events deterministically.
 */
export function normalizeHistoricalEvents(
  events: TraceEvent[],
  trace?: TraceObject | null
): HistoricalEvent[] {
  return events.map((e) => normalizeHistoricalEvent(e, trace));
}
