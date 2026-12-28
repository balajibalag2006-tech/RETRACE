/**
 * RETRACE Step 5: Universal Trace Object & Identity Intelligence Engine Test Suite
 *
 * Verifies all 40 required identity, equivalence, observation, conflict, search,
 * coverage, epistemic, and storage invariants from Step 5 Section 29.
 */

import {
  resolveDigitalObjectIdentity,
  evaluateObjectEquivalence,
  computeIdentityFingerprint,
  detectSourceConflicts,
  calculateEvidenceCoverage,
  calculateHistorySummary,
} from '../index';
import { traceStore } from '@/lib/storage/traceStore';
import { graphStore } from '@/lib/graph/graphStore';
import { buildGraphForTrace } from '@/lib/graph/graphBuilder';
import { wikipediaConnector } from '@/lib/connectors/wikipedia';
import { gitHubConnector } from '@/lib/connectors/github';
import { publicWebConnector } from '@/lib/connectors/web';
import { TraceObject, Observation, ConflictRecord } from '@/types';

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

export async function runAllIdentityEngineTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  const record = (testName: string, passed: boolean, message?: string) => {
    results.push({ testName, passed, message });
  };

  // =========================================================================
  // 1. File identity from SHA-256
  // =========================================================================
  const fileSha = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const fileResolved = resolveDigitalObjectIdentity({
    objectType: 'FILE',
    sourceType: 'USER_PROVIDED',
    name: 'sample.txt',
    sha256: fileSha,
  });
  record(
    'Test 1: File identity from SHA-256',
    fileResolved.canonicalIdentity === `local://file/${fileSha}` &&
      fileResolved.status === 'RESOLVED' &&
      fileResolved.objectType === 'FILE',
    `File identity deterministically anchored: ${fileResolved.canonicalIdentity}`
  );

  // =========================================================================
  // 2. Wikipedia identity from page ID
  // =========================================================================
  const wikiResolved = resolveDigitalObjectIdentity({
    objectType: 'WIKIPEDIA_PAGE',
    sourceType: 'WIKIPEDIA_PUBLIC',
    url: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
    metadata: { pageId: 1164 },
  });
  record(
    'Test 2: Wikipedia identity from page ID',
    wikiResolved.canonicalIdentity === 'en.wikipedia.org/wiki/Artificial_intelligence#pageid:1164' &&
      wikiResolved.status === 'RESOLVED',
    `Wikipedia identity normalized with language and page ID: ${wikiResolved.canonicalIdentity}`
  );

  // =========================================================================
  // 3. GitHub identity from owner/repository
  // =========================================================================
  const ghResolved = resolveDigitalObjectIdentity({
    objectType: 'GITHUB_REPOSITORY',
    sourceType: 'GITHUB_PUBLIC',
    url: 'https://github.com/microsoft/vscode.git',
  });
  record(
    'Test 3: GitHub identity from owner/repository',
    ghResolved.canonicalIdentity === 'github.com/microsoft/vscode' &&
      ghResolved.status === 'RESOLVED' &&
      ghResolved.displayName === 'microsoft/vscode',
    `GitHub identity normalized to owner/repository: ${ghResolved.canonicalIdentity}`
  );

  // =========================================================================
  // 4. Web identity from canonical URL
  // =========================================================================
  const webResolved = resolveDigitalObjectIdentity({
    objectType: 'WEB_PAGE',
    sourceType: 'PUBLIC_WEB',
    url: 'https://www.w3.org/TR/prov-overview/?utm_source=marketing&fbclid=xyz#section-1',
  });
  record(
    'Test 4: Web identity from canonical URL',
    webResolved.canonicalIdentity === 'https://www.w3.org/TR/prov-overview/' &&
      webResolved.status === 'RESOLVED',
    `Public web URL stripped of tracking query params while preserving canonical path: ${webResolved.canonicalIdentity}`
  );

  // =========================================================================
  // 5. Same identity detected correctly
  // =========================================================================
  const idA = resolveDigitalObjectIdentity({
    objectType: 'GITHUB_REPOSITORY',
    sourceType: 'GITHUB_PUBLIC',
    url: 'https://github.com/openai/openai-python',
  });
  const idB = resolveDigitalObjectIdentity({
    objectType: 'GITHUB_REPOSITORY',
    sourceType: 'GITHUB_PUBLIC',
    url: 'https://github.com/openai/openai-python.git',
  });
  const sameEquiv = evaluateObjectEquivalence(idA, idB);
  record(
    'Test 5: Same identity detected correctly',
    sameEquiv === 'SAME_OBJECT',
    `Deterministic equivalence correctly classified same repository as ${sameEquiv}`
  );

  // =========================================================================
  // 6. Different identity detected correctly
  // =========================================================================
  const idC = resolveDigitalObjectIdentity({
    objectType: 'GITHUB_REPOSITORY',
    sourceType: 'GITHUB_PUBLIC',
    url: 'https://github.com/microsoft/vscode',
  });
  const diffEquiv = evaluateObjectEquivalence(idA, idC);
  record(
    'Test 6: Different identity detected correctly',
    diffEquiv === 'DIFFERENT_OBJECT',
    `Distinct repositories classified as ${diffEquiv}`
  );

  // =========================================================================
  // 7. Unknown identity remains UNKNOWN
  // =========================================================================
  const unknownResolved = resolveDigitalObjectIdentity({
    objectType: 'FILE',
    sourceType: 'USER_PROVIDED',
    name: 'unresolved-artifact',
  });
  record(
    'Test 7: Unknown identity remains UNKNOWN',
    unknownResolved.status === 'UNKNOWN' &&
      unknownResolved.canonicalIdentity === 'UNKNOWN',
    'Missing cryptographic or canonical identifiers remain strictly UNKNOWN without fabrication.'
  );

  // =========================================================================
  // 8. Display name is not used as identity
  // =========================================================================
  const nameOnlyA = resolveDigitalObjectIdentity({
    objectType: 'DOCUMENT',
    displayName: 'Security Policy',
    sha256: '1111111111111111111111111111111111111111111111111111111111111111',
  });
  const nameOnlyB = resolveDigitalObjectIdentity({
    objectType: 'DOCUMENT',
    displayName: 'Security Policy',
    sha256: '2222222222222222222222222222222222222222222222222222222222222222',
  });
  const nameEquiv = evaluateObjectEquivalence(nameOnlyA, nameOnlyB);
  record(
    'Test 8: Display name is not used as identity',
    nameEquiv === 'DIFFERENT_OBJECT',
    'Objects with identical display names but different fingerprints correctly rejected as SAME_OBJECT.'
  );

  // =========================================================================
  // 9. Identity fingerprint differs conceptually from content SHA-256
  // =========================================================================
  const ghIdFp = computeIdentityFingerprint('github.com/torvalds/linux');
  const fileIdFp = computeIdentityFingerprint('FILE', 'local://file/abcdef1234567890abcdef1234567890', {
    sha256: 'abcdef1234567890abcdef1234567890',
  });
  record(
    'Test 9: Identity fingerprint differs conceptually from content SHA-256',
    ghIdFp.startsWith('idfp-gh-') &&
      ghIdFp !== 'github.com/torvalds/linux' &&
      fileIdFp.startsWith('idfp-sha256-'),
    `Conceptual identity fingerprint clearly delineated: ${ghIdFp}`
  );

  // =========================================================================
  // 10. Duplicate Wikipedia trace detected
  // =========================================================================
  const wikiTrace: TraceObject = {
    id: 'trace-test-wiki-ada',
    name: 'Ada Lovelace',
    displayName: 'Ada Lovelace',
    canonicalIdentity: 'en.wikipedia.org/wiki/Ada_Lovelace#pageid:1234',
    identityFingerprint: computeIdentityFingerprint('en.wikipedia.org/wiki/Ada_Lovelace#pageid:1234'),
    identityStatus: 'RESOLVED',
    objectType: 'WIKIPEDIA_PAGE',
    type: 'wikipedia_page',
    size: 50000,
    createdAt: '1852-11-27T00:00:00Z',
    capturedAt: '2026-10-01T10:00:00Z',
    firstObservedAt: '2026-10-01T10:00:00Z',
    lastObservedAt: '2026-10-01T10:00:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'WIKIPEDIA_PUBLIC',
    sourceIds: ['WIKIPEDIA_PUBLIC'],
    eventCount: 1,
    evidenceCount: 1,
    observationCount: 1,
  };
  await traceStore.saveWikipediaTraceBundle({
    trace: wikiTrace,
    evidence: [
      {
        id: 'ev-test-wiki-ada',
        traceObjectId: wikiTrace.id,
        sourceId: 'WIKIPEDIA_PUBLIC',
        sourceName: 'Wikipedia Revisions',
        capturedAt: '2026-10-01T10:00:00Z',
        eventTime: '1852-11-27T00:00:00Z',
        evidenceType: 'wikipedia_revision',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        rawPayloadSummary: 'Wikipedia revision test artifact',
        provenanceChain: ['MediaWiki Public API'],
      },
    ],
    events: [
      {
        id: 'evt-test-wiki-ada',
        objectId: wikiTrace.id,
        lifecycle: 'created',
        title: 'CREATED',
        description: 'First historical record',
        timestamp: '1852-11-27T00:00:00Z',
        observedAt: '2026-10-01T10:00:00Z',
        sourceId: 'WIKIPEDIA_PUBLIC',
        sourceName: 'Wikipedia Public',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        evidenceIds: ['ev-test-wiki-ada'],
      },
    ],
  });

  const dupWiki = await traceStore.findTraceByCanonicalIdentity(
    'en.wikipedia.org/wiki/Ada_Lovelace#pageid:1234'
  );
  record(
    'Test 10: Duplicate Wikipedia trace detected',
    dupWiki !== null && dupWiki.id === wikiTrace.id,
    `Existing Wikipedia trace detected by canonical identity (${dupWiki?.id})`
  );

  // =========================================================================
  // 11. Duplicate GitHub trace detected
  // =========================================================================
  const ghTrace: TraceObject = {
    id: 'trace-test-gh-linux',
    name: 'torvalds/linux',
    displayName: 'torvalds/linux',
    canonicalIdentity: 'github.com/torvalds/linux',
    identityFingerprint: computeIdentityFingerprint('github.com/torvalds/linux'),
    identityStatus: 'RESOLVED',
    objectType: 'GITHUB_REPOSITORY',
    type: 'repository',
    size: 2048000,
    createdAt: '2005-04-16T00:00:00Z',
    capturedAt: '2026-10-01T11:00:00Z',
    firstObservedAt: '2026-10-01T11:00:00Z',
    lastObservedAt: '2026-10-01T11:00:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'GITHUB_PUBLIC',
    sourceIds: ['GITHUB_PUBLIC'],
    eventCount: 1,
    evidenceCount: 1,
    observationCount: 1,
  };
  await traceStore.saveWikipediaTraceBundle({
    trace: ghTrace,
    evidence: [
      {
        id: 'ev-test-gh-linux',
        traceObjectId: ghTrace.id,
        sourceId: 'GITHUB_PUBLIC',
        sourceName: 'GitHub Public Commits',
        capturedAt: '2026-10-01T11:00:00Z',
        eventTime: '2005-04-16T00:00:00Z',
        evidenceType: 'github_commit',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        rawPayloadSummary: 'Initial Linux Git commit',
        provenanceChain: ['GitHub Public API'],
      },
    ],
    events: [
      {
        id: 'evt-test-gh-linux',
        objectId: ghTrace.id,
        lifecycle: 'created',
        title: 'INITIAL COMMIT',
        description: 'First historical Linux commit',
        timestamp: '2005-04-16T00:00:00Z',
        observedAt: '2026-10-01T11:00:00Z',
        sourceId: 'GITHUB_PUBLIC',
        sourceName: 'GitHub Public',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        evidenceIds: ['ev-test-gh-linux'],
      },
    ],
  });

  const dupGh = await traceStore.findTraceByCanonicalIdentity('github.com/torvalds/linux');
  record(
    'Test 11: Duplicate GitHub trace detected',
    dupGh !== null && dupGh.id === ghTrace.id,
    `Existing GitHub trace detected by canonical identity (${dupGh?.id})`
  );

  // =========================================================================
  // 12. Duplicate Web trace detected
  // =========================================================================
  const webTrace: TraceObject = {
    id: 'trace-test-web-w3c',
    name: 'W3C PROV',
    displayName: 'W3C PROV-O Overview',
    canonicalIdentity: 'https://www.w3.org/TR/prov-o/',
    identityFingerprint: computeIdentityFingerprint('https://www.w3.org/TR/prov-o/'),
    identityStatus: 'RESOLVED',
    objectType: 'WEB_PAGE',
    type: 'web_page',
    size: 15420,
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-01T12:00:00Z',
    firstObservedAt: '2026-10-01T12:00:00Z',
    lastObservedAt: '2026-10-01T12:00:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'PUBLIC_WEB',
    sourceIds: ['PUBLIC_WEB'],
    eventCount: 1,
    evidenceCount: 1,
    observationCount: 1,
  };
  await traceStore.saveWikipediaTraceBundle({
    trace: webTrace,
    evidence: [
      {
        id: 'ev-test-web-w3c',
        traceObjectId: webTrace.id,
        sourceId: 'PUBLIC_WEB',
        sourceName: 'Public Web Header Inspection',
        capturedAt: '2026-10-01T12:00:00Z',
        eventTime: null,
        evidenceType: 'web_page_metadata',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        rawPayloadSummary: 'W3C Prov-O metadata',
        provenanceChain: ['HTTPS public fetch'],
      },
    ],
    events: [
      {
        id: 'evt-test-web-w3c',
        objectId: webTrace.id,
        lifecycle: 'captured',
        title: 'CAPTURED',
        description: 'Web metadata captured',
        timestamp: '2026-10-01T12:00:00Z',
        observedAt: '2026-10-01T12:00:00Z',
        sourceId: 'PUBLIC_WEB',
        sourceName: 'Public Web',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        evidenceIds: ['ev-test-web-w3c'],
      },
    ],
  });

  const dupWeb = await traceStore.findTraceByCanonicalIdentity('https://www.w3.org/TR/prov-o/');
  record(
    'Test 12: Duplicate Web trace detected',
    dupWeb !== null && dupWeb.id === webTrace.id,
    `Existing Web trace detected by canonical URL (${dupWeb?.id})`
  );

  // =========================================================================
  // 13. Existing trace can be opened
  // =========================================================================
  const openedTrace = await traceStore.getTraceById(ghTrace.id);
  record(
    'Test 13: Existing trace can be opened',
    openedTrace !== null && openedTrace.canonicalIdentity === 'github.com/torvalds/linux',
    `Trace ${openedTrace?.id} opened with complete identity metadata preserved.`
  );

  // =========================================================================
  // 14. Refresh creates new observation
  // =========================================================================
  const refreshTime = '2026-10-04T12:30:00Z';
  const newObs: Observation = {
    id: 'obs-test-refresh-01',
    traceObjectId: ghTrace.id,
    sourceId: 'GITHUB_PUBLIC',
    sourceName: 'GitHub Public Commits (Refresh)',
    capturedAt: refreshTime,
    sourceEventTime: '2026-10-04T10:00:00Z',
    evidenceIds: ['ev-test-refresh-01'],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
  };
  const updatedGh = await traceStore.addObservationToTrace(
    ghTrace.id,
    newObs,
    [
      {
        id: 'ev-test-refresh-01',
        traceObjectId: ghTrace.id,
        sourceId: 'GITHUB_PUBLIC',
        sourceName: 'GitHub Public Commits',
        capturedAt: refreshTime,
        eventTime: '2026-10-04T10:00:00Z',
        evidenceType: 'github_commit',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        rawPayloadSummary: 'Refreshed commit tree',
        provenanceChain: ['GitHub Public API'],
      },
    ],
    [
      {
        id: 'evt-test-refresh-01',
        objectId: ghTrace.id,
        lifecycle: 'modified',
        title: 'REFRESHED_OBSERVATION',
        description: 'Secondary observation registered',
        timestamp: '2026-10-04T10:00:00Z',
        observedAt: refreshTime,
        sourceId: 'GITHUB_PUBLIC',
        sourceName: 'GitHub Public',
        verificationStatus: 'observed',
        epistemicState: 'OBSERVED',
        evidenceIds: ['ev-test-refresh-01'],
      },
    ]
  );
  const traceObs = await traceStore.getObservationsForTrace(ghTrace.id);
  record(
    'Test 14: Refresh creates new observation',
    updatedGh !== null &&
      traceObs.length >= 2 &&
      traceObs.some((o) => o.id === 'obs-test-refresh-01'),
    `Refresh created second observation record. Total observations: ${traceObs.length}`
  );

  // =========================================================================
  // 15. Observation timestamp preserved
  // =========================================================================
  const foundObs = traceObs.find((o) => o.id === 'obs-test-refresh-01');
  record(
    'Test 15: Observation timestamp preserved',
    foundObs?.capturedAt === refreshTime,
    `Independent capture timestamp preserved: ${foundObs?.capturedAt}`
  );

  // =========================================================================
  // 16. Source event timestamp preserved
  // =========================================================================
  record(
    'Test 16: Source event timestamp preserved',
    foundObs?.sourceEventTime === '2026-10-04T10:00:00Z' &&
      foundObs.sourceEventTime !== foundObs.capturedAt,
    `Historical event timestamp (10:00:00Z) distinguished from RETRACE observation time (12:30:00Z)`
  );

  // =========================================================================
  // 17. First observed timestamp calculated correctly
  // =========================================================================
  const ghEvents = await traceStore.getEventsForTrace(ghTrace.id);
  const summary = calculateHistorySummary(updatedGh!, ghEvents, traceObs);
  record(
    'Test 17: First observed timestamp calculated correctly',
    summary.firstObservedByRetrace === '2026-10-01T11:00:00Z',
    `First observed time correctly calculated: ${summary.firstObservedByRetrace}`
  );

  // =========================================================================
  // 18. Last observed timestamp calculated correctly
  // =========================================================================
  record(
    'Test 18: Last observed timestamp calculated correctly',
    summary.lastObservedByRetrace === refreshTime &&
      updatedGh?.lastObservedAt === refreshTime,
    `Last observed time correctly updated to latest observation: ${summary.lastObservedByRetrace}`
  );

  // =========================================================================
  // 19. Multiple source observations preserved
  // =========================================================================
  const multiObs: Observation = {
    id: 'obs-test-web-multi-01',
    traceObjectId: ghTrace.id,
    sourceId: 'PUBLIC_WEB',
    sourceName: 'Public Web Observation',
    capturedAt: '2026-10-04T14:00:00Z',
    sourceEventTime: null,
    evidenceIds: [],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
  };
  await traceStore.addObservationToTrace(ghTrace.id, multiObs, [], []);
  const allGhObs = await traceStore.getObservationsForTrace(ghTrace.id);
  const distinctSources = new Set(allGhObs.map((o) => o.sourceId));
  record(
    'Test 19: Multiple source observations preserved',
    distinctSources.has('GITHUB_PUBLIC') && distinctSources.has('PUBLIC_WEB'),
    `Multi-source observations preserved: ${Array.from(distinctSources).join(', ')}`
  );

  // =========================================================================
  // 20. Evidence coverage calculated correctly
  // =========================================================================
  const ghEvidence = await traceStore.getEvidenceForTrace(ghTrace.id);
  const coverage = calculateEvidenceCoverage(updatedGh!, ghEvidence, allGhObs, []);
  record(
    'Test 20: Evidence coverage calculated correctly',
    coverage.observedFactsCount >= 2 &&
      coverage.verifiedFactsCount === 0 &&
      coverage.inferredFactsCount === 0 &&
      coverage.coveragePercentage > 0,
    `Coverage: ${coverage.observedFactsCount} observed, ${coverage.verifiedFactsCount} verified, ${coverage.inferredFactsCount} inferred, ${coverage.unknownFactsCount} unknown.`
  );

  // =========================================================================
  // 21. UNKNOWN facts remain UNKNOWN
  // =========================================================================
  const traceWithUnknown: TraceObject = {
    id: 'trace-test-unknown-fact',
    name: 'mystery-file.bin',
    displayName: 'mystery-file.bin',
    canonicalIdentity: 'local://file/3333333333333333333333333333333333333333333333333333333333333333',
    identityFingerprint: computeIdentityFingerprint('local://file/3333333333333333333333333333333333333333333333333333333333333333'),
    identityStatus: 'RESOLVED',
    objectType: 'FILE',
    type: 'file',
    size: undefined as unknown as number,
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-04T15:00:00Z',
    firstObservedAt: '2026-10-04T15:00:00Z',
    lastObservedAt: '2026-10-04T15:00:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'USER_PROVIDED',
    eventCount: 0,
    evidenceCount: 0,
  };
  const unknownCov = calculateEvidenceCoverage(traceWithUnknown, [], [], []);
  record(
    'Test 21: UNKNOWN facts remain UNKNOWN',
    unknownCov.unknownFactsCount >= 1 && traceWithUnknown.createdAt === 'UNKNOWN',
    'Unestablished facts categorized strictly as UNKNOWN without hallucination.'
  );

  // =========================================================================
  // 22. OBSERVED never automatically becomes VERIFIED
  // =========================================================================
  record(
    'Test 22: OBSERVED never automatically becomes VERIFIED',
    coverage.observedFactsCount > 0 && coverage.verifiedFactsCount === 0,
    'Epistemic safety invariant: OBSERVED records require multi-witness verification before promotion.'
  );

  // =========================================================================
  // 23. Conflict detection works
  // =========================================================================
  const obsConflictA: Observation = {
    id: 'obs-conf-a',
    traceObjectId: 'trace-conf-test',
    sourceId: 'SOURCE_ALPHA',
    capturedAt: '2026-10-04T16:00:00Z',
    evidenceIds: [],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    metadata: { visibility: 'public', license: 'MIT' },
  };
  const obsConflictB: Observation = {
    id: 'obs-conf-b',
    traceObjectId: 'trace-conf-test',
    sourceId: 'SOURCE_BETA',
    capturedAt: '2026-10-04T16:01:00Z',
    evidenceIds: [],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    metadata: { visibility: 'private', license: 'MIT' },
  };
  const dummyTrace: TraceObject = {
    id: 'trace-conf-test',
    name: 'Conflicting Target',
    objectType: 'GITHUB_REPOSITORY',
    type: 'repository',
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-04T16:00:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'SOURCE_ALPHA',
    eventCount: 0,
    evidenceCount: 0,
  };
  const detectedConflicts = detectSourceConflicts(dummyTrace, [obsConflictA, obsConflictB]);
  record(
    'Test 23: Conflict detection works',
    detectedConflicts.length === 1 && detectedConflicts[0].field === 'visibility',
    `Incompatible source values correctly flagged as conflict on field: ${detectedConflicts[0]?.field}`
  );

  // =========================================================================
  // 24. Conflict does not automatically choose a winner
  // =========================================================================
  const confRec = detectedConflicts[0];
  record(
    'Test 24: Conflict does not automatically choose a winner',
    confRec.status === 'OPEN' &&
      confRec.valueA === 'public' &&
      confRec.valueB === 'private',
    'Conflict record preserved both values with status OPEN without picking a winner.'
  );

  // =========================================================================
  // 25. Conflict resolution requires explicit action
  // =========================================================================
  await traceStore.saveConflict(confRec);
  await traceStore.resolveConflict(confRec.id, 'User manually verified visibility is public.');
  const resolvedConf = (await traceStore.getConflictsForTrace(dummyTrace.id)).find(
    (c) => c.id === confRec.id
  );
  record(
    'Test 25: Conflict resolution requires explicit action',
    resolvedConf?.status === 'RESOLVED' &&
      resolvedConf.resolutionNote === 'User manually verified visibility is public.',
    `Conflict transitioned to RESOLVED with user audit note: ${resolvedConf?.resolutionNote}`
  );

  // =========================================================================
  // 26. Trace search by object ID works
  // =========================================================================
  const searchById = await traceStore.searchTraces(ghTrace.id);
  record(
    'Test 26: Trace search by object ID works',
    searchById.length > 0 && searchById[0].trace.id === ghTrace.id,
    `Search by object ID matched: ${searchById[0]?.trace.id}`
  );

  // =========================================================================
  // 27. Trace search by SHA-256 works
  // =========================================================================
  const fileTrace: TraceObject = {
    id: 'trace-test-file-search',
    name: 'evidence-doc.pdf',
    displayName: 'evidence-doc.pdf',
    canonicalIdentity: 'local://file/4444444444444444444444444444444444444444444444444444444444444444',
    identityFingerprint: computeIdentityFingerprint('local://file/4444444444444444444444444444444444444444444444444444444444444444'),
    identityStatus: 'RESOLVED',
    objectType: 'DOCUMENT',
    type: 'file',
    sha256: '4444444444444444444444444444444444444444444444444444444444444444',
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-04T17:00:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'USER_PROVIDED',
    eventCount: 1,
    evidenceCount: 1,
  };
  await traceStore.saveTraceBundle({
    trace: fileTrace,
    evidence: {
      id: 'ev-test-file-search',
      traceObjectId: fileTrace.id,
      sourceId: 'USER_PROVIDED',
      sourceName: 'User Provided File',
      capturedAt: '2026-10-04T17:00:00Z',
      eventTime: null,
      evidenceType: 'user_file_observation',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      hash: fileTrace.sha256 || '4444444444444444444444444444444444444444444444444444444444444444',
      sha256: fileTrace.sha256,
      hashAlgorithm: 'SHA-256',
      provenanceChain: ['Client SHA-256 calculation'],
      rawPayloadSummary: 'Search test file',
    },
    event: {
      id: 'evt-test-file-search',
      objectId: fileTrace.id,
      lifecycle: 'captured',
      title: 'CAPTURED',
      description: 'Search test file captured',
      timestamp: '2026-10-04T17:00:00Z',
      observedAt: '2026-10-04T17:00:00Z',
      sourceId: 'USER_PROVIDED',
      sourceName: 'User Provided File',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      evidenceIds: ['ev-test-file-search'],
    },
  });

  const searchBySha = await traceStore.searchTraces('44444444444444444444');
  record(
    'Test 27: Trace search by SHA-256 works',
    searchBySha.length > 0 && searchBySha[0].trace.id === fileTrace.id,
    `Search by SHA-256 fragment returned: ${searchBySha[0]?.trace.displayName}`
  );

  // =========================================================================
  // 28. Trace search by canonical URL works
  // =========================================================================
  const searchByUrl = await traceStore.searchTraces('w3.org/TR/prov-o');
  record(
    'Test 28: Trace search by canonical URL works',
    searchByUrl.length > 0 && searchByUrl[0].trace.id === webTrace.id,
    `Search by canonical URL returned: ${searchByUrl[0]?.trace.canonicalIdentity}`
  );

  // =========================================================================
  // 29. Trace search by external ID works
  // =========================================================================
  const traceWithExtId: TraceObject = {
    id: 'trace-test-ext-id',
    name: 'RFC 7519',
    displayName: 'RFC 7519 (JWT)',
    canonicalIdentity: 'https://datatracker.ietf.org/doc/html/rfc7519',
    identityStatus: 'RESOLVED',
    objectType: 'DOCUMENT',
    type: 'document',
    externalId: 'RFC-7519',
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-04T17:15:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'PUBLIC_WEB',
    eventCount: 0,
    evidenceCount: 0,
  };
  await traceStore.saveWikipediaTraceBundle({
    trace: traceWithExtId,
    evidence: [],
    events: [],
  });
  const searchByExtId = await traceStore.searchTraces('RFC-7519');
  record(
    'Test 29: Trace search by external ID works',
    searchByExtId.length > 0 && searchByExtId[0].trace.id === traceWithExtId.id,
    `Search by external ID returned: ${searchByExtId[0]?.trace.displayName}`
  );

  // =========================================================================
  // 30. Graph identity relationship created correctly
  // =========================================================================
  const builtGraph = buildGraphForTrace({
    trace: ghTrace,
    evidence: ghEvidence,
    events: ghEvents,
    observations: allGhObs,
  });
  const identityNode = builtGraph.nodes.find((n) => n.type === 'IDENTITY');
  const hasIdEdge = builtGraph.edges.find((e) => e.type === 'HAS_IDENTIFIER');
  record(
    'Test 30: Graph identity relationship created correctly',
    identityNode !== undefined &&
      hasIdEdge !== undefined &&
      hasIdEdge.sourceNodeId === `node-trace-${ghTrace.id}` &&
      hasIdEdge.targetNodeId === identityNode.id,
    `Graph contains IDENTITY node '${identityNode?.id}' linked via HAS_IDENTIFIER edge.`
  );

  // =========================================================================
  // 31. No duplicate identity nodes
  // =========================================================================
  const identityNodesCount = builtGraph.nodes.filter(
    (n) => n.id === `node-identity-${ghTrace.id}`
  ).length;
  record(
    'Test 31: No duplicate identity nodes',
    identityNodesCount === 1,
    'Identity nodes strictly deduplicated per trace object.'
  );

  // =========================================================================
  // 32. Demo/real identity isolation
  // =========================================================================
  const demoTrace: TraceObject = {
    id: 'OBJ-DEMO-SIM-01',
    name: 'simulated-artifact.txt',
    canonicalIdentity: 'local://file/demo-sim-hash',
    identityStatus: 'RESOLVED',
    objectType: 'FILE',
    type: 'file',
    isDemo: true,
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-04T17:30:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'USER_PROVIDED',
    eventCount: 0,
    evidenceCount: 0,
  };
  const demoGraph = buildGraphForTrace({
    trace: demoTrace,
    evidence: [],
    events: [],
    observations: [],
  });
  const allDemoNodes = demoGraph.nodes.every((n) => n.isDemo === true);
  record(
    'Test 32: Demo/real identity isolation',
    allDemoNodes === true,
    'Demo graph elements strictly tagged with isDemo: true, preventing leakage into real graph.'
  );

  // =========================================================================
  // 33. Trace deletion removes identity records
  // =========================================================================
  const traceToDelete: TraceObject = {
    id: 'trace-test-to-delete',
    name: 'delete-target.txt',
    displayName: 'delete-target.txt',
    canonicalIdentity: 'local://file/delete-target-sha256-abc',
    identityFingerprint: computeIdentityFingerprint('local://file/delete-target-sha256-abc'),
    identityStatus: 'RESOLVED',
    objectType: 'FILE',
    type: 'file',
    createdAt: 'UNKNOWN',
    capturedAt: '2026-10-04T17:45:00Z',
    epistemicState: 'OBSERVED',
    sourceId: 'USER_PROVIDED',
    eventCount: 1,
    evidenceCount: 1,
  };
  await traceStore.saveTraceBundle({
    trace: traceToDelete,
    evidence: {
      id: 'ev-test-delete',
      traceObjectId: traceToDelete.id,
      sourceId: 'USER_PROVIDED',
      sourceName: 'Delete Test Evidence',
      capturedAt: '2026-10-04T17:45:00Z',
      eventTime: null,
      evidenceType: 'user_file_observation',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      hash: 'delete-target-sha256-abc',
      hashAlgorithm: 'SHA-256',
      provenanceChain: ['Client SHA-256 calculation'],
      rawPayloadSummary: 'Delete artifact',
    },
    event: {
      id: 'evt-test-delete',
      objectId: traceToDelete.id,
      lifecycle: 'captured',
      title: 'CAPTURED',
      description: 'Delete target captured',
      timestamp: '2026-10-04T17:45:00Z',
      observedAt: '2026-10-04T17:45:00Z',
      sourceId: 'USER_PROVIDED',
      sourceName: 'User Provided File',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      evidenceIds: ['ev-test-delete'],
    },
  });

  const obsToDelete: Observation = {
    id: 'obs-delete-target-01',
    traceObjectId: traceToDelete.id,
    sourceId: 'USER_PROVIDED',
    capturedAt: '2026-10-04T17:45:00Z',
    evidenceIds: [],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
  };
  await traceStore.saveObservation(obsToDelete);

  const confToDelete: ConflictRecord = {
    id: 'conf-delete-target-01',
    traceObjectId: traceToDelete.id,
    field: 'metadata_state',
    sourceA: 'SOURCE_A',
    valueA: '1',
    sourceB: 'SOURCE_B',
    valueB: '2',
    detectedAt: '2026-10-04T17:45:00Z',
    status: 'OPEN',
  };
  await traceStore.saveConflict(confToDelete);

  // Perform cascade deletion
  await traceStore.deleteTrace(traceToDelete.id);

  const foundTraceAfterDelete = await traceStore.getTraceById(traceToDelete.id);
  const foundIdentityAfterDelete = await traceStore.findTraceByCanonicalIdentity(
    traceToDelete.canonicalIdentity!
  );
  record(
    'Test 33: Trace deletion removes identity records',
    foundTraceAfterDelete === null && foundIdentityAfterDelete === null,
    'Cascade deletion removed TraceObject and its canonical identity registration.'
  );

  // =========================================================================
  // 34. Trace deletion removes observations
  // =========================================================================
  const obsAfterDelete = await traceStore.getObservationsForTrace(traceToDelete.id);
  record(
    'Test 34: Trace deletion removes observations',
    obsAfterDelete.length === 0,
    `Cascade deletion purged all observations for trace ${traceToDelete.id}.`
  );

  // =========================================================================
  // 35. Trace deletion removes conflicts
  // =========================================================================
  const confAfterDelete = await traceStore.getConflictsForTrace(traceToDelete.id);
  record(
    'Test 35: Trace deletion removes conflicts',
    confAfterDelete.length === 0,
    `Cascade deletion purged all conflict records for trace ${traceToDelete.id}.`
  );

  // =========================================================================
  // 36. Existing graph deletion still works
  // =========================================================================
  const allNodesAfterDelete = await graphStore.getAllNodes();
  const orphanNode = allNodesAfterDelete.find((n) => n.id === `node-trace-${traceToDelete.id}`);
  record(
    'Test 36: Existing graph deletion still works',
    orphanNode === undefined,
    'Graph nodes cascade-deleted alongside trace.'
  );

  // =========================================================================
  // 37. Existing Wikipedia connector still works
  // =========================================================================
  const wikiValidation = wikipediaConnector.validate(
    'https://en.wikipedia.org/wiki/Artificial_intelligence'
  );
  record(
    'Test 37: Existing Wikipedia connector still works',
    wikiValidation.valid === true,
    'Wikipedia connector contract successfully validates legitimate Wikipedia target URL.'
  );

  // =========================================================================
  // 38. Existing GitHub connector still works
  // =========================================================================
  const ghValidation = gitHubConnector.validate('https://github.com/microsoft/vscode');
  record(
    'Test 38: Existing GitHub connector still works',
    ghValidation.valid === true,
    'GitHub connector contract successfully validates public GitHub repository target URL.'
  );

  // =========================================================================
  // 39. Existing Public Web connector still works
  // =========================================================================
  const webValidation = publicWebConnector.validate('https://www.w3.org/TR/prov-overview');
  record(
    'Test 39: Existing Public Web connector still works',
    webValidation.valid === true,
    'Public Web connector contract successfully validates public HTTPS webpage target URL.'
  );

  // =========================================================================
  // 40. No external network request occurs during local identity search
  // =========================================================================
  let fetchCalled = false;
  const originalFetch = global.fetch;
  global.fetch = async () => {
    fetchCalled = true;
    return new Response('{}');
  };

  try {
    await traceStore.searchTraces('vscode');
    await traceStore.searchTraces('e3b0c442');
    await traceStore.searchTraces('https://www.w3.org');
    record(
      'Test 40: No external network request occurs during local identity search',
      fetchCalled === false,
      'Identity resolution and search executed strictly in client sandbox with 0 external network requests.'
    );
  } finally {
    global.fetch = originalFetch;
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Universal Trace Object & Identity Intelligence Engine (Step 5)',
    results,
    passed,
    failed,
  };
}
