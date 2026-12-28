import { PermissionScope, EpistemicState } from './security';

export * from './security';

export type VerificationStatus = 'verified' | 'observed' | 'inferred' | 'unknown';

export type EventLifecycleType =
  | 'created'
  | 'captured'
  | 'modified'
  | 'published'
  | 'shared'
  | 'moved'
  | 'archived'
  | 'restored'
  | 'revision'
  | 'committed';

export type SourceType =
  | 'file'
  | 'url'
  | 'wikipedia'
  | 'github'
  | 'gdrive'
  | 'extension'
  | 'web'
  | 'database'
  | 'api'
  | 'USER_PROVIDED'
  | 'WIKIPEDIA_PUBLIC'
  | 'GITHUB_PUBLIC'
  | 'PUBLIC_WEB';

export type AccessLevel = 'read_only' | 'snapshot_only' | 'authorized_scope' | 'none';

export type ConnectionStatus = 'connected' | 'not_connected' | 'pending' | 'revoked' | 'error';

export interface TraceSource {
  id: string;
  name: string;
  type: SourceType;
  description: string;
  accessLevel: AccessLevel;
  status: ConnectionStatus;
  lastSynchronized: string | null;
  permissionScopes: PermissionScope[];
  icon: string;
  requiresExplicitConsent: boolean;
  dataBoundary: string;
}

export interface EvidenceItem {
  id: string;
  traceObjectId?: string;
  sourceId: string;
  sourceName: string;
  capturedAt: string;
  eventTime: string | null;
  evidenceType:
    | 'http_snapshot'
    | 'sha256_digest'
    | 'file_metadata'
    | 'git_commit'
    | 'tls_cert'
    | 'dns_record'
    | 'user_file_observation'
    | 'WIKIPEDIA_REVISION'
    | 'wikipedia_revision'
    | 'GITHUB_REPOSITORY_METADATA'
    | 'GITHUB_COMMIT'
    | 'github_commit'
    | 'web_page_metadata';
  externalRevisionId?: string;
  author?: string;
  comment?: string;
  verificationStatus: VerificationStatus;
  epistemicState?: EpistemicState;
  hash?: string;
  sha256?: string;
  hashAlgorithm?: 'SHA-256' | 'SHA-512' | 'BLAKE3';
  byteSize?: number;
  size?: number;
  uri?: string;
  mimeType?: string;
  rawPayloadSummary: string;
  provenanceChain?: string[];
  integrityStatus?: string;
  integrityNotice?: string;
  isDemo?: boolean;
}

/**
 * Controlled Universal Object Type Vocabulary (Step 5 Section 2)
 * Initial supported types:
 * FILE, IMAGE, DOCUMENT, URL, WIKIPEDIA_PAGE, GITHUB_REPOSITORY, WEB_PAGE, REVISION, EVENT
 * Future types (prepared, not implemented):
 * PRODUCT, SOCIAL_POST, APPLICATION, VIDEO, AUDIO, DOMAIN, ORGANIZATION, PERSON
 */
export type UniversalObjectType =
  | 'FILE'
  | 'IMAGE'
  | 'DOCUMENT'
  | 'URL'
  | 'WIKIPEDIA_PAGE'
  | 'GITHUB_REPOSITORY'
  | 'WEB_PAGE'
  | 'REVISION'
  | 'EVENT'
  // Backward compatibility aliases
  | 'file'
  | 'url'
  | 'document'
  | 'entity'
  | 'snapshot'
  | 'image'
  | 'dataset'
  | 'wikipedia_page'
  | 'PUBLIC_WEB_PAGE'
  // Future types (controlled specification)
  | 'PRODUCT'
  | 'SOCIAL_POST'
  | 'APPLICATION'
  | 'VIDEO'
  | 'AUDIO'
  | 'DOMAIN'
  | 'ORGANIZATION'
  | 'PERSON';

export type IdentityStatus = 'CONFIRMED' | 'RESOLVED' | 'UNRESOLVED' | 'AMBIGUOUS' | 'UNKNOWN';

export type ObjectEquivalence = 'SAME_OBJECT' | 'POSSIBLY_SAME' | 'DIFFERENT_OBJECT' | 'UNKNOWN';

export interface TraceObject {
  id: string;
  name: string; // Preserved for backward compatibility
  displayName?: string; // Step 5: User-facing display title
  objectType: UniversalObjectType;
  canonicalIdentity?: string; // Step 5: Deterministic unique resource identity
  identityFingerprint?: string; // Step 5: Conceptual identity fingerprint (separate from content SHA-256)
  identityStatus?: IdentityStatus; // Step 5: Identity resolution state
  sourceIds?: string[]; // Step 5: All sources observing this digital object
  externalIdentifiers?: Record<string, string>; // Step 5: External reference IDs (e.g. { githubOwner, githubRepo, wikiPageId })
  type?: 'file' | 'url' | 'document' | 'entity' | 'snapshot' | 'repository' | 'web_page' | 'wikipedia_page';
  mimeType?: string;
  size?: number;
  createdAt?: string; // 'UNKNOWN' if unavailable from browser/source
  capturedAt?: string;
  updatedAt?: string;
  sha256?: string;
  epistemicState?: EpistemicState;
  sourceId?: string; // 'USER_PROVIDED' | 'WIKIPEDIA_PUBLIC' | 'GITHUB_PUBLIC' | 'PUBLIC_WEB'
  isDemo?: boolean;
  originSourceId?: string;
  firstObservedAt?: string;
  lastObservedAt?: string;
  integrityHash?: string;
  verificationStatus?: VerificationStatus;
  metadata?: Record<string, string | number | boolean>;
  eventCount: number;
  evidenceCount: number;
  observationCount?: number;
  canonicalUrl?: string;
  externalId?: string;
  language?: string;
  revisionCount?: number;
  earliestRevisionDate?: string;
  latestRevisionDate?: string;
  events?: TraceEvent[];
  evidence?: EvidenceItem[];
  observations?: Observation[];
}

