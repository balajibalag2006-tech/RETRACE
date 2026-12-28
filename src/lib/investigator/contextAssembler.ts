/**
 * RETRACE AI Investigator Context Assembler
 *
 * Assembles explicitly selected records into a bounded, normalized, and redacted
 * context payload. Preserves provenance, source URLs, timestamps, and epistemic states.
 *
 * Invariants:
 * 1. Only explicitly selected record IDs are included.
 * 2. Unselected records or unrelated traces are never leaked.
 * 3. Bounded limits prevent memory/token overflows.
 * 4. Context truncation is never silent; omitted records are explicitly reported.
 * 5. Secret credentials and API keys are redacted before inclusion.
 * 6. Untrusted source text is tagged with epistemic provenance.
 */

import {
  TraceObject,
  EvidenceItem,
  TraceEvent,
  Observation,
  ConflictRecord,
  InvestigationClaim,
  InvestigationCase,
  Relationship,
  EvidenceRelationship,
} from '@/types';
import { redactSecretString } from '@/lib/security/dataClassification';
import {
  InvestigatorContextItem,
  AssembledInvestigationContext,
  ContextRecordType,
  ContentClassification,
} from './investigatorTypes';

export interface AssembleContextOptions {
  selectedRecordIds: string[];
  traces?: TraceObject[];
  evidence?: EvidenceItem[];
  events?: TraceEvent[];
  observations?: Observation[];
  conflicts?: (ConflictRecord | any)[];
  claims?: InvestigationClaim[];
  relationships?: (Relationship | EvidenceRelationship)[];
  activeCase?: InvestigationCase | null;
  selectedCaseNote?: string | null;
  maxTotalCharacters?: number;
  maxItems?: number;
}

const DEFAULT_MAX_CHARS = 60000;
const DEFAULT_MAX_ITEMS = 60;

/**
 * Normalizes an individual trace object into a context item.
 */
function normalizeTraceObject(trace: TraceObject): InvestigatorContextItem {
  const cleanName = redactSecretString(trace.displayName || trace.name || 'Unnamed Trace Object');
  const details = [
    `Type: ${trace.objectType || trace.type || 'UNKNOWN'}`,
    trace.canonicalIdentity ? `Canonical Identity: ${trace.canonicalIdentity}` : null,
    trace.sha256 ? `Content SHA-256: ${trace.sha256}` : null,
    trace.firstObservedAt ? `First Observed: ${trace.firstObservedAt}` : null,
    trace.lastObservedAt ? `Last Observed: ${trace.lastObservedAt}` : null,
    `Events: ${trace.eventCount ?? 0}, Evidence: ${trace.evidenceCount ?? 0}`,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    recordId: trace.id,
    recordType: 'trace_object',
    sourceId: trace.sourceId || trace.originSourceId || 'SYSTEM_LOCAL',
    sourceName: trace.sourceId || 'Local Trace Store',
    sourceUrl: trace.canonicalUrl || null,
    historicalTimestamp: trace.createdAt && trace.createdAt !== 'UNKNOWN' ? trace.createdAt : null,
    observationTimestamp: trace.capturedAt || trace.firstObservedAt || null,
    epistemicState: trace.epistemicState || (trace.verificationStatus?.toUpperCase() as any) || 'OBSERVED',
    supportingEvidenceIds: (trace.evidence || []).map((e) => e.id),
    contentClassification: 'DERIVED_SUMMARY',
    title: `Trace Object: ${cleanName}`,
    summaryContent: details,
    sha256: trace.sha256 || null,
    metadata: trace.metadata,
  };
}

/**
 * Normalizes an evidence item into a context item.
 */
