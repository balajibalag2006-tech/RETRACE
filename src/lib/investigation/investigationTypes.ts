/**
 * RETRACE Investigation & Evidence Intelligence Types
 * Step 7 Domain Models & Invariants
 */

import { EpistemicState } from '@/types/security';
import { UniversalObjectType } from '@/types';

// ============================================================================
// 1. Evidence Provenance & Classification
// ============================================================================

export type EvidenceClassification =
  | 'ORIGINAL_RECORD'   // Direct snapshot, raw file, or connector revision
  | 'DERIVED_SUMMARY'   // System-aggregated summary, diff, or normalized representation
  | 'USER_ANNOTATION';  // User-created note, label, or manual comment

export type EvidenceAcquisitionMethod =
  | 'direct_upload'
  | 'automated_connector_sync'
  | 'user_snapshot'
  | 'derived_aggregation'
  | 'manual_entry';

export type EvidenceValidationStatus =
  | 'VALID'
  | 'FLAGGED'
  | 'UNVALIDATED'
  | 'REVOKED';

export type ContentStorageState =
  | 'LOCALLY_STORED'    // Full binary or text blob stored in vault
  | 'METADATA_ONLY'     // Headers, timestamps, and hash recorded; raw blob not retained
  | 'UNAVAILABLE';      // Source snapshot failed or missing

export interface EvidenceProvenance {
  evidenceId: string;
  evidenceType: string;
  associatedTraceObjectIds: string[];
  sourceId: string;
  sourceEventId?: string | null;
  originalSourceUrl?: string | null;
  capturedAt: string;
  sourceTimestamp?: string | null;
  acquisitionMethod: EvidenceAcquisitionMethod;
  originalFilename?: string | null;
  contentType?: string | null;
  byteSize?: number | null;
  sha256?: string | null;
  parentEvidenceIds: string[];
  derivedEvidenceIds: string[];
  permissionScope?: string | null;
  authorizedAt?: string | null;
  epistemicState: EpistemicState;
  validationStatus: EvidenceValidationStatus;
  classification: EvidenceClassification;
  storageState: ContentStorageState;
  isDeleted: boolean;
  integrityNotice: string;
}

// ============================================================================
// 2. Evidence Relationships
// ============================================================================

export type EvidenceRelationshipType =
  | 'SUPPORTS'
  | 'CONTRADICTS'
  | 'DERIVED_FROM'
  | 'CORROBORATES'
  | 'REFERENCES'
  | 'RELATED_TO';

export type RelationshipOrigin =
  | 'SYSTEM_DERIVED'
  | 'USER_ASSERTION';

