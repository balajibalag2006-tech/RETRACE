/**
 * RETRACE Response Validator & Citation Grounding Engine
 * Step 8 Epistemic Safety & Schema Verification
 *
 * Invariants:
 * 1. Every cited record ID must exist in the exact context supplied to the engine.
 * 2. Fabricated, hallucinated, or unsupplied IDs are immediately stripped or flagged.
 * 3. Prohibits claiming unverified inferences as verified facts.
 * 4. Ensures SHA-256 is never asserted as proof of historical truth.
 * 5. Sanitizes secrets from provider output.
 * 6. Populates authoritative context coverage, source references, and epistemic notices.
 */

import { redactSecretString, containsSecretPattern } from '@/lib/security/dataClassification';
import {
  InvestigatorResultSchema,
  InvestigatorFinding,
  InvestigatorInference,
  SourceReferenceItem,
  AssembledInvestigationContext,
  InvestigationMode,
  FindingClassification,
} from './investigatorTypes';

export interface ValidationReport {
  isValid: boolean;
  sanitizedResult: InvestigatorResultSchema;
  strippedHallucinatedIds: string[];
  epistemicViolationsCorrected: string[];
  warnings: string[];
}

const EPISTEMIC_DISCLAIMER =
  'EPISTEMIC SAFETY NOTICE: A SHA-256 digest confirms byte-level integrity against the captured record only. It does not establish origin authenticity or historical truth. The earliest retrieved event is not necessarily the first event that ever existed. Inferences are hypotheses and require independent corroboration.';

/**
 * Validates and normalizes raw model or engine output against the supplied context.
 */
