/**
 * RETRACE Deterministic Reasoning Engine
 * Step 8 Offline Intelligence & Evidence Evaluation
 *
 * Provides transparent, rule-based, source-grounded forensic reasoning without
 * requiring any external model or API keys.
 *
 * Capabilities:
 * - Deterministic evidence summarization (EXPLAIN)
 * - Chronological event chain reconstruction (RECONSTRUCT)
 * - Field-level observation diffing (COMPARE)
 * - Relational grounding and graph explanation (CONNECTIONS)
 * - Source dispute and conflict analysis (CONTRADICTIONS)
 * - Missing interval and provenance gap detection (EVIDENCE_GAPS)
 * - Corroboration verification for claims (CLAIM_REVIEW)
 */

import {
  AssembledInvestigationContext,
  InvestigationMode,
  InvestigatorResultSchema,
  InvestigatorFinding,
  InvestigatorInference,
  InvestigatorContextItem,
} from './investigatorTypes';
import { validateAndGroundInvestigatorResponse } from './responseValidator';

/**
 * Executes deterministic evidence-grounded reasoning across all 7 modes.
 */
export function executeDeterministicInvestigation(
  mode: InvestigationMode,
  userPrompt: string,
  context: AssembledInvestigationContext
): InvestigatorResultSchema {
  // If zero evidence items were selected
  if (context.items.length === 0) {
    return {
      summary: 'Insufficient evidence. No records were selected for this investigation.',
      mode,
      findings: [],
      supportingEvidenceReferences: [],
      contradictingEvidenceReferences: [],
      inferences: [],
      unknownsAndLimitations: [
        'No evidence records or timeline events are present in the active context.',
      ],
      suggestedNextEvidence: [
        'Select at least one trace object, evidence item, or timeline event from the workspace.',
      ],
      sourceReferences: [],
      contextCoverage: {
        totalSelectedRecords: 0,
        analyzedRecords: 0,
        omittedRecords: 0,
        distinctSourcesCount: 0,
        distinctSources: [],
      },
      epistemicNotice:
        'A SHA-256 digest confirms byte-level integrity against the captured record only. It does not establish origin authenticity or historical truth.',
      insufficientEvidence: true,
      insufficientEvidenceReason: 'Zero records selected in context.',
    };
  }

  let resultPayload: any;

  switch (mode) {
    case 'EXPLAIN':
      resultPayload = executeDeterministicExplain(userPrompt, context);
      break;
    case 'RECONSTRUCT':
      resultPayload = executeDeterministicReconstruct(userPrompt, context);
      break;
    case 'COMPARE':
      resultPayload = executeDeterministicCompare(userPrompt, context);
      break;
    case 'CONNECTIONS':
      resultPayload = executeDeterministicConnections(userPrompt, context);
      break;
    case 'CONTRADICTIONS':
      resultPayload = executeDeterministicContradictions(userPrompt, context);
      break;
    case 'EVIDENCE_GAPS':
      resultPayload = executeDeterministicEvidenceGaps(userPrompt, context);
      break;
    case 'CLAIM_REVIEW':
      resultPayload = executeDeterministicClaimReview(userPrompt, context);
      break;
    default:
      resultPayload = executeDeterministicExplain(userPrompt, context);
      break;
  }

  // Pass through response validator to enforce schema and citation grounding
  const validation = validateAndGroundInvestigatorResponse(resultPayload, mode, context);
  return validation.sanitizedResult;
}

/**
 * Mode A: EXPLAIN
 * Summarizes the digital artifact, its observed provenance, and supporting evidence.
 */
