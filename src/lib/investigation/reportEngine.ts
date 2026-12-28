/**
 * RETRACE Investigation Report Engine
 *
 * Implements Step 7 Section 9:
 * Generates structured, schema-versioned investigation reports
 * categorized into 5-part epistemic taxonomy:
 * 1. Directly observed information
 * 2. Source-reported information
 * 3. User assertions
 * 4. System-derived relationships
 * 5. Unknown or unavailable information
 *
 * Security:
 * - Scrubs secrets, tokens, and private credentials.
 * - Sanitizes untrusted text.
 * - Validates imported reports against strict schema.
 */

import { TraceObject, EvidenceItem } from '@/types';
import {
  InvestigationCase,
  InvestigationClaim,
  ExtendedConflictRecord,
  InvestigationReportExport,
} from './investigationTypes';
import { classifyEvidenceRecord, determineContentStorageState } from './provenanceEngine';
import { calculateInvestigationCoverage } from './coverageIndicators';
import { sanitizeSourceText } from '@/lib/timeline/sanitizer';
import { redactSecretString } from '@/lib/security/dataClassification';

export const REPORT_SCHEMA_VERSION = 'retrace-investigation-report-v1' as const;

export const REPORT_LEGAL_DISCLAIMER =
  'This document represents a local-first trace reconstruction compiled by RETRACE. Conclusions and coverage metrics are strictly limited to the evidence captured in the local vault. Absence of evidence does not indicate evidence of absence. Authenticity or real-world truth of source-reported statements is neither endorsed nor guaranteed.';

/**
 * Scrubs potential secrets, authorization tokens, and API keys from string payloads.
 */
export function scrubSensitiveSecrets(input: string): string {
  if (!input) return '';
  // 1. Specific pattern normalization to preserve taxonomy token masks
  let scrubbed = input
    .replace(/(bearer\s+)[a-zA-Z0-9_\-\.]{10,}/gi, '$1[REDACTED_TOKEN]')
    .replace(/(ghp_[a-zA-Z0-9]{20,})/gi, '[REDACTED_GITHUB_TOKEN]')
    .replace(/(api[_-]?key[:=]\s*)[a-zA-Z0-9_\-]{8,}/gi, '$1[REDACTED_API_KEY]')
    .replace(/(password[:=]\s*)[^\s,]+/gi, '$1[REDACTED_PASSWORD]');
  // 2. Comprehensive credential redaction (AI keys sk-, JWTs, private keys)
  scrubbed = redactSecretString(scrubbed);
  return scrubbed;
}

/**
 * Generates an InvestigationReportExport from an investigation case and its context.
 */
