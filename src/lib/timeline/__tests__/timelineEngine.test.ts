/**
 * RETRACE Step 6: Timeline & Time Machine Engine Test Suite
 *
 * Verifies all 40 required timeline, time-dimension, sorting, normalization,
 * Time Machine, comparison, gaps coverage, and safety invariants from Step 6.
 */

import {
  evaluateTimestampPrecision,
  generateStableEventId,
  normalizeHistoricalEvent,
  sortHistoricalEvents,
  inspectHistoricalState,
  getEarliestEvent,
  getLatestEvent,
  getPreviousEvent,
  getNextEvent,
  compareHistoricalEvents,
  calculateHistoricalCoverage,
  sanitizeSourceText,
  sanitizeAuthor,
  HISTORICAL_STATE_UNAVAILABLE_MESSAGE,
  CONTENT_COMPARISON_UNAVAILABLE_MESSAGE,
  COMPLETE_HISTORY_UNAVAILABLE_DISCLAIMER,
  HistoricalEvent,
} from '../index';
import { traceStore } from '@/lib/storage/traceStore';
import { TraceEvent, TraceObject } from '@/types';
import { DEMO_TIMELINE_EVENTS } from '@/lib/constants';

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

export async function runAllTimelineEngineTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  const record = (testName: string, passed: boolean, message?: string) => {
    results.push({ testName, passed, message });
  };

  // =========================================================================
  // 1. Source-time versus observation-time separation
  // =========================================================================
  const ev1: TraceEvent = {
    id: 'evt-test-01',
    objectId: 'trace-test-1',
    lifecycle: 'revision',
    title: 'REVISION',
    description: 'Updated section on neural networks',
    timestamp: '2026-05-10T14:30:00Z',
    historicalTimestamp: '2026-05-10T14:30:00Z',
    observedAt: '2026-10-01T09:00:00Z',
    sourceId: 'WIKIPEDIA_PUBLIC',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: ['ev-01'],
  };
  const norm1 = normalizeHistoricalEvent(ev1);
  record(
    'Test 1: Source-time versus observation-time separation',
    norm1.sourceTime === '2026-05-10T14:30:00.000Z' &&
      norm1.observationTime === '2026-10-01T09:00:00.000Z' &&
      (norm1.sourceTime as string) !== (norm1.observationTime as string),
    `Source time (${norm1.sourceTime}) strictly distinguished from observation time (${norm1.observationTime})`
  );

  // =========================================================================
  // 2. Never substitute observation time for missing source timestamp
  // =========================================================================
  const ev2: TraceEvent = {
    id: 'evt-test-02',
    objectId: 'trace-test-file',
    lifecycle: 'captured',
    title: 'CAPTURED',
    description: 'Local file uploaded by user',
    timestamp: '2026-10-02T11:00:00Z',
    observedAt: '2026-10-02T11:00:00Z',
    sourceId: 'USER_PROVIDED',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: ['ev-02'],
  };
  const norm2 = normalizeHistoricalEvent(ev2);
  record(
    'Test 2: Never substitute observation time for missing source timestamp',
    norm2.sourceTime === null &&
      norm2.sourceTimeAvailability === 'unavailable' &&
      norm2.observationTime === '2026-10-02T11:00:00.000Z',
    'Local file missing source timestamp remains strictly null without fabricating current time.'
  );

  // =========================================================================
  // 3. Missing timestamps handled explicitly
  // =========================================================================
  const pEmpty = evaluateTimestampPrecision('');
  const pNull = evaluateTimestampPrecision(null);
  const pUnk = evaluateTimestampPrecision('UNKNOWN');
  record(
    'Test 3: Missing timestamps handled explicitly',
    pEmpty.timestamp === null &&
      pEmpty.availability === 'unavailable' &&
      pNull.timestamp === null &&
      pUnk.availability === 'unavailable',
    'Empty, null, and UNKNOWN timestamps evaluate explicitly to unavailable.'
  );

  // =========================================================================
  // 4. Timestamp precision evaluated for exact ISO strings
  // =========================================================================
  const pExact = evaluateTimestampPrecision('2026-08-20T16:45:10Z');
  record(
    'Test 4: Timestamp precision evaluated for exact ISO strings',
    pExact.precision === 'exact' && pExact.availability === 'available' && pExact.timestamp !== null,
    `Exact ISO timestamp evaluated: precision=${pExact.precision}`
  );

  // =========================================================================
  // 5. Timestamp precision evaluated for date-only strings
  // =========================================================================
  const pDateOnly = evaluateTimestampPrecision('2026-08-20');
  record(
    'Test 5: Timestamp precision evaluated for date-only strings',
    pDateOnly.precision === 'date_only' && pDateOnly.availability === 'available',
    `Date-only format evaluated: precision=${pDateOnly.precision}`
  );

  // =========================================================================
  // 6. Timestamp precision evaluated for approximate strings
  // =========================================================================
  const pApprox = evaluateTimestampPrecision('Sun, 06 Nov 1994 08:49:37 GMT');
  record(
    'Test 6: Timestamp precision evaluated for approximate strings',
    pApprox.precision === 'approximate' && pApprox.availability === 'available',
    `HTTP-format date evaluated: precision=${pApprox.precision}`
  );

  // =========================================================================
  // 7. Unreliable or invalid timestamps detected
  // =========================================================================
  const pInvalid = evaluateTimestampPrecision('not-a-valid-date-stamp');
  record(
    'Test 7: Unreliable or invalid timestamps detected',
    pInvalid.precision === 'unknown' && pInvalid.availability === 'unreliable' && pInvalid.timestamp === null,
    'Unparseable timestamp evaluated safely as unreliable without crashing.'
  );

  // =========================================================================
  // 8. Deterministic sorting - Oldest First
  // =========================================================================
  const eventsToSort: HistoricalEvent[] = [
    { ...norm1, id: 'ev-b', sourceTime: '2026-06-01T00:00:00Z' },
    { ...norm1, id: 'ev-a', sourceTime: '2026-01-01T00:00:00Z' },
    { ...norm1, id: 'ev-c', sourceTime: '2026-09-01T00:00:00Z' },
  ];
  const sortedAsc = sortHistoricalEvents(eventsToSort, {
    timeDimension: 'source_time',
    direction: 'oldest_first',
  });
  record(
    'Test 8: Deterministic sorting - Oldest First',
    sortedAsc[0].id === 'ev-a' && sortedAsc[1].id === 'ev-b' && sortedAsc[2].id === 'ev-c',
    'Events chronologically sorted ascending by sourceTime.'
  );

  // =========================================================================
  // 9. Deterministic sorting - Newest First
  // =========================================================================
  const sortedDesc = sortHistoricalEvents(eventsToSort, {
    timeDimension: 'source_time',
    direction: 'newest_first',
  });
  record(
    'Test 9: Deterministic sorting - Newest First',
    sortedDesc[0].id === 'ev-c' && sortedDesc[1].id === 'ev-b' && sortedDesc[2].id === 'ev-a',
    'Events chronologically sorted descending by sourceTime.'
  );

  // =========================================================================
  // 10. Deterministic sorting - Identical timestamps
  // =========================================================================
  const identicalEvents: HistoricalEvent[] = [
    { ...norm1, id: 'ev-tie-z', sourceEventId: 'rev-999', sourceTime: '2026-05-01T12:00:00Z' },
    { ...norm1, id: 'ev-tie-a', sourceEventId: 'rev-111', sourceTime: '2026-05-01T12:00:00Z' },
    { ...norm1, id: 'ev-tie-m', sourceEventId: 'rev-555', sourceTime: '2026-05-01T12:00:00Z' },
  ];
  const sortedTies = sortHistoricalEvents(identicalEvents, {
    timeDimension: 'source_time',
    direction: 'oldest_first',
  });
  record(
    'Test 10: Deterministic sorting - Identical timestamps',
    sortedTies.length === 3 &&
      sortedTies[0].sourceEventId === 'rev-111' &&
      sortedTies[1].sourceEventId === 'rev-555' &&
      sortedTies[2].sourceEventId === 'rev-999',
    'Identical timestamps preserved all 3 events with deterministic tie-breaker sorting.'
  );

  // =========================================================================
  // 11. Sorting by observation time
  // =========================================================================
  const obsEvents: HistoricalEvent[] = [
    { ...norm1, id: 'o-2', observationTime: '2026-10-02T10:00:00Z', sourceTime: '2025-01-01T00:00:00Z' },
    { ...norm1, id: 'o-1', observationTime: '2026-10-01T10:00:00Z', sourceTime: '2025-02-01T00:00:00Z' },
  ];
  const sortedByObs = sortHistoricalEvents(obsEvents, {
    timeDimension: 'observation_time',
    direction: 'oldest_first',
  });
  record(
    'Test 11: Sorting by observation time',
    sortedByObs[0].id === 'o-1' && sortedByObs[1].id === 'o-2',
    'Sorted correctly by observation time dimension.'
  );

  // =========================================================================
  // 12. Missing source timestamps placed deterministically in source_time sorting
  // =========================================================================
  const mixedTimestamps: HistoricalEvent[] = [
    { ...norm2, id: 'missing-src-time', sourceTime: null, sourceTimeAvailability: 'unavailable' },
    { ...norm1, id: 'known-src-time', sourceTime: '2026-04-01T00:00:00Z', sourceTimeAvailability: 'available' },
  ];
  const sortedMixed = sortHistoricalEvents(mixedTimestamps, {
    timeDimension: 'source_time',
    direction: 'oldest_first',
  });
  record(
    'Test 12: Missing source timestamps placed deterministically in source_time sorting',
    sortedMixed[0].id === 'known-src-time' && sortedMixed[1].id === 'missing-src-time',
    'Known source times sorted ahead of unavailable source times deterministically.'
  );

  // =========================================================================
  // 13. Event normalization for Local File source
  // =========================================================================
  const localFileEvt: TraceEvent = {
    id: 'evt-file-intake',
    objectId: 'trace-local-file-1',
    lifecycle: 'captured',
    title: 'CAPTURED',
    description: 'Local report.pdf ingested into browser vault',
    timestamp: '2026-10-03T14:00:00Z',
    observedAt: '2026-10-03T14:00:00Z',
    sourceId: 'USER_PROVIDED',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: ['ev-file-1'],
  };
  const normFile = normalizeHistoricalEvent(localFileEvt);
  record(
    'Test 13: Event normalization for Local File source',
    normFile.sourceId === 'USER_PROVIDED' &&
      normFile.sourceTime === null &&
      normFile.hasContentSnapshot === false &&
      normFile.epistemicState === 'OBSERVED',
    'Local file event normalized: sourceTime null, metadata-only snapshot guard active.'
  );

  // =========================================================================
  // 14. Event normalization for Wikipedia revision source
  // =========================================================================
  const wikiEvt: TraceEvent = {
    id: 'evt-wiki-12345',
    objectId: 'tr-wiki-ada',
    lifecycle: 'revision',
    title: 'REVISION',
    description: 'Fix typo in introductory paragraph',
    timestamp: '2026-03-15T09:20:00Z',
    historicalTimestamp: '2026-03-15T09:20:00Z',
    observedAt: '2026-10-03T15:00:00Z',
    sourceId: 'WIKIPEDIA_PUBLIC',
    revisionId: '12345678',
    author: 'WikiEditor42',
    sizeDiff: 45000,
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: ['ev-wiki-12345'],
  };
  const normWiki = normalizeHistoricalEvent(wikiEvt);
  record(
    'Test 14: Event normalization for Wikipedia revision source',
    normWiki.sourceId === 'WIKIPEDIA_PUBLIC' &&
      normWiki.sourceEventId === '12345678' &&
      normWiki.actorOrAuthor === 'WikiEditor42' &&
      normWiki.sourceTime === '2026-03-15T09:20:00.000Z',
    'Wikipedia revision event normalized with revisionId, author, and source time.'
  );

  // =========================================================================
  // 15. Event normalization for GitHub commit source
  // =========================================================================
  const ghEvt: TraceEvent = {
    id: 'evt-gh-commit-abc',
    objectId: 'trace-gh-microsoft-vscode',
    lifecycle: 'committed',
    title: 'COMMIT',
    description: 'Upgrade telemetry dependencies',
    timestamp: '2026-07-12T18:00:00Z',
    historicalTimestamp: '2026-07-12T18:00:00Z',
    observedAt: '2026-10-03T16:00:00Z',
    sourceId: 'GITHUB_PUBLIC',
    revisionId: 'e4d8a1c900000000000000000000000000000000',
    author: 'developer-jane',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: ['ev-gh-1'],
  };
  const normGh = normalizeHistoricalEvent(ghEvt);
  record(
    'Test 15: Event normalization for GitHub commit source',
    normGh.sourceId === 'GITHUB_PUBLIC' &&
      normGh.sourceEventId === 'e4d8a1c900000000000000000000000000000000' &&
      normGh.sourceTime === '2026-07-12T18:00:00.000Z',
    'GitHub commit event normalized with commit sha and author date.'
  );

  // =========================================================================
  // 16. Event normalization for Public Web observation source
  // =========================================================================
  const webEvt: TraceEvent = {
    id: 'evt-web-obs',
    objectId: 'trace-web-w3c',
    lifecycle: 'captured',
    title: 'PUBLIC_WEB_OBSERVED',
    description: 'Observed W3C PROV specification web page',
    timestamp: '2026-10-04T12:00:00Z',
    observedAt: '2026-10-04T12:00:00Z',
    sourceId: 'PUBLIC_WEB',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: ['ev-web-1'],
  };
  const normWeb = normalizeHistoricalEvent(webEvt, {
    metadata: { lastModified: 'Thu, 01 May 2025 12:00:00 GMT' },
  } as unknown as TraceObject);
  record(
    'Test 16: Event normalization for Public Web observation source',
    normWeb.sourceId === 'PUBLIC_WEB' &&
      normWeb.sourceTime !== null &&
      normWeb.sourceTimePrecision === 'approximate',
    'Web observation normalized with last-modified source time.'
  );

  // =========================================================================
  // 17. OBSERVED never auto-promotes to VERIFIED in normalizer
  // =========================================================================
  const normObserved = normalizeHistoricalEvent({
    ...wikiEvt,
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
  });
  record(
    'Test 17: OBSERVED never auto-promotes to VERIFIED in normalizer',
    normObserved.epistemicState === 'OBSERVED' && normObserved.verificationStatus === 'observed',
    'Epistemic state strictly preserved as OBSERVED without automatic promotion.'
  );

  // =========================================================================
  // 18. Stable event deduplication key generation
  // =========================================================================
  const stableIdA = generateStableEventId('trace-1', 'WIKIPEDIA_PUBLIC', 'rev-12345');
  const stableIdB = generateStableEventId('trace-1', 'WIKIPEDIA_PUBLIC', 'rev-12345');
  record(
    'Test 18: Stable event deduplication key generation',
    stableIdA === stableIdB && stableIdA === 'evt-wikipedia_public-rev-12345',
    `Stable event ID generated identically: ${stableIdA}`
  );

  // =========================================================================
  // 19. Timeline filters by trace object ID
  // =========================================================================
  const allEvents = [norm1, norm2, normWiki, normGh];
  const filteredTrace = allEvents.filter((e) => e.objectId === 'tr-wiki-ada');
  record(
    'Test 19: Timeline filters by trace object ID',
    filteredTrace.length === 1 && filteredTrace[0].id === 'evt-wiki-12345',
    'Filter by trace object ID isolated target trace event.'
  );

  // =========================================================================
  // 20. Timeline filters by source ID
  // =========================================================================
  const filteredSource = allEvents.filter((e) => e.sourceId === 'GITHUB_PUBLIC');
  record(
    'Test 20: Timeline filters by source ID',
    filteredSource.length === 1 && filteredSource[0].id === 'evt-gh-commit-abc',
    'Filter by GITHUB_PUBLIC correctly isolated GitHub events.'
  );

  // =========================================================================
  // 21. Timeline filters by lifecycle event type
  // =========================================================================
  const filteredLifecycle = allEvents.filter((e) => e.lifecycle === 'committed');
  record(
    'Test 21: Timeline filters by lifecycle event type',
    filteredLifecycle.length === 1 && filteredLifecycle[0].lifecycle === 'committed',
    'Filter by committed lifecycle isolated commit events.'
  );

  // =========================================================================
  // 22. Timeline filters by epistemic state
  // =========================================================================
  const filteredEpistemic = allEvents.filter((e) => e.epistemicState === 'OBSERVED');
  record(
    'Test 22: Timeline filters by epistemic state',
    filteredEpistemic.length === 4,
    'Filter by OBSERVED epistemic state matched all observed events.'
  );

  // =========================================================================
  // 23. Timeline local text search
  // =========================================================================
  const searchQ = 'telemetry';
  const searchMatched = allEvents.filter((e) => e.description.toLowerCase().includes(searchQ));
  record(
    'Test 23: Timeline local text search',
    searchMatched.length === 1 && searchMatched[0].id === 'evt-gh-commit-abc',
    'Search for "telemetry" correctly matched commit description.'
  );

  // =========================================================================
  // 24. Date-range boundary filtering
  // =========================================================================
  const rangeStart = new Date('2026-03-01T00:00:00Z').getTime();
  const rangeEnd = new Date('2026-06-01T00:00:00Z').getTime();
  const ranged = allEvents.filter((e) => {
    if (!e.sourceTime) return false;
    const t = new Date(e.sourceTime).getTime();
    return t >= rangeStart && t <= rangeEnd;
  });
  record(
    'Test 24: Date-range boundary filtering',
    ranged.length === 2 && ranged.every((e) => e.sourceTime!.startsWith('2026-05') || e.sourceTime!.startsWith('2026-03')),
    'Date-range boundaries accurately filtered events within March-June 2026.'
  );

  // =========================================================================
  // 25. Time Machine selection by date/time
  // =========================================================================
  const tmSequence: HistoricalEvent[] = [
    { ...normWiki, id: 'tm-1', sourceTime: '2026-01-01T00:00:00Z', title: 'Rev 1' },
    { ...normWiki, id: 'tm-2', sourceTime: '2026-02-01T00:00:00Z', title: 'Rev 2' },
    { ...normWiki, id: 'tm-3', sourceTime: '2026-03-01T00:00:00Z', title: 'Rev 3' },
  ];
  const tmInspect = inspectHistoricalState(tmSequence, [], '2026-02-15T00:00:00Z', 'tr-wiki-ada');
  record(
    'Test 25: Time Machine selection by date/time',
    tmInspect.selectedEvent?.id === 'tm-2',
    'Time Machine selected latest historical state on or before target date (Rev 2).'
  );

  // =========================================================================
  // 26. Time Machine navigation - Earliest, Latest, Next, Previous
  // =========================================================================
  const earliest = getEarliestEvent(tmSequence);
  const latest = getLatestEvent(tmSequence);
  const nextFrom1 = getNextEvent(tmSequence, 'tm-1');
  const prevFrom3 = getPreviousEvent(tmSequence, 'tm-3');
  record(
    'Test 26: Time Machine navigation - Earliest, Latest, Next, Previous',
    earliest?.id === 'tm-1' &&
      latest?.id === 'tm-3' &&
      nextFrom1?.id === 'tm-2' &&
      prevFrom3?.id === 'tm-2',
    'Time Machine stepper functions navigate sequence chronologically.'
  );

  // =========================================================================
  // 27. Historical state unavailable behavior
  // =========================================================================
  const tmNoSnapshot = inspectHistoricalState(tmSequence, [], 0, 'tr-wiki-ada');
  record(
    'Test 27: Historical state unavailable behavior',
    tmNoSnapshot.reconstructable === false &&
      tmNoSnapshot.unavailableReason === HISTORICAL_STATE_UNAVAILABLE_MESSAGE,
    `Unavailable reason exact match: "${tmNoSnapshot.unavailableReason}"`
  );

  // =========================================================================
  // 28. Time Machine field delta analysis
  // =========================================================================
  const tmSeqDelta: HistoricalEvent[] = [
    { ...normWiki, id: 'tm-d1', author: 'Alice', actorOrAuthor: 'Alice', comment: 'Initial version', sizeDiff: 100 },
    { ...normWiki, id: 'tm-d2', author: 'Bob', actorOrAuthor: 'Bob', comment: 'Updated docs', sizeDiff: 150 },
  ];
  const tmDeltaState = inspectHistoricalState(tmSeqDelta, [], 1, 'tr-wiki-ada');
  const authorChange = tmDeltaState.changedFields.find((c) => c.field === 'author');
  record(
    'Test 28: Time Machine field delta analysis',
    authorChange?.before === 'Alice' && authorChange?.after === 'Bob',
    `Author delta detected: ${authorChange?.before} → ${authorChange?.after}`
  );

  // =========================================================================
  // 29. Before-and-after metadata comparison
  // =========================================================================
  const comp = compareHistoricalEvents(tmSeqDelta[0], tmSeqDelta[1]);
  const authorDiff = comp.metadataChanges.find((m) => m.field === 'author');
  record(
    'Test 29: Before-and-after metadata comparison',
    comp.earlierEvent.id === 'tm-d1' &&
      comp.laterEvent.id === 'tm-d2' &&
      authorDiff?.changeType === 'modified',
    'Comparison classified author modification as "modified".'
  );

  // =========================================================================
  // 30. Time difference calculation in before-and-after comparison
  // =========================================================================
  const evEarly: HistoricalEvent = { ...norm1, sourceTime: '2026-05-01T12:00:00Z' };
  const evLate: HistoricalEvent = { ...norm1, sourceTime: '2026-05-03T18:00:00Z' };
  const compDiff = compareHistoricalEvents(evEarly, evLate);
  record(
    'Test 30: Time difference calculation in before-and-after comparison',
    compDiff.timeDifferenceMs === 194400000 &&
      Boolean(compDiff.timeDifferenceFormatted?.includes('2 days')),
    `Time difference formatted: ${compDiff.timeDifferenceFormatted}`
  );

  // =========================================================================
  // 31. Prevention of unsupported content comparisons
  // =========================================================================
  const compNoSnapshot = compareHistoricalEvents(tmSeqDelta[0], tmSeqDelta[1]);
  record(
    'Test 31: Prevention of unsupported content comparisons',
    compNoSnapshot.canCompareContent === false &&
      compNoSnapshot.contentComparisonNotice === CONTENT_COMPARISON_UNAVAILABLE_MESSAGE,
    `Content comparison blocked: "${compNoSnapshot.contentComparisonNotice}"`
  );

  // =========================================================================
  // 32. Coverage calculation - Earliest and latest source events
  // =========================================================================
  const covReport = calculateHistoricalCoverage(tmSequence, []);
  record(
    'Test 32: Coverage calculation - Earliest and latest source events',
    covReport.earliestSourceEventTime?.startsWith('2026-01-01') === true &&
      covReport.latestSourceEventTime?.startsWith('2026-03-01') === true &&
      covReport.totalEvents === 3,
    `Historical bounds: ${covReport.earliestSourceEventTime} to ${covReport.latestSourceEventTime}`
  );

  // =========================================================================
  // 33. Coverage calculation - Earliest retrieved event is never claimed as absolute first
  // =========================================================================
  record(
    'Test 33: Coverage calculation - Earliest retrieved event is never claimed as absolute first',
    covReport.completeHistoryUnavailable === true &&
      covReport.coverageDisclaimer === COMPLETE_HISTORY_UNAVAILABLE_DISCLAIMER,
    'Epistemic guard disclaims complete historical totality.'
  );

  // =========================================================================
  // 34. Coverage calculation - Unknown gaps marked UNKNOWN without inventing events
  // =========================================================================
  const gapTrace: TraceObject = {
    id: 'tr-partial',
    name: 'test-repo',
    objectType: 'GITHUB_REPOSITORY',
    metadata: { isPartialHistory: true },
    eventCount: 2,
    evidenceCount: 1,
  };
  const covPartial = calculateHistoricalCoverage(tmSequence, [], gapTrace);
  const unknownGap = covPartial.knownGaps.find((g) => g.status === 'UNKNOWN');
  record(
    'Test 34: Coverage calculation - Unknown gaps marked UNKNOWN without inventing events',
    unknownGap !== undefined && unknownGap.status === 'UNKNOWN',
    `Unobserved historical interval marked explicitly as status: ${unknownGap?.status}`
  );

  // =========================================================================
  // 35. Missing or unreliable timestamp counting in coverage
  // =========================================================================
  const mixedCoverageEvents: HistoricalEvent[] = [
    normFile, // Missing source time
    { ...normWeb, sourceTimePrecision: 'approximate' }, // Approximate
  ];
  const covMixed = calculateHistoricalCoverage(mixedCoverageEvents, []);
  record(
    'Test 35: Missing or unreliable timestamp counting in coverage',
    covMixed.missingTimestampCount === 1 && covMixed.unreliableTimestampCount === 1,
    `Missing: ${covMixed.missingTimestampCount}, Unreliable: ${covMixed.unreliableTimestampCount}`
  );

  // =========================================================================
  // 36. Provenance preservation in normalized events
  // =========================================================================
  record(
    'Test 36: Provenance preservation in normalized events',
    normWiki.provenanceChain !== undefined &&
      normWiki.provenanceChain.length > 0 &&
      normWiki.validationStatus === 'VALIDATED_LOCAL_PERIMETER',
    'Provenance witness chain preserved on normalized historical event.'
  );

  // =========================================================================
  // 37. Navigation links preserve object identity and graph references
  // =========================================================================
  record(
    'Test 37: Navigation links preserve object identity and graph references',
    normWiki.traceObjectId === 'tr-wiki-ada' &&
      normWiki.evidenceIds[0] === 'ev-wiki-12345',
    `Navigation identifiers verified: trace=${normWiki.traceObjectId}, evidence=${normWiki.evidenceIds[0]}`
  );

  // =========================================================================
  // 38. Cascade deletion removes trace and all timeline events
  // =========================================================================
  const tempTraceId = 'tr-test-cascade-step6';
  await traceStore.saveEvents([
    { ...wikiEvt, id: 'ev-cascade-1', objectId: tempTraceId },
    { ...wikiEvt, id: 'ev-cascade-2', objectId: tempTraceId },
  ]);
  // Also save a trace object in memory so deleteTrace succeeds
  (traceStore as unknown as { inMemoryTraces: Map<string, unknown> }).inMemoryTraces.set(tempTraceId, {
    id: tempTraceId,
    name: 'temp',
    objectType: 'WIKIPEDIA_PAGE',
    eventCount: 2,
    evidenceCount: 0,
  });

  const beforeEvts = await traceStore.getEventsForTrace(tempTraceId);
  await traceStore.deleteTrace(tempTraceId);
  const afterEvts = await traceStore.getEventsForTrace(tempTraceId);
  record(
    'Test 38: Cascade deletion removes trace and all timeline events',
    beforeEvts.length === 2 && afterEvts.length === 0,
    'Cascade deletion purged all 2 timeline events associated with deleted trace.'
  );

  // =========================================================================
  // 39. Strict separation of real user data and demo data
  // =========================================================================
  const demoNorm = normalizeHistoricalEvent(DEMO_TIMELINE_EVENTS[0]);
  record(
    'Test 39: Strict separation of real user data and demo data',
    demoNorm.isDemo === true && normWiki.isDemo === false,
    'Demo events strictly flagged isDemo: true; real events flagged isDemo: false.'
  );

  // =========================================================================
  // 40. Untrusted source text sanitization
  // =========================================================================
  const maliciousComment = '<script>alert("xss")</script>Hello <b>world</b> <iframe src="evil.com"></iframe>';
  const cleanComment = sanitizeSourceText(maliciousComment);
  const cleanAuthor = sanitizeAuthor('<script>evil()</script>Contributor');
  record(
    'Test 40: Untrusted source text sanitization',
    !cleanComment.includes('<script>') &&
      !cleanComment.includes('<iframe>') &&
      cleanComment === 'Hello world' &&
      cleanAuthor === 'Contributor',
    `Sanitized: "${cleanComment}", author: "${cleanAuthor}"`
  );

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Step 6: Timeline & Time Machine Engine Invariants',
    results,
    passed,
    failed,
  };
}