function executeDeterministicExplain(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const traces = context.items.filter((i) => i.recordType === 'trace_object');
  const evidence = context.items.filter((i) => i.recordType === 'evidence');
  const events = context.items.filter((i) => i.recordType === 'timeline_event');

  const primarySubject = traces[0] || evidence[0] || events[0];
  const distinctSources = context.distinctSources;

  const findings: InvestigatorFinding[] = [];
  const inferences: InvestigatorInference[] = [];
  const supportingIds: string[] = [];

  // Finding 1: Subject identity
  if (primarySubject) {
    supportingIds.push(primarySubject.recordId);
    findings.push({
      id: 'explain-subject',
      findingText: `Subject artifact: ${primarySubject.title}. Origin source: ${primarySubject.sourceName}.`,
      classification: primarySubject.contentClassification === 'ORIGINAL_RECORD' ? 'OBSERVED' : 'SOURCE_REPORTED',
      supportingRecordIds: [primarySubject.recordId],
      contradictingRecordIds: [],
      explanationOfReasoning: `Identified primary trace record with epistemic state ${primarySubject.epistemicState}.`,
      limitations: primarySubject.sha256
        ? ['SHA-256 confirms byte integrity against captured file, not real-world origin authenticity.']
        : ['No cryptographic hash recorded for this artifact.'],
    });
  }

  // Finding 2: Multi-source capture
  if (evidence.length > 0) {
    const evIds = evidence.map((e) => e.recordId);
    supportingIds.push(...evIds);
    findings.push({
      id: 'explain-evidence-inventory',
      findingText: `Observed ${evidence.length} evidence record(s) across ${distinctSources.length} source(s): ${distinctSources.join(', ')}.`,
      classification: 'OBSERVED',
      supportingRecordIds: evIds,
      contradictingRecordIds: [],
      explanationOfReasoning: 'Direct inventory count of user-selected evidentiary records in local vault.',
      limitations: [
        'Multiple records from the same source (e.g. repeated revisions) do not constitute independent corroboration.',
      ],
    });
  }

  // Inference: Activity span
  if (context.earliestHistoricalTime && context.latestHistoricalTime) {
    inferences.push({
      id: 'explain-timespan-inf',
      inferenceText: `Recorded timeline spans from ${context.earliestHistoricalTime} to ${context.latestHistoricalTime}.`,
      confidenceLevel: 'HIGH',
      groundingRecordIds: supportingIds.slice(0, 5),
      alternativeExplanations: [
        'Earlier historical events may exist prior to the earliest captured snapshot that were unobserved.',
      ],
    });
  }

  const unknowns: string[] = [
    'Totality disclaimer: Available evidence records cannot guarantee complete historical totality.',
  ];
  if (!context.earliestHistoricalTime) {
    unknowns.push('No reliable historical timestamp recorded on selected records.');
  }

  const nextEvidence: string[] = [
    'Capture an independent external source snapshot to corroborating the reported facts.',
  ];

  return {
    summary: `Analysis of ${context.items.length} record(s) observing ${primarySubject?.title || 'subject'} across ${distinctSources.length} source(s).`,
    findings,
    supportingEvidenceReferences: Array.from(new Set(supportingIds)),
    contradictingEvidenceReferences: [],
    inferences,
    unknownsAndLimitations: unknowns,
    suggestedNextEvidence: nextEvidence,
    insufficientEvidence: false,
  };
}

/**
 * Mode B: RECONSTRUCT
 * Produces an evidence-backed chronological narrative from actual timeline events.
 */
