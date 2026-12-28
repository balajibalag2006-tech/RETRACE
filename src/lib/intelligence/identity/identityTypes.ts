/**
 * RETRACE Universal Trace Object & Identity Intelligence Engine
 *
 * Core Identity Types & Controlled Vocabularies (Step 5 Section 1-7, 13-17)
 *
 * Epistemic Principle:
 * "Identify what we actually know before trying to explain what happened."
 */

import {
  UniversalObjectType,
  IdentityStatus,
  ObjectEquivalence,
  Observation,
  ConflictRecord,
  ConflictStatus,
  FactItem,
  ClaimItem,
  EvidenceCoverage,
  TraceObject,
} from '@/types';
import { EpistemicState } from '@/types/security';

export type {
  UniversalObjectType,
  IdentityStatus,
  ObjectEquivalence,
  Observation,
  ConflictRecord,
  ConflictStatus,
  FactItem,
  ClaimItem,
  EvidenceCoverage,
};

/**
 * Resolved Identity Descriptor
 * Produced by identityResolver.
 * Distinguishes conceptual object identity from display name and SHA-256 integrity.
 */
export interface ResolvedIdentity {
  /** Deterministic canonical identity string (e.g. 'github.com/microsoft/vscode', 'en.wikipedia.org/wiki/Artificial_intelligence') */
  canonicalIdentity: string;
  /** Identity fingerprint separate from SHA-256 content integrity (e.g. 'github:microsoft:vscode') */
  identityFingerprint: string;
  /** Display title for human UI presentation (never treated as identity) */
  displayName: string;
  /** Classified object type */
  objectType: UniversalObjectType;
  /** State of identity certainty */
  status: IdentityStatus;
  /** External structured keys (e.g. { owner: 'microsoft', repo: 'vscode' }) */
  externalIdentifiers: Record<string, string>;
  /** Origin source identification */
  sourceType: string;
  /** Epistemic boundary */
  epistemicState: EpistemicState;
  /** Optional SHA-256 content integrity hash (only for content-bearing objects like files) */
  contentSha256?: string;
  /** Primary canonical URL where available */
  canonicalUrl?: string;
}

/**
 * Historical Trace Summary (Step 5 Section 12)
 * Calculated deterministically without AI or heuristic fabrication.
 */
export interface HistorySummary {
  firstKnownSourceEventTime: string | null;
  latestKnownSourceEventTime: string | null;
  firstRetraceObservationTime: string;
  latestRetraceObservationTime: string;
  firstObservedByRetrace?: string;
  lastObservedByRetrace?: string;
  observationCount: number;
  evidenceCount: number;
  timelineEventCount: number;
  isPartialHistory: boolean;
  provenanceNotice: string;
}

/**
 * Trace Search Result (Step 5 Section 20)
 */
export interface TraceSearchResult {
  trace: TraceObject;
  matchField: 'id' | 'displayName' | 'canonicalIdentity' | 'sha256' | 'externalId' | 'canonicalUrl' | 'sourceId' | 'objectType';
  matchValue: string;
  relevanceScore: number;
}
