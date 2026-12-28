/**
 * RETRACE Step 7: Evidence & Investigation Intelligence Engine Test Suite
 * Verifies all 40+ invariants for evidence provenance, relationships,
 * contradiction review, claims ledger, coverage indicators, case management,
 * and report generation.
 */

import {
  classifyEvidenceRecord,
  determineContentStorageState,
  buildEvidenceProvenance,
  filterAndSortEvidence,
  SHA256_INTEGRITY_DISCLAIMER,
} from '../provenanceEngine';
import {
  checkIndependentCorroboration,
  createEvidenceRelationship,
  validateEvidenceRelationship,
  pruneOrphanedRelationships,
} from '../evidenceRelationships';
import {
  scanDetailedConflicts,
  reviewConflict,
  resolveConflict,
  markConflictUnresolved,
  reopenConflict,
} from '../conflictEngine';
import {
  createClaim,
  updateClaim,
  linkEvidenceToClaim,
} from '../claimsLedger';
import {
  calculateInvestigationCoverage,
  COVERAGE_EPISTEMIC_NOTICE,
} from '../coverageIndicators';
import {
  createInvestigationCase,
  updateCaseStatus,
  addEvidenceToCase,
  removeEvidenceFromCase,
} from '../caseEngine';
import {
  generateInvestigationReport,
  validateImportedReport,
  scrubSensitiveSecrets,
  REPORT_SCHEMA_VERSION,
} from '../reportEngine';
import { EvidenceItem, TraceObject, Observation } from '@/types';
import { traceStore } from '@/lib/storage/traceStore';

export interface TestResult {
  testName: string;
  passed: boolean;
  message?: string;
}

export interface SuiteResult {
  suiteName: string;
  results: TestResult[];
  passed: number;
  failed: number;
}