function executeDeterministicReconstruct(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const events = context.items
    .filter((i) => i.recordType === 'timeline_event' || i.historicalTimestamp)
    .sort((a, b) => {
      const timeA = a.historicalTimestamp || a.observationTimestamp || '';
      const timeB = b.historicalTimestamp || b.observationTimestamp || '';
      return timeA.localeCompare(timeB);
    });

  if (events.length === 0) {
    return {
      summary: 'Insufficient timeline evidence. No timeline events or dated records are available in context.',
      findings: [],
      supportingEvidenceReferences: [],
      contradictingEvidenceReferences: [],
      inferences: [],
      unknownsAndLimitations: ['No chronological events available in the selected context.'],
      suggestedNextEvidence: ['Ingest revision history or connector timeline events.'],
      insufficientEvidence: true,
      insufficientEvidenceReason: 'Zero dated events in context.',
    };
  }

  const findings: InvestigatorFinding[] = [];
  const inferences: InvestigatorInference[] = [];
  const supportingIds: string[] = [];

  // Group events into chain findings
  events.forEach((evt, idx) => {
    supportingIds.push(evt.recordId);
    const dateStr = evt.historicalTimestamp || evt.observationTimestamp || 'Undated';
    findings.push({
      id: `reconstruct-step-${idx + 1}`,
      findingText: `[${dateStr}] Event #${idx + 1}: ${evt.title}. ${evt.summaryContent}`,
      classification: evt.contentClassification === 'ORIGINAL_RECORD' ? 'OBSERVED' : 'SOURCE_REPORTED',
      supportingRecordIds: [evt.recordId, ...evt.supportingEvidenceIds],
      contradictingRecordIds: [],
      explanationOfReasoning: `Ordered chronologically from recorded timestamp: ${dateStr}.`,
      limitations: [
        'Event description reflects source-reported metadata; not independently verified.',
      ],
    });
  });

  // Detect temporal gaps
  const gapDescriptions: string[] = [];
  for (let i = 0; i < events.length - 1; i++) {
    const t1 = events[i].historicalTimestamp ? new Date(events[i].historicalTimestamp!).getTime() : null;
    const t2 = events[i + 1].historicalTimestamp ? new Date(events[i + 1].historicalTimestamp!).getTime() : null;
    if (t1 && t2 && !isNaN(t1) && !isNaN(t2)) {
      const diffDays = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
      if (diffDays > 30) {
        gapDescriptions.push(
          `Unobserved interval of ~${diffDays} days between event on ${events[i].historicalTimestamp} and ${events[i + 1].historicalTimestamp}.`
        );
      }
    }
  }

  if (gapDescriptions.length > 0) {
    inferences.push({
      id: 'reconstruct-gaps-inf',
      inferenceText: `Detected ${gapDescriptions.length} significant temporal gap(s) where intermediate events were unobserved.`,
      confidenceLevel: 'HIGH',
      groundingRecordIds: events.slice(0, 3).map((e) => e.recordId),
      alternativeExplanations: ['Intervening modifications may have occurred that were not captured by RETRACE.'],
    });
  }

  return {
    summary: `Reconstructed chronological sequence of ${events.length} event(s) from ${events[0].historicalTimestamp || 'initial record'} to ${events[events.length - 1].historicalTimestamp || 'latest record'}.`,
    findings,
    supportingEvidenceReferences: Array.from(new Set(supportingIds)),
    contradictingEvidenceReferences: [],
    inferences,
    unknownsAndLimitations: [
      'The earliest retrieved event is not guaranteed to be the absolute first event that ever occurred.',
      ...gapDescriptions,
    ],
    suggestedNextEvidence: [
      'Retrieve intermediate revisions or archive snapshots for periods with large unobserved intervals.',
    ],
    insufficientEvidence: false,
  };
}

/**
 * Mode C: COMPARE
 * Compares two selected observations, revisions or metadata states.
 */
