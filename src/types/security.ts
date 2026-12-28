/**
 * RETRACE Security & Privacy Architecture Types
 * Universal Digital Trace & History Intelligence Platform
 *
 * Core Tenets:
 * 1. Explicit consent only.
 * 2. No permission = No access.
 * 3. Read-only access by default.
 * 4. Least-privilege permissions.
 * 5. Epistemic clarity: SHA-256 proves byte integrity, NOT event truth.
 */

/**
 * Epistemic verification states.
 * - OBSERVED: Directly captured from an authorized source.
 * - VERIFIED: Supported by an explicit verification mechanism or independent evidence.
 * - INFERRED: Derived from available evidence. Must NEVER be presented as verified.
 * - UNKNOWN: Information is unavailable or cannot be verified.
 */
export type EpistemicState = 'VERIFIED' | 'OBSERVED' | 'INFERRED' | 'UNKNOWN';

/**
 * Data classification levels for all handled payloads.
 *
 * Enforcement Rules:
 * - SECRET values must NEVER be rendered in UI.
 * - SECRET values must NEVER be written into normal logs.
 * - SECRET values must NEVER be sent to AI.
 * - SECRET values must NEVER appear in error messages.
 */
export type DataClassification =
  | 'PUBLIC'           // Publicly available source information.
  | 'USER_PROVIDED'   // Data explicitly uploaded or submitted by the user.
  | 'USER_AUTHORIZED' // Data retrieved from a source after explicit user authorization.
  | 'SENSITIVE'       // Potentially sensitive user information.
  | 'SECRET';         // Credentials, access tokens, refresh tokens, private keys, session secrets.

/**
 * Connector connection and lifecycle status.
 * Default for all connectors: NOT_CONNECTED.
 * No connector has implicit access.
 */
export type ConnectorStatus =
  | 'NOT_CONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'REVOKING'
  | 'REVOKED'
  | 'ERROR';

/**
 * Connector access modes. Default is read_only.
 */
export type AccessMode = 'read_only' | 'snapshot_only' | 'authorized_scope' | 'none';

/**
 * Granular permission scope definition.
 */
export interface PermissionScope {
  id: string;
  name: string;
  description: string;
  category?: 'metadata' | 'content' | 'diff' | 'signatures' | 'network';
  whatWillBeAccessed?: string;
  whyNeeded?: string;
  whatWillNotBeAccessed?: string;
  required: boolean;
  granted: boolean;
  dataClassification?: DataClassification;
}

/**
 * User explicit consent record.
 */
export interface ConsentRecord {
  id: string;
  sourceId: string;
  scopeIds: string[];
  purpose: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  consentVersion: string;
  clientFingerprint: string;
  isExplicitConsent: true;
}

/**
 * Source authorization state for connectors.
 * Every future connector must have:
 * - source
 * - access mode
 * - scopes
 * - granted_at
 * - revoked_at
 * - status (default: NOT_CONNECTED)
 * - last_accessed_at
 */
export interface SourceAuthorization {
  source: string;
  sourceName: string;
  access_mode: AccessMode;
  scopes: string[];
  granted_at: string | null;
  revoked_at: string | null;
  status: ConnectorStatus;
  last_accessed_at: string | null;
  activeConsentRecordId: string | null;
}

/**
 * Audit log event actions.
 */
export type AuditAction =
  | 'source_connected'
  | 'permission_granted'
  | 'permission_revoked'
  | 'data_imported'
  | 'evidence_created'
  | 'evidence_viewed'
  | 'data_exported'
  | 'data_deleted'
  | 'security_setting_changed'
  | 'trace_created'
  | 'file_observed'
  | 'trace_deleted'
  | 'wikipedia_permission_requested'
  | 'wikipedia_permission_granted'
  | 'wikipedia_permission_denied'
  | 'wikipedia_trace_started'
  | 'wikipedia_revision_ingested'
  | 'wikipedia_trace_completed'
  | 'wikipedia_trace_failed'
  | 'connector_selected'
  | 'connector_permission_requested'
  | 'connector_permission_granted'
  | 'connector_permission_denied'
  | 'connector_trace_started'
  | 'connector_evidence_ingested'
  | 'connector_trace_completed'
  | 'connector_trace_failed'
  | 'observation_created'
  | 'conflict_detected'
  | 'conflict_resolved';

/**
 * Immutable audit trail event.
 * Never logs raw secret or sensitive payloads.
 */
export interface AccessAuditEvent {
  id: string;
  timestamp: string;
  action: AuditAction;
  actor: string;
  sourceId?: string;
  sourceName?: string;
  targetResourceId?: string;
  dataClassification: DataClassification;
  description: string;
  metadata: Record<string, string | number | boolean>;
  status: 'success' | 'denied' | 'error';
}

/**
 * Security telemetry & defense events.
 */
export interface SecurityEvent {
  id: string;
  timestamp: string;
  type:
    | 'unauthorized_access_attempt'
    | 'revoked_permission_access_blocked'
    | 'unsafe_url_blocked'
    | 'localhost_access_blocked'
    | 'private_ip_blocked'
    | 'file_validation_failed'
    | 'secret_leak_prevented'
    | 'prompt_injection_flagged'
    | 'epistemic_elevation_prevented';
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: string;
  blocked: boolean;
}

/**
 * Evidence provenance metadata.
 */
export interface EvidenceProvenance {
  evidenceId: string;
  originSourceId: string;
  originSourceName: string;
  capturedAt: string;
  captureMethod: string;
  witnessChain: string[];
  integrityHash: string;
  hashAlgorithm: 'SHA-256' | 'SHA-512' | 'BLAKE3';
  /**
   * Fundamental epistemic invariant:
   * A SHA-256 digest proves integrity of the hashed bytes, NOT the truth of the underlying event.
   */
  hashIntegrityNotice: 'A SHA-256 digest proves integrity of the hashed bytes, not the truth of the underlying event.';
  epistemicState: EpistemicState;
  classification: DataClassification;
  isDemo: boolean;
}

/**
 * Data retention policy options.
 */
export type RetentionDuration = '1_day' | '7_days' | '30_days' | 'manual';

export interface RetentionPolicy {
  duration: RetentionDuration;
  days: number; // 0 for manual
  label: string;
  description: string;
  isDefault: boolean;
}
