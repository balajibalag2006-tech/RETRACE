/**
 * RETRACE Multi-Source Trace Connector Framework
 *
 * Core Connector Contract & Controlled Vocabulary.
 *
 * Guiding Principles:
 * - "No permission = No access."
 * - Granular, least-privilege capabilities.
 * - Every connector declares what it accesses and what it CANNOT access.
 * - Normalized outputs (TraceObject, EvidenceItem, TraceEvent).
 * - Deterministic error taxonomy and lifecycle states.
 */

import { PermissionScope } from '@/types/security';
import { TraceObject, EvidenceItem, TraceEvent } from '@/types';

/**
 * Controlled Source Types (Section 2)
 * Initial vocabulary:
 * - USER_PROVIDED
 * - WIKIPEDIA_PUBLIC
 * - GITHUB_PUBLIC
 * - PUBLIC_WEB
 */
export type ConnectorSourceType =
  | 'USER_PROVIDED'
  | 'WIKIPEDIA_PUBLIC'
  | 'GITHUB_PUBLIC'
  | 'PUBLIC_WEB'
  | 'SOCIAL_PLATFORM';

export const ALLOWED_SOURCE_TYPES: ReadonlySet<ConnectorSourceType> = new Set([
  'USER_PROVIDED',
  'WIKIPEDIA_PUBLIC',
  'GITHUB_PUBLIC',
  'PUBLIC_WEB',
  'SOCIAL_PLATFORM',
]);

export function isValidSourceType(type: string): type is ConnectorSourceType {
  return ALLOWED_SOURCE_TYPES.has(type as ConnectorSourceType);
}

/**
 * Controlled Access Models
 */
export type ConnectorAccessModel = 'PUBLIC' | 'USER_AUTHORIZED';

/**
 * Controlled Connector Capabilities (Section 3)
 * Broad permissions like READ_EVERYTHING are strictly forbidden.
 */
export type ConnectorCapability =
  | 'READ_METADATA'
  | 'READ_HISTORY'
  | 'READ_REVISIONS'
  | 'READ_COMMITS'
  | 'READ_PUBLIC_CONTENT'
  | 'READ_IDENTIFIERS'
  | 'READ_LINKS';

export const ALLOWED_CAPABILITIES: ReadonlySet<ConnectorCapability> = new Set([
  'READ_METADATA',
  'READ_HISTORY',
  'READ_REVISIONS',
  'READ_COMMITS',
  'READ_PUBLIC_CONTENT',
  'READ_IDENTIFIERS',
  'READ_LINKS',
]);

export function isValidCapability(cap: string): cap is ConnectorCapability {
  return ALLOWED_CAPABILITIES.has(cap as ConnectorCapability);
}

/**
 * Controlled Connector Lifecycle States (Section 20)
 */
export type ConnectorLifecycleState =
  | 'IDLE'
  | 'VALIDATING'
  | 'WAITING_FOR_PERMISSION'
  | 'CONNECTING'
  | 'FETCHING'
  | 'NORMALIZING'
  | 'CREATING_TRACE'
  | 'UPDATING_GRAPH'
  | 'READY'
  | 'PARTIAL'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'INVALID_INPUT'
  | 'ACCESS_DENIED'
  | 'NOT_SUPPORTED'
  | 'FAILED';

/**
 * Controlled Error Taxonomy (Section 21)
 */
export type ConnectorErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_INSTAGRAM_URL'
  | 'CONNECTOR_NOT_IMPLEMENTED'
  | 'API_CONFIGURATION_REQUIRED'
  | 'AUTHORIZATION_REQUIRED'
  | 'PUBLIC_METADATA_UNAVAILABLE'
  | 'CONTENT_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'UNSUPPORTED_SOURCE'
  | 'SECURITY_BLOCKED'
  | 'PARTIAL_DATA'
  | 'UNKNOWN_ERROR';

/**
 * Input validation result
 */
export interface ValidationResult<TValidated = unknown> {
  valid: boolean;
  reason?: string;
  blockedType?: 'ssrf' | 'protocol' | 'host' | 'malformed' | 'unsupported';
  normalizedInput?: TValidated;
}

/**
 * Standard Permission Request Descriptor
 */
export interface PermissionRequest {
  sourceId: string;
  sourceName: string;
  accessModel: ConnectorAccessModel;
  requiredScopes: PermissionScope[];
  optionalScopes?: PermissionScope[];
  userConsentPrompt: string;
  whatWillBeAccessed: string[];
  whatWillNotBeAccessed: string[];
}

/**
 * Normalized Trace Output Bundle
 */
export interface NormalizedTraceBundle {
  traceObject: TraceObject;
  evidenceItems: EvidenceItem[];
  timelineEvents: TraceEvent[];
  sourceMetadata?: Record<string, string | number | boolean | null | undefined>;
  isPartialHistory?: boolean;
}

/**
 * Connector Execution Options
 */
export interface ConnectorTraceOptions {
  maxItems?: number;
  skipCache?: boolean;
  signal?: AbortSignal;
}

/**
 * Unified Connector Result
 */
export interface ConnectorResult<T = NormalizedTraceBundle> {
  success: boolean;
  state: ConnectorLifecycleState;
  data?: T;
  error?: string;
  errorCode?: ConnectorErrorCode;
  isPartialHistory?: boolean;
  timestamp: string;
}

/**
 * Standard Trace Connector Contract (Section 1)
 */
export interface TraceConnector<TInput = unknown, TOutput = NormalizedTraceBundle> {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly sourceType: ConnectorSourceType;
  readonly accessModel: ConnectorAccessModel;
  readonly capabilities: readonly ConnectorCapability[];
  readonly requiredScopes: PermissionScope[];
  readonly limitations: string[];

  /**
   * Fast synchronous check whether this connector can handle the given raw input.
   */
  canHandle(input: unknown): boolean;

  /**
   * Validates and normalizes input against security, protocol, and format boundaries.
   */
  validate(input: unknown): ValidationResult<TInput>;

  /**
   * Describes the permission requirements before network access.
   */
  requestPermission(): PermissionRequest;

  /**
   * Executes the trace extraction pipeline with active permission verification.
   */
  trace(input: TInput, options?: ConnectorTraceOptions): Promise<ConnectorResult<TOutput>>;
}