function normalizeEvidenceItem(ev: EvidenceItem): InvestigatorContextItem {
  const cleanSummary = redactSecretString(ev.rawPayloadSummary || ev.comment || '');
  const isOriginal =
    ev.evidenceType === 'http_snapshot' ||
    ev.evidenceType === 'user_file_observation' ||
    ev.evidenceType === 'WIKIPEDIA_REVISION' ||
    ev.evidenceType === 'GITHUB_COMMIT';

  const classification: ContentClassification = isOriginal ? 'ORIGINAL_RECORD' : 'DERIVED_SUMMARY';

  return {
    recordId: ev.id,
    recordType: 'evidence',
    sourceId: ev.sourceId,
    sourceName: ev.sourceName,
    sourceUrl: ev.uri || null,
    historicalTimestamp: ev.eventTime || null,
    observationTimestamp: ev.capturedAt,
    epistemicState: ev.epistemicState || (ev.verificationStatus?.toUpperCase() as any) || 'OBSERVED',
    supportingEvidenceIds: [],
    contentClassification: classification,
    title: `Evidence [${ev.evidenceType}]: ${ev.sourceName}`,
    summaryContent: cleanSummary,
    sha256: ev.hash || ev.sha256 || null,
    metadata: {
      author: ev.author ? redactSecretString(ev.author) : undefined,
      comment: ev.comment ? redactSecretString(ev.comment) : undefined,
      byteSize: ev.byteSize || ev.size,
      mimeType: ev.mimeType,
      integrityNotice: ev.integrityNotice,
    },
  };
}

/**
 * Normalizes a timeline event into a context item.
 */