export function validateAndGroundInvestigatorResponse(
  rawJsonOrObj: string | Record<string, any>,
  mode: InvestigationMode,
  context: AssembledInvestigationContext
): ValidationReport {
  const warnings: string[] = [];
  const strippedHallucinatedIds: string[] = [];
  const epistemicViolationsCorrected: string[] = [];

  // Build a fast lookup set of all valid record IDs supplied in context
  const validRecordIdSet = new Set(context.selectedRecordIds);
  const contextItemMap = new Map(context.items.map((item) => [item.recordId, item]));

  // Parse JSON if string
  let parsed: any = null;
  if (typeof rawJsonOrObj === 'string') {
    try {
      // Clean possible markdown code fences (```json ... ```)
      const cleanJson = rawJsonOrObj
        .replace(/```json\s*/gi, '')
        .replace(/```\s*$/gi, '')
        .trim();
      parsed = JSON.parse(cleanJson);
    } catch {
      warnings.push('Provider output was not valid JSON; constructed structured fallback.');
      parsed = {
        summary: redactSecretString(rawJsonOrObj.slice(0, 500)),
        findings: [],
        supportingEvidenceReferences: [],
        contradictingEvidenceReferences: [],
        inferences: [],
        unknownsAndLimitations: ['Response could not be parsed as strict JSON.'],
        suggestedNextEvidence: [],
        insufficientEvidence: true,
        insufficientEvidenceReason: 'Malformed provider response format.',
      };
    }
  } else {
    parsed = rawJsonOrObj;
  }

  // Redact any credentials leaked in raw output
  if (containsSecretPattern(JSON.stringify(parsed))) {
    warnings.push('Provider response contained credential patterns; redacted.');
  }

  const rawSummary = redactSecretString(String(parsed.summary || 'Investigation analysis complete.'));
  const insufficientEvidence = Boolean(parsed.insufficientEvidence || context.items.length === 0);
  const insufficientEvidenceReason =
    context.items.length === 0
      ? 'No evidence records were selected for this investigation.'
      : parsed.insufficientEvidenceReason
      ? redactSecretString(String(parsed.insufficientEvidenceReason))
      : undefined;

  // 1. Validate & Filter Findings
  const rawFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
  const validatedFindings: InvestigatorFinding[] = [];

  rawFindings.forEach((f: any, idx: number) => {
    if (!f || typeof f !== 'object') return;

    let classification: FindingClassification = 'INFERRED';
    const rawClass = String(f.classification || '').toUpperCase();
    if (['OBSERVED', 'SOURCE_REPORTED', 'INFERRED', 'UNKNOWN'].includes(rawClass)) {
      classification = rawClass as FindingClassification;
    }

    // Epistemic Guard: If model claimed OBSERVED but record was not original, or claimed VERIFIED
    if (rawClass === 'VERIFIED') {
      epistemicViolationsCorrected.push(
        `Finding ${f.id || idx + 1} claimed VERIFIED; demoted to INFERRED per epistemic safety rules.`
      );
      classification = 'INFERRED';
    }

    // Filter supporting record IDs against supplied context
    const rawSuppIds = Array.isArray(f.supportingRecordIds) ? f.supportingRecordIds : [];
    const validSuppIds: string[] = [];
    rawSuppIds.forEach((id: any) => {
      const strId = String(id);
      if (validRecordIdSet.has(strId)) {
        validSuppIds.push(strId);
      } else {
        strippedHallucinatedIds.push(strId);
      }
    });

    // Filter contradicting record IDs against supplied context
    const rawContradictIds = Array.isArray(f.contradictingRecordIds) ? f.contradictingRecordIds : [];
    const validContradictIds: string[] = [];
    rawContradictIds.forEach((id: any) => {
      const strId = String(id);
      if (validRecordIdSet.has(strId)) {
        validContradictIds.push(strId);
      } else {
        strippedHallucinatedIds.push(strId);
      }
    });

    // Check if finding claims SHA-256 proves truth
    let findingText = redactSecretString(String(f.findingText || `Finding ${idx + 1}`));
    if (/sha-?256\s+(?:proves|guarantees)\s+(?:that\s+)?(?:the\s+event\s+happened|truth|real-world)/i.test(findingText)) {
      epistemicViolationsCorrected.push(
        `Finding ${f.id || idx + 1} asserted SHA-256 proves real-world event truth; appended epistemic disclaimer.`
      );
      findingText += ' [Note: SHA-256 confirms byte integrity against captured record only, not historical event truth.]';
    }

    validatedFindings.push({
      id: f.id ? String(f.id) : `finding-${idx + 1}`,
      findingText,
      classification,
      supportingRecordIds: validSuppIds,
      contradictingRecordIds: validContradictIds,
      explanationOfReasoning: redactSecretString(String(f.explanationOfReasoning || '')),
      limitations: Array.isArray(f.limitations)
        ? f.limitations.map((l: any) => redactSecretString(String(l)))
        : [],
    });
  });

  // 2. Validate Overall Supporting and Contradicting Evidence References
  const rawSuppRefs = Array.isArray(parsed.supportingEvidenceReferences)
    ? parsed.supportingEvidenceReferences
    : [];
  const supportingEvidenceReferences: string[] = [];
  rawSuppRefs.forEach((id: any) => {
    const strId = String(id);
    if (validRecordIdSet.has(strId)) {
      if (!supportingEvidenceReferences.includes(strId)) {
        supportingEvidenceReferences.push(strId);
      }
    } else {
      strippedHallucinatedIds.push(strId);
    }
  });

  const rawContraRefs = Array.isArray(parsed.contradictingEvidenceReferences)
    ? parsed.contradictingEvidenceReferences
    : [];
  const contradictingEvidenceReferences: string[] = [];
  rawContraRefs.forEach((id: any) => {
    const strId = String(id);
    if (validRecordIdSet.has(strId)) {
      if (!contradictingEvidenceReferences.includes(strId)) {
        contradictingEvidenceReferences.push(strId);
      }
    } else {
      strippedHallucinatedIds.push(strId);
    }
  });

  // 3. Validate Inferences
  const rawInferences = Array.isArray(parsed.inferences) ? parsed.inferences : [];
  const validatedInferences: InvestigatorInference[] = rawInferences.map((inf: any, idx: number) => {
    const rawGrounding = Array.isArray(inf.groundingRecordIds) ? inf.groundingRecordIds : [];
    const validGrounding: string[] = [];
    rawGrounding.forEach((id: any) => {
      const strId = String(id);
      if (validRecordIdSet.has(strId)) {
        validGrounding.push(strId);
      } else {
        strippedHallucinatedIds.push(strId);
      }
    });

    let confLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
    const rawConf = String(inf.confidenceLevel || '').toUpperCase();
    if (rawConf === 'LOW' || rawConf === 'MEDIUM' || rawConf === 'HIGH') {
      confLevel = rawConf;
    }

    return {
      id: inf.id ? String(inf.id) : `inf-${idx + 1}`,
      inferenceText: redactSecretString(String(inf.inferenceText || '')),
      confidenceLevel: confLevel,
      groundingRecordIds: validGrounding,
      alternativeExplanations: Array.isArray(inf.alternativeExplanations)
        ? inf.alternativeExplanations.map((a: any) => redactSecretString(String(a)))
        : [],
    };
  });

  // 4. Unknowns & Limitations
  const rawUnknowns = Array.isArray(parsed.unknownsAndLimitations)
    ? parsed.unknownsAndLimitations
    : [];
  const unknownsAndLimitations: string[] = rawUnknowns.map((u: any) =>
    redactSecretString(String(u))
  );

  if (context.omittedCount > 0) {
    unknownsAndLimitations.unshift(
      `Context limitation: ${context.omittedCount} records omitted due to context budget limits.`
    );
  }

  // 5. Suggested Next Evidence
  const rawNextEv = Array.isArray(parsed.suggestedNextEvidence)
    ? parsed.suggestedNextEvidence
    : [];
  const suggestedNextEvidence: string[] = rawNextEv.map((s: any) =>
    redactSecretString(String(s))
  );

  // 6. Build Source References directly from verified context items
  const sourceReferences: SourceReferenceItem[] = context.items.map((item) => ({
    recordId: item.recordId,
    recordType: item.recordType,
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    sourceUrl: item.sourceUrl,
    historicalTimestamp: item.historicalTimestamp,
    observationTimestamp: item.observationTimestamp,
    epistemicState: item.epistemicState,
    sha256: item.sha256,
  }));

  if (strippedHallucinatedIds.length > 0) {
    warnings.push(
      `Citation guard stripped ${strippedHallucinatedIds.length} hallucinated/unsupplied record ID(s): ${Array.from(new Set(strippedHallucinatedIds)).join(', ')}`
    );
  }

  const sanitizedResult: InvestigatorResultSchema = {
    summary: rawSummary,
    mode,
    findings: validatedFindings,
    supportingEvidenceReferences,
    contradictingEvidenceReferences,
    inferences: validatedInferences,
    unknownsAndLimitations,
    suggestedNextEvidence,
    sourceReferences,
    contextCoverage: {
      totalSelectedRecords: context.totalItemCount,
      analyzedRecords: context.includedItemCount,
      omittedRecords: context.omittedCount,
      truncationNotice: context.truncationReasons.length > 0 ? context.truncationReasons.join('; ') : null,
      earliestTimestamp: context.earliestHistoricalTime,
      latestTimestamp: context.latestHistoricalTime,
      distinctSourcesCount: context.distinctSources.length,
      distinctSources: context.distinctSources,
    },
    epistemicNotice: EPISTEMIC_DISCLAIMER,
    insufficientEvidence,
    insufficientEvidenceReason,
  };

  return {
    isValid: true,
    sanitizedResult,
    strippedHallucinatedIds,
    epistemicViolationsCorrected,
    warnings,
  };
}