export async function runAllInvestigationEngineTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  function record(testName: string, passed: boolean, message?: string) {
    results.push({ testName, passed, message });
  }

  // Sample Mock Evidence Items
  const evOriginal: EvidenceItem = {
    id: 'ev-test-orig-1',
    traceObjectId: 'tr-test-obj-1',
    sourceId: 'WIKIPEDIA_PUBLIC',
    sourceName: 'Wikipedia Historical Revisions',
    capturedAt: '2026-10-01T10:00:00.000Z',
    eventTime: '2026-05-15T12:00:00.000Z',
    evidenceType: 'WIKIPEDIA_REVISION',
    externalRevisionId: 'rev-1001',
    author: 'Alice',
    verificationStatus: 'verified',
    epistemicState: 'OBSERVED',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    rawPayloadSummary: 'Wikipedia revision 1001 on RFC 7519 page.',
    provenanceChain: ['Wikipedia API revision query'],
  };

  const evDerived: EvidenceItem = {
    id: 'ev-test-derived-1',
    traceObjectId: 'tr-test-obj-1',
    sourceId: 'RETRACE_ENGINE',
    sourceName: 'Diff Aggregator',
    capturedAt: '2026-10-01T10:05:00.000Z',
    eventTime: null,
    evidenceType: 'file_metadata',
    verificationStatus: 'observed',
    epistemicState: 'INFERRED',
    rawPayloadSummary: 'System aggregated diff summary between rev 1000 and rev 1001.',
  };

  const evAnnotation: EvidenceItem = {
    id: 'ev-test-annot-1',
    traceObjectId: 'tr-test-obj-1',
    sourceId: 'USER_PROVIDED',
    sourceName: 'Investigator Workspace',
    capturedAt: '2026-10-01T10:10:00.000Z',
    eventTime: null,
    evidenceType: 'user_file_observation',
    verificationStatus: 'observed',
    epistemicState: 'INFERRED',
    rawPayloadSummary: 'Manual annotation: user note regarding potential token alteration.',
  };

  const evGithub: EvidenceItem = {
    id: 'ev-test-gh-1',
    traceObjectId: 'tr-test-obj-1',
    sourceId: 'GITHUB_PUBLIC',
    sourceName: 'GitHub Repository Commits',
    capturedAt: '2026-10-01T11:00:00.000Z',
    eventTime: '2026-05-15T14:00:00.000Z',
    evidenceType: 'GITHUB_COMMIT',
    externalRevisionId: 'commit-abc1234',
    author: 'Bob',
    verificationStatus: 'verified',
    epistemicState: 'OBSERVED',
    sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    rawPayloadSummary: 'GitHub commit abc1234 touching manifest.',
  };

  const sampleTrace: TraceObject = {
    id: 'tr-test-obj-1',
    name: 'security-token-manifest',
    displayName: 'Security Token Manifest',
    objectType: 'DOCUMENT',
    canonicalUrl: 'https://en.wikipedia.org/wiki/JSON_Web_Token',
    eventCount: 2,
    evidenceCount: 4,
    sourceIds: ['WIKIPEDIA_PUBLIC', 'GITHUB_PUBLIC'],
  };

  // =========================================================================
  // 1. Evidence Classification & Provenance
  // =========================================================================
  record(
    'Test 1: Evidence classification distinguishes original records, derived summaries, and user annotations',
    classifyEvidenceRecord(evOriginal) === 'ORIGINAL_RECORD' &&
      classifyEvidenceRecord(evDerived) === 'DERIVED_SUMMARY' &&
      classifyEvidenceRecord(evAnnotation) === 'USER_ANNOTATION',
    'Correctly classified ORIGINAL_RECORD, DERIVED_SUMMARY, and USER_ANNOTATION.'
  );

  record(
    'Test 2: Matching SHA-256 does not assert real-world authenticity or historical truth',
    SHA256_INTEGRITY_DISCLAIMER.includes('does not establish origin authenticity or historical truth'),
    `Epistemic axiom verified: ${SHA256_INTEGRITY_DISCLAIMER}`
  );

  const prov1 = buildEvidenceProvenance(evOriginal, sampleTrace);
  record(
    'Test 3: Evidence provenance preserves source event ID, timestamps, and witness chain',
    prov1.evidenceId === 'ev-test-orig-1' &&
      prov1.sourceEventId === 'rev-1001' &&
      prov1.sourceTimestamp === '2026-05-15T12:00:00.000Z' &&
      prov1.capturedAt === '2026-10-01T10:00:00.000Z' &&
      prov1.classification === 'ORIGINAL_RECORD' &&
      prov1.integrityNotice.includes('byte-level integrity'),
    'Provenance model verified with full metadata and epistemic notice.'
  );

  record(
    'Test 4: Content storage state accurately evaluates metadata-only vs unavailable vs stored',
    determineContentStorageState(evOriginal) === 'METADATA_ONLY' &&
      determineContentStorageState({ ...evOriginal, integrityStatus: 'UNAVAILABLE' }) === 'UNAVAILABLE' &&
      determineContentStorageState({ ...evOriginal, uri: 'local://blob/ev1.bin' }) === 'LOCALLY_STORED',
    'Content storage state detection verified across all 3 modes.'
  );

  // =========================================================================
  // 2. Evidence Filtering and Sorting
  // =========================================================================
  const filteredOrig = filterAndSortEvidence([evOriginal, evDerived, evAnnotation], {
    classification: 'ORIGINAL_RECORD',
  });
  record(
    'Test 5: Evidence filtering by classification',
    filteredOrig.length === 1 && filteredOrig[0].id === 'ev-test-orig-1',
    'Filtered exclusively original record evidence.'
  );

  const searched = filterAndSortEvidence([evOriginal, evDerived, evAnnotation], {
    searchQuery: 'RFC 7519',
  });
  record(
    'Test 6: Evidence search across payload summary',
    searched.length === 1 && searched[0].id === 'ev-test-orig-1',
    'Matched search term in raw payload summary.'
  );

  const sortedTime = filterAndSortEvidence([evOriginal, evDerived, evGithub], {
    sortBy: 'eventTime',
    sortDirection: 'asc',
  });
  record(
    'Test 7: Evidence sorting by source timestamp',
    sortedTime[0].id === 'ev-test-derived-1' && sortedTime[1].id === 'ev-test-orig-1',
    'Sorted chronologically ascending by source event time.'
  );

  // =========================================================================
  // 3. Evidence Relationships & Corroboration Independence
  // =========================================================================
  const evWiki2: EvidenceItem = {
    ...evOriginal,
    id: 'ev-test-orig-2',
    externalRevisionId: 'rev-1002',
    rawPayloadSummary: 'Wikipedia revision 1002 on same page.',
  };

  const checkSameSource = checkIndependentCorroboration(evOriginal, evWiki2);
  record(
    'Test 8: Corroboration independence flags records from same source as NOT independent',
    !checkSameSource.isIndependent && checkSameSource.reason.includes('same source (WIKIPEDIA_PUBLIC)'),
    `Intra-source repetition detected: ${checkSameSource.reason}`
  );

  const checkDiffSource = checkIndependentCorroboration(evOriginal, evGithub);
  record(
    'Test 9: Corroboration independence recognizes genuinely distinct sources',
    checkDiffSource.isIndependent && checkDiffSource.reason.includes('Independent sources'),
    `Distinct sources recognized: ${checkDiffSource.sourceA} vs ${checkDiffSource.sourceB}`
  );

  const rel1 = createEvidenceRelationship({
    sourceId: evOriginal.id,
    sourceType: 'evidence',
    targetId: 'claim-123',
    targetType: 'claim',
    relationshipType: 'SUPPORTS',
    origin: 'USER_ASSERTION',
    userExplanation: 'Investigator asserts this revision supports the claim.',
  });
  record(
    'Test 10: User-created relationship labeled as USER_ASSERTION with INFERRED state',
    rel1.origin === 'USER_ASSERTION' && rel1.epistemicState === 'INFERRED',
    'User relationship origin and epistemic state properly tagged.'
  );

  const validIds = new Set([evOriginal.id, 'claim-123']);
  const valRes = validateEvidenceRelationship(rel1, validIds);
  record(
    'Test 11: Relationship validation passes when source and target exist',
    valRes.valid && valRes.errors.length === 0,
    'Relationship passed referential validation.'
  );

  const valOrphan = validateEvidenceRelationship(rel1, new Set([evOriginal.id]));
  record(
    'Test 12: Relationship validation catches orphaned target reference',
    !valOrphan.valid && valOrphan.errors[0].includes("target ID 'claim-123' does not exist"),
    'Orphaned relationship reference detected.'
  );

  const pruned = pruneOrphanedRelationships([rel1], 'claim-123');
  record(
    'Test 13: Pruning removes relationships referencing deleted entity',
    pruned.length === 0,
    'Successfully pruned relationship upon target entity deletion.'
  );

  // =========================================================================
  // 4. Contradiction & Conflict Investigation
  // =========================================================================
  const obs1: Observation = {
    id: 'obs-test-1',
    traceObjectId: 'tr-test-obj-1',
    sourceId: 'WIKIPEDIA_PUBLIC',
    capturedAt: '2026-10-01T10:00:00Z',
    sourceEventTime: '2026-05-10T00:00:00Z',
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    metadata: {
      author: 'Alice',
      license: 'CC-BY-SA-3.0',
    },
  };

  const obs2: Observation = {
    id: 'obs-test-2',
    traceObjectId: 'tr-test-obj-1',
    sourceId: 'GITHUB_PUBLIC',
    capturedAt: '2026-10-01T11:00:00Z',
    sourceEventTime: '2026-05-15T00:00:00Z',
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    metadata: {
      author: 'Bob',
      license: 'MIT',
    },
  };

  const scannedConflicts = scanDetailedConflicts(sampleTrace, [obs1, obs2], [evOriginal, evGithub]);
  record(
    'Test 14: Scans detailed factual contradictions across observations',
    scannedConflicts.length === 2 &&
      scannedConflicts.some((c) => c.field === 'author') &&
      scannedConflicts.some((c) => c.field === 'license'),
    `Detected ${scannedConflicts.length} contradictions (author and license).`
  );

  const authorConf = scannedConflicts.find((c) => c.field === 'author')!;
  record(
    'Test 15: Conflict identifies differing historical timestamps',
    authorConf.differingTimestamps === true && authorConf.status === 'OPEN',
    'Semantic difference detected: differing timestamps.'
  );

  const reviewedConf = reviewConflict(authorConf);
  record(
    'Test 16: Conflict transitions to REVIEWED status',
    reviewedConf.status === 'REVIEWED',
    'Conflict marked REVIEWED.'
  );

  let resolutionError = false;
  try {
    resolveConflict(authorConf, '');
  } catch {
    resolutionError = true;
  }
  record(
    'Test 17: Conflict resolution requires explicit explanation note',
    resolutionError,
    'Blocked empty resolution note.'
  );

  const resolvedConf = resolveConflict(
    authorConf,
    'Alice authored Wikipedia article; Bob authored GitHub repository.'
  );
  record(
    'Test 18: Conflict resolution preserves original conflicting records without auto-choosing winner',
    resolvedConf.status === 'RESOLVED' &&
      resolvedConf.valueA === 'Alice' &&
      resolvedConf.valueB === 'Bob' &&
      resolvedConf.resolvedBy === 'USER',
    'Conflict resolved as documented user decision; both values preserved.'
  );

  const reopenedConf = reopenConflict(resolvedConf, 'New evidence discovered');
  record(
    'Test 19: Conflict can be reopened',
    reopenedConf.status === 'OPEN' && Boolean(reopenedConf.resolutionNote?.includes('Reopened: New evidence')),
    'Successfully reopened conflict.'
  );

  const unresolvedConf = markConflictUnresolved(authorConf, 'Insufficient data to determine primary author');
  record(
    'Test 20: Mark conflict as explicitly UNRESOLVED',
    unresolvedConf.status === 'UNRESOLVED' && Boolean(unresolvedConf.resolutionNote?.includes('Insufficient data')),
    'Successfully marked conflict UNRESOLVED.'
  );

  // =========================================================================
  // 5. Claims Ledger & Status Evaluation
  // =========================================================================
  const claimDraft = createClaim({
    text: 'Security manifest was signed by Alice in May 2026.',
    associatedTraceIds: ['tr-test-obj-1'],
    supportingEvidenceIds: [],
  });
  record(
    'Test 21: Claim with no evidence is evaluated as NEEDS_EVIDENCE',
    claimDraft.reviewStatus === 'NEEDS_EVIDENCE',
    'Claim correctly defaulted to NEEDS_EVIDENCE.'
  );

  const claimSupported = linkEvidenceToClaim(claimDraft, evOriginal.id, 'supports', 'add');
  record(
    'Test 22: Claim with supporting evidence evaluates to SUPPORTED_BY_AVAILABLE_EVIDENCE',
    claimSupported.reviewStatus === 'SUPPORTED_BY_AVAILABLE_EVIDENCE' &&
      claimSupported.supportingEvidenceIds.includes(evOriginal.id),
    'Claim transitioned to SUPPORTED_BY_AVAILABLE_EVIDENCE.'
  );

  const claimContested = linkEvidenceToClaim(claimSupported, evGithub.id, 'contradicts', 'add');
  record(
    'Test 23: Claim with contradicting evidence evaluates to CONTESTED',
    claimContested.reviewStatus === 'CONTESTED' &&
      claimContested.contradictingEvidenceIds.includes(evGithub.id),
    'Claim flagged CONTESTED when conflicting evidence added.'
  );

  const claimInconclusive = updateClaim(claimContested, {
    supportingEvidenceIds: [],
  });
  record(
    'Test 24: Claim with contradicting evidence and 0 supporting evidence evaluates to INCONCLUSIVE',
    claimInconclusive.reviewStatus === 'INCONCLUSIVE',
    'Claim evaluated as INCONCLUSIVE.'
  );

  record(
    'Test 25: User-authored claim retains origin as USER_AUTHORED and never auto-promotes to fact',
    claimDraft.origin === 'USER_AUTHORED' && claimDraft.epistemicState === 'INFERRED',
    'User claim origin strictly preserved.'
  );

  // =========================================================================
  // 6. Evidence Coverage & Quality Indicators
  // =========================================================================
  const covReport = calculateInvestigationCoverage({
    evidenceItems: [evOriginal, evGithub],
    claims: [claimSupported, claimContested],
    conflicts: [authorConf],
  });

  record(
    'Test 26: Coverage calculates distinct sources and relevant evidence count',
    covReport.relevantEvidenceCount === 2 && covReport.distinctSourceCount === 2,
    `Calculated ${covReport.relevantEvidenceCount} evidence items across ${covReport.distinctSourceCount} distinct sources.`
  );

  record(
    'Test 27: Coverage identifies active contradictions and unsupported claims',
    covReport.openConflictCount === 1 && covReport.contestedClaimCount === 1,
    `Reported openConflicts=${covReport.openConflictCount}, contestedClaims=${covReport.contestedClaimCount}.`
  );

  record(
    'Test 28: Coverage includes epistemic notice disclaiming historical totality',
    covReport.epistemicNotice === COVERAGE_EPISTEMIC_NOTICE &&
      covReport.epistemicNotice.includes('Absence of evidence does not constitute evidence of absence'),
    'Coverage disclaimer verified.'
  );

  // =========================================================================
  // 7. Investigation Case Management
  // =========================================================================
  let invCase = createInvestigationCase({
    title: 'RFC 7519 Integrity Audit',
    objective: 'Reconstruct historical changes to JSON Web Token manifest.',
    associatedTraceIds: ['tr-test-obj-1'],
    selectedEvidenceIds: [evOriginal.id],
    notes: 'Initial investigation notes.',
  });

  record(
    'Test 29: Case creation initializes OPEN status and initial activity log',
    invCase.status === 'OPEN' &&
      invCase.activityLog.length === 1 &&
      invCase.activityLog[0].action === 'CASE_CREATED',
    'Investigation case initialized cleanly.'
  );

  invCase = updateCaseStatus(invCase, 'PAUSED', 'Awaiting user response');
  record(
    'Test 30: Case status transition records activity log entry',
    invCase.status === 'PAUSED' &&
      invCase.activityLog[0].action === 'STATUS_CHANGED' &&
      invCase.activityLog[0].description.includes('PAUSED'),
    'Case transitioned to PAUSED and activity logged.'
  );

  invCase = addEvidenceToCase(invCase, evGithub.id);
  record(
    'Test 31: Adding evidence to case dossier updates selectedEvidenceIds and activity log',
    invCase.selectedEvidenceIds.includes(evGithub.id) &&
      invCase.activityLog[0].action === 'EVIDENCE_ADDED',
    'Evidence added and logged.'
  );

  invCase = removeEvidenceFromCase(invCase, evGithub.id);
  record(
    'Test 32: Removing evidence from case dossier updates selectedEvidenceIds and activity log',
    !invCase.selectedEvidenceIds.includes(evGithub.id) &&
      invCase.activityLog[0].action === 'EVIDENCE_REMOVED',
    'Evidence removed and logged.'
  );

  // =========================================================================
  // 8. Investigation Report Generation, Secret Scrubbing, & Import Validation
  // =========================================================================
  const secretText = 'Authorization: Bearer mySecretToken123456789 and ghp_12345678901234567890 password: SuperSecretPassword123';
  const scrubbed = scrubSensitiveSecrets(secretText);
  record(
    'Test 33: Secret scrubbing removes bearer tokens, github tokens, and passwords',
    !scrubbed.includes('mySecretToken') &&
      !scrubbed.includes('ghp_') &&
      !scrubbed.includes('SuperSecretPassword') &&
      scrubbed.includes('[REDACTED_TOKEN]') &&
      scrubbed.includes('[REDACTED_GITHUB_TOKEN]'),
    'Successfully scrubbed sensitive tokens.'
  );

  const report = generateInvestigationReport({
    investigation: invCase,
    traces: [sampleTrace],
    evidenceItems: [evOriginal, evGithub],
    claims: [claimSupported],
    conflicts: [authorConf],
  });

  record(
    'Test 34: Report generation conforms to schema version and includes 5-part taxonomy',
    report.schemaVersion === REPORT_SCHEMA_VERSION &&
      Boolean(report.epistemicTaxonomy.directlyObserved) &&
      Boolean(report.epistemicTaxonomy.sourceReported) &&
      Boolean(report.epistemicTaxonomy.userAssertions) &&
      Boolean(report.epistemicTaxonomy.systemDerived) &&
      Boolean(report.epistemicTaxonomy.unknownOrUnavailable),
    'Report generated with all 5 epistemic taxonomy partitions.'
  );

  const reportJson = JSON.stringify(report);
  const importCheck = validateImportedReport(reportJson);
  record(
    'Test 35: Valid report JSON passes strict schema validation',
    importCheck.valid && importCheck.report?.case.title === invCase.title,
    'Valid report JSON accepted.'
  );

  const badReport = validateImportedReport(JSON.stringify({ schemaVersion: 'v999', case: {} }));
  record(
    'Test 36: Invalid report schema version is rejected with descriptive error',
    !badReport.valid && badReport.errors.some((e) => e.includes('Unsupported schema version')),
    'Invalid report schema rejected.'
  );

  // =========================================================================
  // 9. Storage Persistence & Cascade Deletion (TraceStore Integration)
  // =========================================================================
  const testCaseId = 'case-test-cascade-step7';
  const testTraceId = 'tr-test-cascade-step7';
  const testClaimId = 'claim-test-cascade-step7';
  const testRelId = 'rel-test-cascade-step7';

  await traceStore.saveCase({
    ...invCase,
    id: testCaseId,
    associatedTraceIds: [testTraceId],
  });

  await traceStore.saveClaim({
    ...claimSupported,
    id: testClaimId,
    associatedTraceIds: [testTraceId],
  });

  await traceStore.saveEvidenceRelationship({
    id: testRelId,
    sourceId: testTraceId,
    sourceType: 'trace',
    targetId: 'claim-dummy',
    targetType: 'claim',
    relationshipType: 'SUPPORTS',
    supportingEvidenceIds: ['ev-dummy'],
    provenance: ['test'],
    epistemicState: 'OBSERVED',
    origin: 'SYSTEM_DERIVED',
    createdAt: new Date().toISOString(),
  });

  // Verify retrieval
  const savedCase = await traceStore.getCase(testCaseId);
  const savedClaim = (await traceStore.getAllClaims()).find((c) => c.id === testClaimId);
  const savedRel = (await traceStore.getAllEvidenceRelationships()).find((r) => r.id === testRelId);

  record(
    'Test 37: IndexedDB saves and retrieves investigation cases, claims, and relationships',
    Boolean(savedCase) && Boolean(savedClaim) && Boolean(savedRel),
    'Step 7 entities stored and retrieved from traceStore.'
  );

  // Test cascade deletion of trace cleans up case link and relationship
  // Put a temp trace into memory so deleteTrace succeeds
  (traceStore as unknown as { inMemoryTraces: Map<string, unknown> }).inMemoryTraces.set(testTraceId, {
    id: testTraceId,
    name: 'temp',
    objectType: 'DOCUMENT',
    eventCount: 0,
    evidenceCount: 0,
  });

  await traceStore.deleteTrace(testTraceId);

  const caseAfterDelete = await traceStore.getCase(testCaseId);
  const claimAfterDelete = (await traceStore.getAllClaims()).find((c) => c.id === testClaimId);
  const relAfterDelete = (await traceStore.getAllEvidenceRelationships()).find((r) => r.id === testRelId);

  record(
    'Test 38: Cascade deletion unlinks trace from cases and purges orphaned claims and relationships',
    caseAfterDelete !== null &&
      !caseAfterDelete.associatedTraceIds.includes(testTraceId) &&
      claimAfterDelete === undefined &&
      relAfterDelete === undefined,
    'Cascade deletion purged orphaned claims and relationships, and unlinked trace from case.'
  );

  // Clean up test case
  await traceStore.deleteCase(testCaseId);
  const caseFinal = await traceStore.getCase(testCaseId);
  record(
    'Test 39: Investigation case deletion removes case record',
    caseFinal === null,
    'Case successfully deleted from storage.'
  );

  // Demo / Real isolation
  const demoCase = createInvestigationCase({
    title: 'Demo Case',
    objective: 'Demo objective',
    isDemo: true,
  });
  record(
    'Test 40: Strict demo vs real data tagging on investigation cases',
    demoCase.isDemo === true && invCase.isDemo === false,
    'Demo case flagged isDemo: true; real case flagged isDemo: false.'
  );

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Investigation Intelligence Engine Suite (Step 7)',
    passed: passedCount,
    failed: failedCount,
    results,
  };
}