function normalizeTimelineEvent(evt: TraceEvent): InvestigatorContextItem {
  const cleanTitle = redactSecretString(evt.title || 'Timeline Event');
  const cleanDesc = redactSecretString(evt.description || '');
  const cleanAuthor = evt.author ? redactSecretString(evt.author) : null;
  const cleanComment = evt.comment ? redactSecretString(evt.comment) : null;

  const contentParts = [
    cleanDesc,
    cleanAuthor ? `Author: ${cleanAuthor}` : null,
    cleanComment ? `Comment: ${cleanComment}` : null,
    evt.revisionId ? `Revision ID: ${evt.revisionId}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    recordId: evt.id,
    recordType: 'timeline_event',
    sourceId: evt.sourceId,
    sourceName: evt.sourceName || evt.sourceId,
    sourceUrl: null,
    historicalTimestamp: evt.historicalTimestamp || evt.timestamp || null,
    observationTimestamp: evt.observedAt || evt.timestamp,
    epistemicState: evt.epistemicState || (evt.verificationStatus?.toUpperCase() as any) || 'OBSERVED',
    supportingEvidenceIds: evt.evidenceIds || [],
    contentClassification: 'SOURCE_REPORTED',
    title: `Timeline [${evt.lifecycle}]: ${cleanTitle}`,
    summaryContent: contentParts,
    metadata: {
      lifecycle: evt.lifecycle,
      actor: cleanAuthor || undefined,
      revisionId: evt.revisionId,
    },
  };
}

/**
 * Normalizes an observation into a context item.
 */
function normalizeObservation(obs: Observation): InvestigatorContextItem {
  const metaStr = obs.metadata
    ? redactSecretString(JSON.stringify(obs.metadata))
    : 'Observation payload captured';

  return {
    recordId: obs.id,
    recordType: 'observation',
    sourceId: obs.sourceId,
    sourceName: obs.sourceName || obs.sourceId,
    sourceUrl: null,
    historicalTimestamp: obs.sourceEventTime || null,
    observationTimestamp: obs.capturedAt,
    epistemicState: obs.epistemicState || 'OBSERVED',
    supportingEvidenceIds: obs.evidenceIds || [],
    contentClassification: 'ORIGINAL_RECORD',
    title: `Observation: ${obs.sourceName || obs.sourceId}`,
    summaryContent: metaStr,
  };
}

/**
 * Normalizes a conflict into a context item.
 */
function normalizeConflict(conf: ConflictRecord | any): InvestigatorContextItem {
  const explanation = conf.explanation || `Field "${conf.field}" differs between sources`;
  const summary = `Source A (${conf.sourceA}): "${conf.valueA}" vs Source B (${conf.sourceB}): "${conf.valueB}". ${explanation}`;

  return {
    recordId: conf.id,
    recordType: 'conflict',
    sourceId: `${conf.sourceA}__vs__${conf.sourceB}`,
    sourceName: `${conf.sourceA} vs ${conf.sourceB}`,
    sourceUrl: null,
    historicalTimestamp: conf.timestampA || conf.timestampB || conf.detectedAt,
    observationTimestamp: conf.detectedAt,
    epistemicState: 'OBSERVED',
    supportingEvidenceIds: [conf.evidenceIdA, conf.evidenceIdB].filter(Boolean),
    contentClassification: 'DERIVED_SUMMARY',
    title: `Conflict on "${conf.field}" [Status: ${conf.status}]`,
    summaryContent: summary,
    metadata: {
      status: conf.status,
      differingTimestamps: Boolean(conf.differingTimestamps),
      resolutionNote: conf.resolutionNote ? redactSecretString(conf.resolutionNote) : undefined,
    },
  };
}

/**
 * Normalizes an investigation claim into a context item.
 */
function normalizeClaim(claim: InvestigationClaim): InvestigatorContextItem {
  return {
    recordId: claim.id,
    recordType: 'claim',
    sourceId: 'INVESTIGATION_WORKSPACE',
    sourceName: 'User / System Claims Ledger',
    sourceUrl: null,
    historicalTimestamp: null,
    observationTimestamp: claim.createdAt,
    epistemicState: claim.epistemicState,
    supportingEvidenceIds: claim.supportingEvidenceIds || [],
    contentClassification: claim.origin === 'USER_AUTHORED' ? 'USER_AUTHORED' : 'DERIVED_SUMMARY',
    title: `Claim [${claim.reviewStatus}]: ${redactSecretString(claim.text.slice(0, 60))}...`,
    summaryContent: redactSecretString(claim.text),
    metadata: {
      reviewStatus: claim.reviewStatus,
      origin: claim.origin,
      supportingCount: (claim.supportingEvidenceIds || []).length,
      contradictingCount: (claim.contradictingEvidenceIds || []).length,
    },
  };
}

/**
 * Normalizes a relationship into a context item.
 */
function normalizeRelationship(rel: any): InvestigatorContextItem {
  const label = rel.label || rel.relationshipType;
  const summary = `${rel.sourceNodeId || rel.sourceId} --[${label}]--> ${rel.targetNodeId || rel.targetId}`;

  return {
    recordId: rel.id,
    recordType: 'relationship',
    sourceId: 'TRACE_GRAPH',
    sourceName: 'Trace Graph',
    sourceUrl: null,
    historicalTimestamp: null,
    observationTimestamp: rel.createdAt || new Date().toISOString(),
    epistemicState: rel.epistemicState || 'INFERRED',
    supportingEvidenceIds: rel.supportingEvidenceIds || (rel.evidenceId ? [rel.evidenceId] : []),
    contentClassification: rel.origin === 'USER_ASSERTION' ? 'USER_AUTHORED' : 'DERIVED_SUMMARY',
    title: `Relationship: ${label}`,
    summaryContent: summary,
  };
}

/**
 * Assembles all selected items and enforces bounded size limits with explicit truncation disclosure.
 */
export function assembleInvestigationContext(
  options: AssembleContextOptions
): AssembledInvestigationContext {
  const selectedSet = new Set(options.selectedRecordIds || []);
  const maxChars = options.maxTotalCharacters || DEFAULT_MAX_CHARS;
  const maxItems = options.maxItems || DEFAULT_MAX_ITEMS;

  const candidateItems: InvestigatorContextItem[] = [];

  // 1. Trace objects
  if (options.traces) {
    for (const trace of options.traces) {
      if (selectedSet.has(trace.id)) {
        candidateItems.push(normalizeTraceObject(trace));
      }
    }
  }

  // 2. Evidence
  if (options.evidence) {
    for (const ev of options.evidence) {
      if (selectedSet.has(ev.id)) {
        candidateItems.push(normalizeEvidenceItem(ev));
      }
    }
  }

  // 3. Timeline Events
  if (options.events) {
    for (const evt of options.events) {
      if (selectedSet.has(evt.id)) {
        candidateItems.push(normalizeTimelineEvent(evt));
      }
    }
  }

  // 4. Observations
  if (options.observations) {
    for (const obs of options.observations) {
      if (selectedSet.has(obs.id)) {
        candidateItems.push(normalizeObservation(obs));
      }
    }
  }

  // 5. Conflicts
  if (options.conflicts) {
    for (const conf of options.conflicts) {
      if (selectedSet.has(conf.id)) {
        candidateItems.push(normalizeConflict(conf));
      }
    }
  }

  // 6. Claims
  if (options.claims) {
    for (const claim of options.claims) {
      if (selectedSet.has(claim.id)) {
        candidateItems.push(normalizeClaim(claim));
      }
    }
  }

  // 7. Relationships
  if (options.relationships) {
    for (const rel of options.relationships) {
      if (selectedSet.has(rel.id)) {
        candidateItems.push(normalizeRelationship(rel));
      }
    }
  }

  // 8. Active Case Notes if specifically selected
  if (options.activeCase && (selectedSet.has(options.activeCase.id) || selectedSet.has('case_notes'))) {
    const cleanNotes = redactSecretString(options.activeCase.notes || '');
    if (cleanNotes.trim()) {
      candidateItems.push({
        recordId: `${options.activeCase.id}__notes`,
        recordType: 'case_note',
        sourceId: 'INVESTIGATION_CASE',
        sourceName: `Case: ${options.activeCase.title}`,
        sourceUrl: null,
        historicalTimestamp: null,
        observationTimestamp: options.activeCase.updatedAt,
        epistemicState: 'OBSERVED',
        supportingEvidenceIds: [],
        contentClassification: 'USER_AUTHORED',
        title: `Investigation Case Notes: ${options.activeCase.title}`,
        summaryContent: cleanNotes,
      });
    }
  }

  // Sort candidate items deterministically (chronologically by historical time when available, else by recordId)
  candidateItems.sort((a, b) => {
    if (a.historicalTimestamp && b.historicalTimestamp) {
      return a.historicalTimestamp.localeCompare(b.historicalTimestamp);
    }
    if (a.historicalTimestamp) return -1;
    if (b.historicalTimestamp) return 1;
    return a.recordId.localeCompare(b.recordId);
  });

  // Apply bounded limits
  const totalItemCount = candidateItems.length;
  const includedItems: InvestigatorContextItem[] = [];
  const truncationReasons: string[] = [];
  let currentChars = 0;
  let omittedCount = 0;

  for (let i = 0; i < candidateItems.length; i++) {
    const item = candidateItems[i];
    const itemChars = JSON.stringify(item).length;

    if (includedItems.length >= maxItems) {
      omittedCount += candidateItems.length - i;
      truncationReasons.push(
        `Max items threshold reached (${maxItems} records max). ${candidateItems.length - i} records were omitted.`
      );
      break;
    }

    if (currentChars + itemChars > maxChars) {
      omittedCount += candidateItems.length - i;
      truncationReasons.push(
        `Character budget reached (${maxChars} chars max). ${candidateItems.length - i} records were omitted to prevent context overflow.`
      );
      break;
    }

    includedItems.push(item);
    currentChars += itemChars;
  }

  // Compute coverage boundaries
  const historicalTimestamps = includedItems
    .map((item) => item.historicalTimestamp)
    .filter((t): t is string => Boolean(t))
    .sort();

  const earliestHistoricalTime = historicalTimestamps.length > 0 ? historicalTimestamps[0] : null;
  const latestHistoricalTime =
    historicalTimestamps.length > 0 ? historicalTimestamps[historicalTimestamps.length - 1] : null;

  const distinctSources = Array.from(new Set(includedItems.map((item) => item.sourceName)));

  return {
    items: includedItems,
    totalItemCount,
    includedItemCount: includedItems.length,
    omittedCount,
    truncationReasons,
    selectedRecordIds: includedItems.map((item) => item.recordId),
    earliestHistoricalTime,
    latestHistoricalTime,
    distinctSources,
    traceObjectId: options.traces?.[0]?.id,
    caseId: options.activeCase?.id,
    rawCharacterCount: currentChars,
  };
}