export function generateInvestigationReport(params: {
  investigation: InvestigationCase;
  traces: TraceObject[];
  evidenceItems: EvidenceItem[];
  claims: InvestigationClaim[];
  conflicts: ExtendedConflictRecord[];
}): InvestigationReportExport {
  const { investigation, traces, evidenceItems, claims, conflicts } = params;

  // Filter items linked to this case
  const caseEvidence = evidenceItems.filter((e) =>
    investigation.selectedEvidenceIds.includes(e.id)
  );
  const caseClaims = claims.filter(
    (c) => c.caseId === investigation.id || (c.associatedTraceIds.some((t) => investigation.associatedTraceIds.includes(t)))
  );
  const caseConflicts = conflicts.filter((c) =>
    investigation.associatedTraceIds.includes(c.traceObjectId)
  );

  const coverage = calculateInvestigationCoverage({
    evidenceItems: caseEvidence,
    claims: caseClaims,
    conflicts: caseConflicts,
  });

  // Epistemic Taxonomy Categorization
  const directlyObserved: string[] = [];
  const sourceReported: string[] = [];
  const userAssertions: string[] = [];
  const systemDerived: string[] = [];
  const unknownOrUnavailable: string[] = [];

  // Directly observed evidence items (local hashes and capture events)
  for (const ev of caseEvidence) {
    directlyObserved.push(
      `Evidence [${ev.id}]: Observed via ${ev.sourceName || ev.sourceId} at ${ev.capturedAt} (SHA-256: ${ev.sha256 ? ev.sha256.slice(0, 16) + '...' : 'none'}).`
    );
    if (ev.eventTime) {
      sourceReported.push(
        `Source timestamp for [${ev.id}]: Source states event occurred at ${ev.eventTime}.`
      );
    }
  }

  // User assertions
  if (investigation.notes) {
    userAssertions.push(`Investigator Note: ${sanitizeSourceText(scrubSensitiveSecrets(investigation.notes))}`);
  }
  for (const cl of caseClaims) {
    if (cl.origin === 'USER_AUTHORED') {
      userAssertions.push(`User Claim [${cl.id}]: "${sanitizeSourceText(cl.text)}" (Status: ${cl.reviewStatus})`);
    } else {
      systemDerived.push(`System Derived Claim [${cl.id}]: "${sanitizeSourceText(cl.text)}" (Status: ${cl.reviewStatus})`);
    }
  }

  // Conflicts
  for (const cf of caseConflicts) {
    if (cf.status === 'RESOLVED' && cf.resolutionNote) {
      userAssertions.push(`Conflict Resolution [${cf.id}]: ${sanitizeSourceText(cf.resolutionNote)}`);
    }
  }

  // Unknown or unavailable
  if (coverage.unobservedIntervalCount > 0) {
    unknownOrUnavailable.push(
      `${coverage.unobservedIntervalCount} unobserved historical time interval(s) where no snapshots or revisions exist.`
    );
  }
  for (const ev of caseEvidence) {
    if (determineContentStorageState(ev) === 'METADATA_ONLY') {
      unknownOrUnavailable.push(`Evidence [${ev.id}]: Raw binary snapshot unavailable; metadata only retained.`);
    }
  }
  for (const lim of coverage.knownLimitations) {
    unknownOrUnavailable.push(`Limitation: ${lim}`);
  }

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    generator: 'RETRACE Universal Trace Engine v0.1 (Step 7)',
    case: {
      id: investigation.id,
      title: sanitizeSourceText(scrubSensitiveSecrets(investigation.title)),
      objective: sanitizeSourceText(scrubSensitiveSecrets(investigation.objective)),
      status: investigation.status,
      createdAt: investigation.createdAt,
      updatedAt: investigation.updatedAt,
      notes: sanitizeSourceText(scrubSensitiveSecrets(investigation.notes)),
    },
    scope: {
      authorizedSources: coverage.distinctSourceIds,
      associatedTraces: traces
        .filter((t) => investigation.associatedTraceIds.includes(t.id))
        .map((t) => ({
          id: t.id,
          name: sanitizeSourceText(t.displayName || t.name),
          objectType: t.objectType,
          canonicalIdentity: t.canonicalIdentity,
        })),
      timelineBoundaries: {
        earliestSourceTime: coverage.earliestSourceTimestamp,
        latestSourceTime: coverage.latestSourceTimestamp,
        firstObservedTime: coverage.firstObservationTimestamp,
        lastObservedTime: coverage.lastObservationTimestamp,
      },
    },
    evidenceInventory: caseEvidence.map((e) => ({
      id: e.id,
      type: e.evidenceType,
      sourceId: e.sourceId,
      sourceName: e.sourceName,
      capturedAt: e.capturedAt,
      eventTime: e.eventTime || null,
      sha256: e.sha256,
      classification: classifyEvidenceRecord(e),
      storageState: determineContentStorageState(e),
      provenanceChain: (e.provenanceChain || []).map((p) => sanitizeSourceText(scrubSensitiveSecrets(p))),
      isDemo: e.isDemo,
    })),
    claimsLedger: caseClaims.map((c) => ({
      id: c.id,
      text: sanitizeSourceText(scrubSensitiveSecrets(c.text)),
      origin: c.origin,
      reviewStatus: c.reviewStatus,
      epistemicState: c.epistemicState,
      supportingEvidenceIds: c.supportingEvidenceIds,
      contradictingEvidenceIds: c.contradictingEvidenceIds,
      reviewerExplanation: c.reviewerExplanation
        ? sanitizeSourceText(scrubSensitiveSecrets(c.reviewerExplanation))
        : undefined,
    })),
    conflictsReview: caseConflicts.map((c) => ({
      id: c.id,
      field: c.field,
      sourceA: c.sourceA,
      valueA: sanitizeSourceText(scrubSensitiveSecrets(c.valueA)),
      sourceB: c.sourceB,
      valueB: sanitizeSourceText(scrubSensitiveSecrets(c.valueB)),
      status: c.status,
      resolutionNote: c.resolutionNote
        ? sanitizeSourceText(scrubSensitiveSecrets(c.resolutionNote))
        : undefined,
      differingTimestamps: c.differingTimestamps,
    })),
    epistemicTaxonomy: {
      directlyObserved,
      sourceReported,
      userAssertions,
      systemDerived,
      unknownOrUnavailable,
    },
    coverageAndLimitations: {
      relevantEvidenceCount: coverage.relevantEvidenceCount,
      distinctSourceCount: coverage.distinctSourceCount,
      missingSourceReferences: coverage.missingSourceReferenceCount,
      knownLimitations: coverage.knownLimitations,
      epistemicNotice: coverage.epistemicNotice,
    },
    disclaimer: REPORT_LEGAL_DISCLAIMER,
  };
}

/**
 * Validates an imported JSON report string against strict schema.
 */
export function validateImportedReport(jsonString: string): {
  valid: boolean;
  report?: InvestigationReportExport;
  errors: string[];
} {
  const errors: string[] = [];

  try {
    const parsed = JSON.parse(jsonString) as unknown;
    if (typeof parsed !== 'object' || parsed === null) {
      return { valid: false, errors: ['Invalid JSON payload: root must be an object.'] };
    }

    const report = parsed as Record<string, unknown>;

    if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
      errors.push(
        `Unsupported schema version '${report.schemaVersion}'. Expected '${REPORT_SCHEMA_VERSION}'.`
      );
    }

    if (!report.case || typeof report.case !== 'object') {
      errors.push('Missing or invalid "case" property.');
    } else {
      const c = report.case as Record<string, unknown>;
      if (!c.id || typeof c.id !== 'string') errors.push('Case missing valid "id".');
      if (!c.title || typeof c.title !== 'string') errors.push('Case missing valid "title".');
    }

    if (!Array.isArray(report.evidenceInventory)) {
      errors.push('Missing or invalid "evidenceInventory" array.');
    }

    if (!Array.isArray(report.claimsLedger)) {
      errors.push('Missing or invalid "claimsLedger" array.');
    }

    if (!report.epistemicTaxonomy || typeof report.epistemicTaxonomy !== 'object') {
      errors.push('Missing "epistemicTaxonomy" partition block.');
    }

    if (errors.length > 0) {
      return { valid: false, errors };
    }

    return {
      valid: true,
      report: parsed as InvestigationReportExport,
      errors: [],
    };
  } catch (err) {
    return {
      valid: false,
      errors: [`JSON parse failure: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}
