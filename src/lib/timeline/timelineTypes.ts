/**
 * RETRACE Timeline & Time Machine Types
 * Step 6: Unified Historical Event & Time Machine Engine
 */

import { EpistemicState, EvidenceItem, TraceEvent, VerificationStatus } from '@/types';

export type TimestampPrecision = 'exact' | 'date_only' | 'approximate' | 'unknown';

export type TimestampAvailability = 'available' | 'unavailable' | 'unreliable';

export type TimeDimension = 'source_time' | 'observation_time';

export type SortDirection = 'newest_first' | 'oldest_first';

/**
 * Unified Historical Event Model (Step 6 Section 2 & 3)
 * Conforms to TraceEvent while providing strict separation of Source Time and Observation Time,
 * timestamp precision, availability, deduplication keys, and content snapshot guards.
 */
export interface HistoricalEvent extends TraceEvent {
  // Aliases and enhanced identifiers
  traceObjectId: string; // Alias for objectId
  eventType: string; // Lifecycle / event category
  sourceEventId: string | null; // Stable identifier from source (revision ID, commit hash, etc.)

  // Two strictly distinct time dimensions (Step 6 Section 3)
  sourceTime: string | null; // When source says event occurred (ISO string or null)
  sourceTimePrecision: TimestampPrecision; // Precision of source timestamp
  sourceTimeAvailability: TimestampAvailability; // Availability status
  observationTime: string; // When RETRACE actually observed/captured it (ISO string)

  // Epistemic & Provenance metadata
  epistemicState: EpistemicState;
  verificationStatus: VerificationStatus;
  actorOrAuthor: string | null;
  provenanceChain?: string[];
  validationStatus?: string;

  // Content snapshot guard (Step 6 Section 5 & 6)
  // NEVER claim to reconstruct a complete historical file/page if snapshots are unavailable
  hasContentSnapshot: boolean;
  contentSnapshotSummary?: string;

  // Hierarchical / Relationship navigation
  parentEventId?: string; // Preceding revision/commit event ID if known

  // Arbitrary source metadata
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

/**
 * Time Machine Historical State (Step 6 Section 5)
 */
export interface TimeMachineState {
  traceObjectId: string;
  selectedTimestamp: string | null;
  selectedEvent: HistoricalEvent | null;
  eventIndex: number;
  totalEvents: number;
  reconstructable: boolean;
  unavailableReason?: string;
  supportingEvidence: EvidenceItem[];
  knownFields: Record<string, unknown>;
  changedFields: {
    field: string;
    before: unknown;
    after: unknown;
  }[];
  unchangedFields: {
    field: string;
    value: unknown;
  }[];
  unknownFields: string[];
}

/**
 * Before-and-After Comparison Result (Step 6 Section 6)
 */
export interface ComparisonFieldChange {
  field: string;
  earlierValue: unknown;
  laterValue: unknown;
  changeType: 'added' | 'removed' | 'modified' | 'unchanged';
}

export interface ComparisonResult {
  earlierEvent: HistoricalEvent;
  laterEvent: HistoricalEvent;
  timeDifferenceMs: number | null;
  timeDifferenceFormatted: string | null;
  canCompareContent: boolean;
  contentComparisonNotice: string;
  metadataChanges: ComparisonFieldChange[];
  supportingEvidenceEarlier: string[];
  supportingEvidenceLater: string[];
}

/**
 * Historical Gap Record (Step 6 Section 7)
 */
export interface HistoricalGap {
  id: string;
  from: string | null;
  to: string | null;
  durationMs: number | null;
  description: string;
  status: 'CONFIRMED_GAP' | 'UNKNOWN';
}

/**
 * Historical Coverage Report (Step 6 Section 7)
 */
export interface HistoricalCoverageReport {
  traceObjectId: string;
  totalEvents: number;
  distinctObservations: number;
  earliestSourceEventTime: string | null;
  latestSourceEventTime: string | null;
  firstObservedAt: string;
  lastObservedAt: string;
  missingTimestampCount: number;
  unreliableTimestampCount: number;
  knownGaps: HistoricalGap[];
  completeHistoryUnavailable: boolean;
  coverageDisclaimer: string;
}

/**
 * Filter options for Timeline Queries
 */
export interface TimelineFilterOptions {
  traceObjectId?: string;
  sourceId?: string;
  eventType?: string;
  epistemicState?: EpistemicState;
  searchQuery?: string;
  startDate?: string;
  endDate?: string;
  timeDimension?: TimeDimension;
  sortDirection?: SortDirection;
}