function executeDeterministicCompare(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const compareItems = context.items.filter(
    (i) => i.recordType === 'observation' || i.recordType === 'evidence' || i.recordType === 'timeline_event'
  );

  if (compareItems.length < 2) {
    return {
      summary: 'Insufficient records for comparison. At least two observations or evidence items are required.',
      findings: [],
      supportingEvidenceReferences: compareItems.map((c) => c.recordId),
      contradictingEvidenceReferences: [],
      inferences: [],
      unknownsAndLimitations: ['Fewer than 2 comparable items provided in active context.'],
      suggestedNextEvidence: ['Select a second observation, revision, or evidence item to compare.'],
      insufficientEvidence: true,
      insufficientEvidenceReason: 'Comparison requires at least 2 records.',
    };
  }

  const [itemA, itemB] = compareItems;
  const findings: InvestigatorFinding[] = [];
  const inferences: InvestigatorInference[] = [];

  // Content comparison
  const sameHash = itemA.sha256 && itemB.sha256 && itemA.sha256 === itemB.sha256;
  const diffTime = itemA.historicalTimestamp !== itemB.historicalTimestamp;
  const diffSource = itemA.sourceId !== itemB.sourceId;

  findings.push({
    id: 'compare-sources',
    findingText: `Source comparison: "${itemA.sourceName}" (${itemA.recordId}) vs "${itemB.sourceName}" (${itemB.recordId}).`,
    classification: 'OBSERVED',
    supportingRecordIds: [itemA.recordId, itemB.recordId],
    contradictingRecordIds: [],
    explanationOfReasoning: diffSource
      ? 'Records originate from two distinct sources.'
      : 'Both records originate from the same source; changes represent revisions over time.',
    limitations: [],
  });

  findings.push({
    id: 'compare-hashes',
    findingText: sameHash
      ? `Cryptographic match: Both records share SHA-256 digest ${itemA.sha256}. Byte content is identical.`
      : `Cryptographic divergence: Digests differ (A: ${itemA.sha256 || 'N/A'}, B: ${itemB.sha256 || 'N/A'}). Content or metadata changed.`,
    classification: 'OBSERVED',
    supportingRecordIds: [itemA.recordId, itemB.recordId],
    contradictingRecordIds: sameHash ? [] : [itemB.recordId],
    explanationOfReasoning: 'Direct cryptographic digest comparison via Web Crypto SHA-256.',
    limitations: [
      'Byte-level equivalence proves identical captured payload; does not verify external real-world context.',
    ],
  });

  if (diffTime) {
    inferences.push({
      id: 'compare-temporal-shift',
      inferenceText: `Temporal delta: Record A timestamp is ${itemA.historicalTimestamp || 'unknown'}, while Record B is ${itemB.historicalTimestamp || 'unknown'}.`,
      confidenceLevel: 'HIGH',
      groundingRecordIds: [itemA.recordId, itemB.recordId],
    });
  }

  return {
    summary: `Compared "${itemA.title}" with "${itemB.title}". ${sameHash ? 'Payloads match identically.' : 'Payloads diverge.'}`,
    findings,
    supportingEvidenceReferences: [itemA.recordId, itemB.recordId],
    contradictingEvidenceReferences: sameHash ? [] : [itemB.recordId],
    inferences,
    unknownsAndLimitations: [
      'If raw file content snapshots were not captured, semantic text diffing cannot be performed beyond metadata summaries.',
    ],
    suggestedNextEvidence: [
      'Obtain full raw byte snapshots if detailed line-by-line diffing is required.',
    ],
    insufficientEvidence: false,
  };
}

/**
 * Mode D: CONNECTIONS
 * Explains existing graph relationships and their supporting records.
 */
function executeDeterministicConnections(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const rels = context.items.filter((i) => i.recordType === 'relationship');

  if (rels.length === 0) {
    return {
      summary: 'No graph relationships selected in context.',
      findings: [],
      supportingEvidenceReferences: [],
      contradictingEvidenceReferences: [],
      inferences: [],
      unknownsAndLimitations: ['No relationship edges selected in current context.'],
      suggestedNextEvidence: ['Select graph edges or assert relationships in the Graph workspace.'],
      insufficientEvidence: true,
      insufficientEvidenceReason: 'Zero relationship records in context.',
    };
  }

  const findings: InvestigatorFinding[] = [];
  const inferences: InvestigatorInference[] = [];
  const supportingIds: string[] = [];

  rels.forEach((rel, idx) => {
    supportingIds.push(rel.recordId);
    const hasEvidence = rel.supportingEvidenceIds.length > 0;
    findings.push({
      id: `rel-${idx + 1}`,
      findingText: `Relationship: ${rel.title}. ${rel.summaryContent}`,
      classification: rel.contentClassification === 'USER_AUTHORED' ? 'INFERRED' : 'SOURCE_REPORTED',
      supportingRecordIds: [rel.recordId, ...rel.supportingEvidenceIds],
      contradictingRecordIds: [],
      explanationOfReasoning: hasEvidence
        ? `Linked to ${rel.supportingEvidenceIds.length} supporting evidence record(s).`
        : 'User-asserted relationship without explicit linked evidence records.',
      limitations: hasEvidence
        ? ['Inferred relationships require independent confirmation.']
        : ['Relationship is an ungrounded user assertion.'],
    });
  });

  return {
    summary: `Analyzed ${rels.length} relationship edge(s) in the evidentiary graph.`,
    findings,
    supportingEvidenceReferences: Array.from(new Set(supportingIds)),
    contradictingEvidenceReferences: [],
    inferences,
    unknownsAndLimitations: [
      'Graph edges derived heuristically must remain labeled as INFERRED until backed by external verification.',
    ],
    suggestedNextEvidence: [
      'Add supporting evidence IDs to ungrounded user assertions.',
    ],
    insufficientEvidence: false,
  };
}