export interface EvidenceRelationship {
  id: string;
  sourceId: string;           // Evidence ID, Claim ID, or Trace ID
  sourceType: 'evidence' | 'claim' | 'trace';
  targetId: string;           // Evidence ID, Claim ID, or Trace ID
  targetType: 'evidence' | 'claim' | 'trace';
  relationshipType: EvidenceRelationshipType;
  supportingEvidenceIds: string[];
  provenance: string[];
  epistemicState: EpistemicState;
  origin: RelationshipOrigin;
  derivationRule?: string;
  userExplanation?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface CorroborationCheckResult {
  isIndependent: boolean;
  sharedSourceId: string | null;
  reason: string;
  sourceA: string;
  sourceB: string;
}

// ============================================================================
// 3. Contradiction & Conflict Investigation
// ============================================================================

export type ConflictInvestigationStatus =
  | 'OPEN'
  | 'REVIEWED'
  | 'RESOLVED'
  | 'UNRESOLVED';

export interface ExtendedConflictRecord {
  id: string;
  traceObjectId: string;
  field: string;
  sourceA: string;
  valueA: string;
  timestampA?: string | null;
  evidenceIdA?: string | null;
  sourceB: string;
  valueB: string;
  timestampB?: string | null;
  evidenceIdB?: string | null;
  detectedAt: string;
  status: ConflictInvestigationStatus;
  explanation: string;
  differingTimestamps: boolean;
  differingScope: boolean;
  differingSemantics: boolean;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  isDemo?: boolean;
}

// ============================================================================
// 4. Claims & Conclusion Ledger
// ============================================================================

export type ClaimReviewStatus =
  | 'DRAFT'
  | 'NEEDS_EVIDENCE'
  | 'SUPPORTED_BY_AVAILABLE_EVIDENCE'
  | 'CONTESTED'
  | 'INCONCLUSIVE';

export type ClaimOrigin =
  | 'USER_AUTHORED'
  | 'SYSTEM_DERIVED';

export interface InvestigationClaim {
  id: string;
  caseId?: string | null;
  text: string;
  associatedTraceIds: string[];
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  origin: ClaimOrigin;
  epistemicState: EpistemicState;
  reviewStatus: ClaimReviewStatus;
  createdAt: string;
  updatedAt: string;
  reviewerExplanation?: string;
  derivationRule?: string;
  isDemo?: boolean;
}

// ============================================================================
// 5. Evidence Coverage & Quality Indicators
// ============================================================================

export interface InvestigationCoverageReport {
  relevantEvidenceCount: number;
  distinctSourceCount: number;
  distinctSourceIds: string[];
  provenanceAvailableCount: number;
  missingSourceReferenceCount: number;
  openConflictCount: number;
  resolvedConflictCount: number;
  totalClaimsCount: number;
  unsupportedClaimCount: number;
  contestedClaimCount: number;
  supportedClaimCount: number;
  earliestSourceTimestamp: string | null;
  latestSourceTimestamp: string | null;
  firstObservationTimestamp: string | null;
  lastObservationTimestamp: string | null;
  unobservedIntervalCount: number;
  independentCorroborationRatio: number; // 0.0 - 1.0
  knownLimitations: string[];
  epistemicNotice: string;
}

// ============================================================================
// 6. Investigation Case Model
// ============================================================================

export type CaseStatus = 'OPEN' | 'PAUSED' | 'CLOSED';

export interface CaseActivityEntry {
  id: string;
  timestamp: string;
  action:
    | 'CASE_CREATED'
    | 'STATUS_CHANGED'
    | 'TRACE_LINKED'
    | 'TRACE_UNLINKED'
    | 'EVIDENCE_ADDED'
    | 'EVIDENCE_REMOVED'
    | 'CLAIM_CREATED'
    | 'CLAIM_UPDATED'
    | 'CONFLICT_RESOLVED'
    | 'CONFLICT_REOPENED'
    | 'NOTE_UPDATED'
    | 'REPORT_GENERATED';
  description: string;
  actor: string;
}

export interface InvestigationCase {
  id: string;
  title: string;
  objective: string;
  status: CaseStatus;
  associatedTraceIds: string[];
  selectedEvidenceIds: string[];
  relatedClaimIds: string[];
  relatedConflictIds: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  activityLog: CaseActivityEntry[];
  isDemo?: boolean;
}

// ============================================================================
// 7. Investigation Report
// ============================================================================

export interface InvestigationReportExport {
  schemaVersion: 'retrace-investigation-report-v1';
  generatedAt: string;
  generator: string;
  case: {
    id: string;
    title: string;
    objective: string;
    status: CaseStatus;
    createdAt: string;
    updatedAt: string;
    notes: string;
  };
  scope: {
    authorizedSources: string[];
    associatedTraces: {
      id: string;
      name: string;
      objectType: UniversalObjectType;
      canonicalIdentity?: string;
    }[];
    timelineBoundaries: {
      earliestSourceTime: string | null;
      latestSourceTime: string | null;
      firstObservedTime: string | null;
      lastObservedTime: string | null;
    };
  };
  evidenceInventory: {
    id: string;
    type: string;
    sourceId: string;
    sourceName: string;
    capturedAt: string;
    eventTime: string | null;
    sha256?: string;
    classification: EvidenceClassification;
    storageState: ContentStorageState;
    provenanceChain: string[];
    isDemo?: boolean;
  }[];
  claimsLedger: {
    id: string;
    text: string;
    origin: ClaimOrigin;
    reviewStatus: ClaimReviewStatus;
    epistemicState: EpistemicState;
    supportingEvidenceIds: string[];
    contradictingEvidenceIds: string[];
    reviewerExplanation?: string;
  }[];
  conflictsReview: {
    id: string;
    field: string;
    sourceA: string;
    valueA: string;
    sourceB: string;
    valueB: string;
    status: ConflictInvestigationStatus;
    resolutionNote?: string;
    differingTimestamps: boolean;
  }[];
  epistemicTaxonomy: {
    directlyObserved: string[];
    sourceReported: string[];
    userAssertions: string[];
    systemDerived: string[];
    unknownOrUnavailable: string[];
  };
  coverageAndLimitations: {
    relevantEvidenceCount: number;
    distinctSourceCount: number;
    missingSourceReferences: number;
    knownLimitations: string[];
    epistemicNotice: string;
  };
  disclaimer: string;
}
