/**
 * RETRACE AI Investigator & Evidence-Grounded Reasoning Engine Types
 * Step 8 Architecture & Invariants
 */

import { EpistemicState } from '@/types/security';
import { UniversalObjectType } from '@/types';

// ============================================================================
// 1. Investigation Modes & Providers
// ============================================================================

export type InvestigationMode =
  | 'EXPLAIN'        // Explain a trace object or event using selected evidence
  | 'RECONSTRUCT'    // Produce an evidence-backed chronological narrative from actual timeline events
  | 'COMPARE'        // Compare two selected observations, revisions or metadata states
  | 'CONNECTIONS'    // Explain existing graph relationships and their supporting records
  | 'CONTRADICTIONS'  // Explain conflicting records, differences in timestamps or scope, and unresolved disputes
  | 'EVIDENCE_GAPS'  // Identify unanswered questions and missing records that limit the investigation
  | 'CLAIM_REVIEW';  // Evaluate a user-selected claim against its linked supporting and contradicting evidence

export type ProviderMode =
  | 'DETERMINISTIC'  // Built-in rule-based reasoning engine (100% offline, zero network)
  | 'LOCAL'          // Compatible local model endpoint (e.g. Ollama, LM Studio, vLLM)
  | 'REMOTE'         // Explicitly configured external AI provider via secure server-side proxy
  | 'UNAVAILABLE';   // Provider unconfigured or disabled

export type FindingClassification =
  | 'OBSERVED'        // Directly recorded from authorized source or user-provided input
  | 'SOURCE_REPORTED' // Reported by third-party metadata/revision comments, not independently verified
  | 'INFERRED'        // Derived or deduced by heuristic/model reasoning; tentative
  | 'UNKNOWN';        // Cannot be established from available records

// ============================================================================
// 2. Structured Response Schema (Section 7)
// ============================================================================

export interface InvestigatorFinding {
  id: string;
  findingText: string;
  classification: FindingClassification;
  supportingRecordIds: string[];
  contradictingRecordIds: string[];
  explanationOfReasoning: string;
  limitations: string[];
}

export interface InvestigatorInference {
  id: string;
  inferenceText: string;
  confidenceLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  groundingRecordIds: string[];
  alternativeExplanations?: string[];
}

export interface SourceReferenceItem {
  recordId: string;
  recordType: string;
  sourceId: string;
  sourceName: string;
  sourceUrl?: string | null;
  historicalTimestamp?: string | null;
  observationTimestamp?: string | null;
  epistemicState: EpistemicState;
  sha256?: string | null;
}

export interface ContextCoverageInfo {
  totalSelectedRecords: number;
  analyzedRecords: number;
  omittedRecords: number;
  truncationNotice?: string | null;
  earliestTimestamp?: string | null;
  latestTimestamp?: string | null;
  distinctSourcesCount: number;
  distinctSources: string[];
}

export interface InvestigatorResultSchema {
  summary: string;
  mode: InvestigationMode;
  findings: InvestigatorFinding[];
  supportingEvidenceReferences: string[];
  contradictingEvidenceReferences: string[];
  inferences: InvestigatorInference[];
  unknownsAndLimitations: string[];
  suggestedNextEvidence: string[];
  sourceReferences: SourceReferenceItem[];
  contextCoverage: ContextCoverageInfo;
  epistemicNotice: string;
  insufficientEvidence: boolean;
  insufficientEvidenceReason?: string;
}

// ============================================================================
// 3. Investigation Context Model (Section 4)
// ============================================================================

export type ContextRecordType =
  | 'evidence'
  | 'timeline_event'
  | 'trace_object'
  | 'observation'
  | 'claim'
  | 'conflict'
  | 'relationship'
  | 'case_note';

export type ContentClassification =
  | 'ORIGINAL_RECORD'
  | 'DERIVED_SUMMARY'
  | 'USER_AUTHORED'
  | 'SOURCE_REPORTED';

export interface InvestigatorContextItem {
  recordId: string;
  recordType: ContextRecordType;
  sourceId: string;
  sourceName: string;
  sourceUrl?: string | null;
  historicalTimestamp?: string | null;
  observationTimestamp?: string | null;
  epistemicState: EpistemicState;
  supportingEvidenceIds: string[];
  contentClassification: ContentClassification;
  title: string;
  summaryContent: string;
  sha256?: string | null;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export interface AssembledInvestigationContext {
  items: InvestigatorContextItem[];
  totalItemCount: number;
  includedItemCount: number;
  omittedCount: number;
  truncationReasons: string[];
  selectedRecordIds: string[];
  earliestHistoricalTime?: string | null;
  latestHistoricalTime?: string | null;
  distinctSources: string[];
  traceObjectId?: string;
  caseId?: string;
  rawCharacterCount: number;
}

// ============================================================================
// 4. Provider & Execution Contracts (Section 2)
// ============================================================================

export interface ProviderCapability {
  supportsStreaming: boolean;
  maxContextTokens: number;
  supportsJsonSchema: boolean;
  isLocalOnly: boolean;
  requiresApiKey: boolean;
}

export interface ProviderConfig {
  id: string;
  name: string;
  mode: ProviderMode;
  endpointUrl?: string;
  modelIdentifier?: string;
  apiKeyConfigured?: boolean; // Never contains the actual key in client state
  enabled: boolean;
  maxContextLength?: number;
  timeoutMs?: number;
}

export interface InvestigatorRequest {
  userPrompt: string;
  mode: InvestigationMode;
  context: AssembledInvestigationContext;
  providerConfig: ProviderConfig;
  signal?: AbortSignal;
}

export interface InvestigatorResponse {
  result: InvestigatorResultSchema;
  providerMode: ProviderMode;
  modelIdentifier?: string;
  durationMs: number;
  rawResponseTokens?: number;
  warnings: string[];
}

export interface InvestigatorProvider {
  id: string;
  name: string;
  mode: ProviderMode;
  capabilities: ProviderCapability;
  testConnection(): Promise<{ ok: boolean; message: string; latencyMs?: number }>;
  execute(req: InvestigatorRequest): Promise<InvestigatorResponse>;
}

// ============================================================================
// 5. Consent & Privacy (Section 3)
// ============================================================================

export interface RemoteAiConsentPayload {
  destinationProvider: string;
  providerMode: ProviderMode;
  endpointUrl?: string;
  dataCategories: (
    | 'trace_metadata'
    | 'evidence_summaries'
    | 'timeline_events'
    | 'user_claims'
    | 'conflict_records'
    | 'case_notes'
  )[];
  transmittedRecordCount: number;
  transmittedRecordIds: string[];
  purpose: string;
  estimatedPayloadBytes: number;
  disclaimer: string;
}

// ============================================================================
// 6. Saved Result Persistence (Section 12)
// ============================================================================

export interface SavedInvestigationResult {
  id: string;
  caseId?: string | null;
  traceObjectId?: string | null;
  mode: InvestigationMode;
  providerMode: ProviderMode;
  modelIdentifier?: string;
  userPrompt: string;
  generatedAt: string;
  selectedRecordIds: string[];
  contextCoverage: ContextCoverageInfo;
  result: InvestigatorResultSchema;
  isAiGenerated: boolean;
  isDemo?: boolean;
}