/**
 * Mode E: CONTRADICTIONS
 * Explains conflicting records, differences in timestamps or scope, and unresolved disputes.
 */
function executeDeterministicContradictions(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const conflicts = context.items.filter((i) => i.recordType === 'conflict');

  if (conflicts.length === 0) {
    return {
      summary: 'No active source conflicts detected in the selected records.',
      findings: [
        {
          id: 'no-conflicts',
          findingText: 'All selected records present compatible metadata without detected source contradictions.',
          classification: 'OBSERVED',
          supportingRecordIds: context.items.slice(0, 5).map((i) => i.recordId),
          contradictingRecordIds: [],
          explanationOfReasoning: 'Conflict detector found zero incompatible fields across selected sources.',
          limitations: [
            'Absence of detected contradiction does not prove absolute consensus across all global sources.',
          ],
        },
      ],
      supportingEvidenceReferences: context.items.slice(0, 5).map((i) => i.recordId),
      contradictingEvidenceReferences: [],
      inferences: [],
      unknownsAndLimitations: ['Unexamined sources may report conflicting factual claims.'],
      suggestedNextEvidence: ['Connect additional distinct sources to test for corroboration.'],
      insufficientEvidence: false,
    };
  }

  const findings: InvestigatorFinding[] = [];
  const supportingIds: string[] = [];
  const contradictingIds: string[] = [];

  conflicts.forEach((conf, idx) => {
    supportingIds.push(conf.recordId);
    contradictingIds.push(...conf.supportingEvidenceIds);

    findings.push({
      id: `conflict-${idx + 1}`,
      findingText: `Contradiction on "${conf.title}": ${conf.summaryContent}`,
      classification: 'OBSERVED',
      supportingRecordIds: [conf.recordId, ...conf.supportingEvidenceIds],
      contradictingRecordIds: conf.supportingEvidenceIds,
      explanationOfReasoning: `Detected conflicting assertions between source entities. Status: ${conf.metadata?.status || 'OPEN'}.`,
      limitations: [
        'The system preserves both conflicting records and will not automatically declare a winner without user review.',
      ],
    });
  });

  return {
    summary: `Identified ${conflicts.length} conflict(s) between overlapping sources requiring investigation.`,
    findings,
    supportingEvidenceReferences: Array.from(new Set(supportingIds)),
    contradictingEvidenceReferences: Array.from(new Set(contradictingIds)),
    inferences: [],
    unknownsAndLimitations: [
      'Factual truth cannot be decided purely by vote count or earliest publication date.',
    ],
    suggestedNextEvidence: [
      'Consult primary authoritative documentation or cryptographic signatures to resolve contradictions.',
    ],
    insufficientEvidence: false,
  };
}

/**
 * Mode F: EVIDENCE GAPS
 * Identifies unanswered questions and missing records that limit the investigation.
 */
function executeDeterministicEvidenceGaps(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const findings: InvestigatorFinding[] = [];
  const unknowns: string[] = [];
  const nextEvidence: string[] = [];

  const evidence = context.items.filter((i) => i.recordType === 'evidence');
  const events = context.items.filter((i) => i.recordType === 'timeline_event');
  const claims = context.items.filter((i) => i.recordType === 'claim');

  // Check 1: Single source limitation
  if (context.distinctSources.length <= 1) {
    findings.push({
      id: 'gap-single-source',
      findingText: `All records originate from a single source: "${context.distinctSources[0] || 'Unknown'}". Independent corroboration is absent.`,
      classification: 'OBSERVED',
      supportingRecordIds: context.items.slice(0, 3).map((i) => i.recordId),
      contradictingRecordIds: [],
      explanationOfReasoning: 'Intra-source repetition does not constitute independent corroboration.',
      limitations: ['Single point of source failure.'],
    });
    nextEvidence.push('Connect an independent second source (e.g. GitHub commit or public URL snapshot).');
  }

  // Check 2: Content storage state
  const metadataOnly = evidence.filter((e) => !e.sha256);
  if (metadataOnly.length > 0) {
    unknowns.push(`${metadataOnly.length} evidence record(s) lack cryptographic SHA-256 integrity digests.`);
    nextEvidence.push('Capture raw file or HTTP snapshot with verifiable SHA-256 hash.');
  }

  // Check 3: Unsupported claims
  const unsupportedClaims = claims.filter((c) => c.supportingEvidenceIds.length === 0);
  if (unsupportedClaims.length > 0) {
    findings.push({
      id: 'gap-unsupported-claims',
      findingText: `${unsupportedClaims.length} claim(s) currently lack supporting evidence links.`,
      classification: 'OBSERVED',
      supportingRecordIds: unsupportedClaims.map((c) => c.recordId),
      contradictingRecordIds: [],
      explanationOfReasoning: 'Claims in ledger without linked evidence items.',
      limitations: ['Claims without evidence cannot be verified.'],
    });
  }

  // Check 4: Context truncation
  if (context.omittedCount > 0) {
    unknowns.push(`${context.omittedCount} record(s) were omitted from context due to size budget limits.`);
  }

  unknowns.push('Totality limitation: RETRACE does not assert that all historical occurrences were observed.');

  return {
    summary: `Evidence Gap Analysis: Identified ${findings.length} gap(s) and ${unknowns.length} boundary limitation(s).`,
    findings,
    supportingEvidenceReferences: context.items.slice(0, 5).map((i) => i.recordId),
    contradictingEvidenceReferences: [],
    inferences: [],
    unknownsAndLimitations: unknowns,
    suggestedNextEvidence: nextEvidence.length > 0 ? nextEvidence : ['Capture independent corroborating evidence.'],
    insufficientEvidence: false,
  };
}