/**
 * Normalized Observation Model (Step 5 Section 17)
 * Distinguishes what the source claims happened from when RETRACE observed it.
 */
export interface Observation {
  id: string;
  traceObjectId: string;
  sourceId: string;
  sourceName?: string;
  capturedAt: string; // When RETRACE made this observation
  sourceEventTime?: string | null; // What the source says happened historically
  evidenceIds?: string[];
  epistemicState: EpistemicState;
  status: 'ACTIVE' | 'SUPERSEDED' | 'ARCHIVED';
  isDemo?: boolean;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

/**
 * Source Conflict Record (Step 5 Section 16)
 * Deterministic detection when overlapping sources report incompatible identity values.
 */
export type ConflictStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface ConflictRecord {
  id: string;
  traceObjectId: string;
  field: string;
  sourceA: string;
  valueA: string;
  sourceB: string;
  valueB: string;
  detectedAt: string;
  status: ConflictStatus;
  resolutionNote?: string;
  resolvedAt?: string;
}

/**
 * Fact vs Claim Model (Step 5 Section 14)
 * Every FACT is directly supported by evidence.
 * A CLAIM is derived from multiple facts and must cite its supporting evidence.
 */
export interface FactItem {
  id: string;
  traceObjectId: string;
  field: string;
  value: string | number | boolean;
  sourceId: string;
  evidenceId: string;
  observedAt: string;
  epistemicState: EpistemicState;
}

export interface ClaimItem {
  id: string;
  traceObjectId: string;
  claim: string;
  supportingFactIds: string[];
  supportingEvidenceIds: string[];
  derivedAt: string;
  epistemicState: EpistemicState;
}

/**
 * Evidence Coverage Metric (Step 5 Section 13 & 15)
 */
export interface EvidenceCoverage {
  observedCount: number;
  verifiedCount: number;
  inferredCount: number;
  unknownCount: number;
  evidenceCount: number;
  observedFactsCount: number;
  verifiedFactsCount: number;
  inferredFactsCount: number;
  unknownFactsCount: number;
  coveragePercentage: number;
}

export interface TraceEvent {
  id: string;
  objectId: string;
  lifecycle: EventLifecycleType;
  title: string;
  description: string;
  timestamp: string;
  historicalTimestamp?: string;
  observedAt: string;
  revisionId?: string;
  author?: string;
  comment?: string;
  sizeDiff?: number;
  sourceId: string;
  sourceName?: string;
  verificationStatus: VerificationStatus;
  epistemicState?: EpistemicState;
  actorOrOrigin?: string;
  evidenceIds: string[];
  diffSummary?: {
    field: string;
    before: string;
    after: string;
  }[];
  isDemo?: boolean;
  sourceEventId?: string | null;
  sourceTime?: string | null;
  sourceTimePrecision?: 'exact' | 'date_only' | 'approximate' | 'unknown';
  sourceTimeAvailability?: 'available' | 'unavailable' | 'unreliable';
  hasContentSnapshot?: boolean;
  contentSnapshotSummary?: string;
  parentEventId?: string;
  validationStatus?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export interface Relationship {
  id: string;
  sourceNodeId: string;
  sourceNodeType: 'object' | 'source' | 'event' | 'person' | 'website' | 'application';
  targetNodeId: string;
  targetNodeType: 'object' | 'source' | 'event' | 'person' | 'website' | 'application';
  relationshipType: 'published_to' | 'modified_by' | 'sourced_from' | 'contains_event' | 'verified_by' | 'referenced_in' | 'edited_by';
  label: string;
  confidence: number; // 0.0 - 1.0
  verificationStatus: VerificationStatus;
  evidenceId?: string;
  isDemo?: boolean;
}

export * from '@/lib/graph/graphTypes';
export * from '@/lib/timeline/timelineTypes';
export type {
  EvidenceClassification,
  EvidenceAcquisitionMethod,
  EvidenceValidationStatus,
  ContentStorageState,
  EvidenceProvenance as InvestigationEvidenceProvenance,
  EvidenceRelationshipType,
  RelationshipOrigin,
  EvidenceRelationship,
  CorroborationCheckResult,
  ExtendedConflictRecord,
  ConflictInvestigationStatus,
  ClaimOrigin,
  ClaimReviewStatus,
  InvestigationClaim,
  InvestigationCoverageReport,
  CaseStatus,
  CaseActivityEntry,
  InvestigationCase,
  InvestigationReportExport,
} from '@/lib/investigation/investigationTypes';

export interface TimelineSnapshot {
  id: string;
  timestamp: string;
  title: string;
  reconstructionScore: number;
  events: TraceEvent[];
  sealedHash: string;
  isDemo?: boolean;
}

export interface WorkspacePrivacyConfig {
  permissionFirstEnforced: boolean;
  localMemoryOnly: boolean;
  zeroExternalTelemetry: boolean;
  dataRetentionDays: number;
  autoRevokeInactiveSources: boolean;
  allowInferredRelationships: boolean;
}