/**
 * Mode G: CLAIM REVIEW
 * Evaluates a user-selected claim against its linked supporting and contradicting evidence.
 */
function executeDeterministicClaimReview(
  prompt: string,
  context: AssembledInvestigationContext
) {
  const claims = context.items.filter((i) => i.recordType === 'claim');

  if (claims.length === 0) {
    return {
      summary: 'No claim record selected in context for review.',
      findings: [],
      supportingEvidenceReferences: [],
      contradictingEvidenceReferences: [],
      inferences: [],
      unknownsAndLimitations: ['A claim item must be selected to perform claim review.'],
      suggestedNextEvidence: ['Select a claim from the Claims Ledger.'],
      insufficientEvidence: true,
      insufficientEvidenceReason: 'Zero claims selected in context.',
    };
  }

  const claimItem = claims[0];
  const supportingIds = claimItem.supportingEvidenceIds;
  const supportingRecords = context.items.filter((i) => supportingIds.includes(i.recordId));

  const findings: InvestigatorFinding[] = [];
  const inferences: InvestigatorInference[] = [];

  let statusText = 'NEEDS_EVIDENCE';
  if (supportingRecords.length >= 2) {
    const distinctSources = new Set(supportingRecords.map((r) => r.sourceId));
    if (distinctSources.size >= 2) {
      statusText = 'SUPPORTED_BY_AVAILABLE_EVIDENCE (Independently Corroborated)';
    } else {
      statusText = 'SUPPORTED_BY_AVAILABLE_EVIDENCE (Single Source Repetition)';
    }
  } else if (supportingRecords.length === 1) {
    statusText = 'SUPPORTED_BY_AVAILABLE_EVIDENCE (Single Witness)';
  }

  findings.push({
    id: 'claim-evaluation',
    findingText: `Claim "${claimItem.title}" evaluated as: ${statusText}.`,
    classification: 'INFERRED',
    supportingRecordIds: [claimItem.recordId, ...supportingRecords.map((r) => r.recordId)],
    contradictingRecordIds: [],
    explanationOfReasoning: `Linked to ${supportingRecords.length} evidence record(s) in active context.`,
    limitations: [
      'Evaluation is bounded by the available evidence in this local vault and does not assert universal truth.',
    ],
  });

  return {
    summary: `Claim Review for "${claimItem.title}": Status is ${statusText}.`,
    findings,
    supportingEvidenceReferences: [claimItem.recordId, ...supportingRecords.map((r) => r.recordId)],
    contradictingEvidenceReferences: [],
    inferences,
    unknownsAndLimitations: [
      'User claims remain hypotheses until supported by independent, verifiable evidence.',
    ],
    suggestedNextEvidence: [
      'Attach independent corroborating records to transition claim certainty.',
    ],
    insufficientEvidence: false,
  };
}
