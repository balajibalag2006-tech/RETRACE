/**
 * RETRACE Wikipedia Connector Invariant Verification Suite (Step 2)
 *
 * Verifies all 20 required security, epistemic, and connector invariants:
 * 1. Non-Wikipedia URL rejected
 * 2. javascript URL rejected
 * 3. localhost rejected
 * 4. private IP rejected
 * 5. Wikipedia URL accepted
 * 6. Permission denied prevents network request
 * 7. Permission granted allows connector execution
 * 8. Malformed API response rejected safely
 * 9. External HTML is not executed / sanitized
 * 10. Unknown metadata remains UNKNOWN
 * 11. Wikipedia revision becomes OBSERVED evidence
 * 12. Revision becomes timeline event
 * 13. Historical timestamp differs from ingestion timestamp
 * 14. Pagination stops at configured maximum
 * 15. Duplicate page trace handled safely
 * 16. Trace deletion cascades
 * 17. Audit events created
 * 18. No secrets appear in audit log
 * 19. Demo data never mixes with real Wikipedia data
 * 20. OBSERVED never automatically becomes VERIFIED
 */

import {
  validateWikipediaUrl,
  sanitizeText,
  normalizeRevision,
  normalizePage,
  mapWikipediaPageToTrace,
  ingestWikipediaPage,
  MediaWikiPageRaw,
} from '../../connectors/wikipedia';
import { permissionEngine } from '../permissionEngine';
import { auditLog } from '../auditLog';
import { traceStore } from '../../storage/traceStore';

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

export async function runAllWikipediaConnectorTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  // Helper
  const record = (testName: string, passed: boolean, message?: string) => {
    results.push({ testName, passed, message });
  };

  // Mock global fetch for unit test predictability
  const originalFetch = global.fetch;

  try {
    // ----------------------------------------------------
    // INVARIANT 1: Non-Wikipedia URL rejected
    // ----------------------------------------------------
    const nonWiki = validateWikipediaUrl('https://example.com/wiki/Article');
    const nonWiki2 = validateWikipediaUrl('https://attacker-wikipedia.org/wiki/Phish');
    record(
      'Invariant 1: Non-Wikipedia URL rejected',
      !nonWiki.valid && !nonWiki2.valid && nonWiki.blockedType === 'domain_not_allowed',
      'Non-Wikipedia domains correctly rejected by domain boundary.'
    );

    // ----------------------------------------------------
    // INVARIANT 2: javascript URL rejected
    // ----------------------------------------------------
    const jsUrl = validateWikipediaUrl('javascript:alert(1)');
    record(
      'Invariant 2: javascript URL rejected',
      !jsUrl.valid && jsUrl.blockedType === 'protocol',
      'Protocol validator blocked javascript: scheme.'
    );

    // ----------------------------------------------------
    // INVARIANT 3: localhost rejected
    // ----------------------------------------------------
    const localhostUrl = validateWikipediaUrl('https://localhost/wiki/Artificial_intelligence');
    const loopbackUrl = validateWikipediaUrl('https://127.0.0.1/wiki/Artificial_intelligence');
    record(
      'Invariant 3: localhost and loopback rejected',
      !localhostUrl.valid && !loopbackUrl.valid,
      'Localhost and loopback access blocked by SSRF filter.'
    );

    // ----------------------------------------------------
    // INVARIANT 4: private IP rejected
    // ----------------------------------------------------
    const privateIp1 = validateWikipediaUrl('https://192.168.1.100/wiki/Test');
    const privateIp2 = validateWikipediaUrl('https://10.0.0.5/wiki/Test');
    record(
      'Invariant 4: RFC 1918 private IP addresses rejected',
      !privateIp1.valid && !privateIp2.valid,
      'Private network IP ranges rejected.'
    );

    // ----------------------------------------------------
    // INVARIANT 5: Wikipedia URL accepted
    // ----------------------------------------------------
    const wikiUrl = validateWikipediaUrl('https://en.wikipedia.org/wiki/Artificial_intelligence');
    const wikiUrlPhp = validateWikipediaUrl('https://fr.wikipedia.org/w/index.php?title=Intelligence_artificielle');
    record(
      'Invariant 5: Valid Wikipedia URLs accepted and canonicalized',
      wikiUrl.valid &&
        wikiUrl.info?.title === 'Artificial intelligence' &&
        wikiUrl.info?.language === 'en' &&
        wikiUrlPhp.valid &&
        wikiUrlPhp.info?.language === 'fr',
      'Wikipedia URLs canonicalized safely with language and article titles.'
    );

    // ----------------------------------------------------
    // INVARIANT 6: Permission denied prevents network request
    // ----------------------------------------------------
    permissionEngine.revokeAuthorization('src-wikipedia');
    let fetchCalled = false;
    global.fetch = async () => {
      fetchCalled = true;
      throw new Error('Network should not be called!');
    };

    const deniedIngest = await ingestWikipediaPage('https://en.wikipedia.org/wiki/Artificial_intelligence');
    record(
      'Invariant 6: Permission denied prevents network request',
      !deniedIngest.success &&
        deniedIngest.errorCode === 'PERMISSION_DENIED' &&
        fetchCalled === false,
      'Permission engine blocked network call when permission was not granted.'
    );

    // ----------------------------------------------------
    // INVARIANT 7: Permission granted allows connector execution
    // ----------------------------------------------------
    permissionEngine.grantAuthorization(
      'src-wikipedia',
      ['wiki:read_metadata', 'wiki:read_revisions'],
      'Unit test authorization'
    );
    let accessVerified = false;
    try {
      permissionEngine.verifyAccess('src-wikipedia', 'wiki:read_metadata');
      permissionEngine.verifyAccess('src-wikipedia', 'wiki:read_revisions');
      accessVerified = true;
    } catch {
      accessVerified = false;
    }
    record(
      'Invariant 7: Permission granted allows connector execution',
      accessVerified,
      'Explicitly granted permission authorizes execution scopes.'
    );

    // ----------------------------------------------------
    // INVARIANT 8: Malformed API response rejected safely
    // ----------------------------------------------------
    global.fetch = async () => {
      return new Response('Not valid JSON at all <xml>', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      });
    };
    const malformedIngest = await ingestWikipediaPage('https://en.wikipedia.org/wiki/Artificial_intelligence');
    record(
      'Invariant 8: Malformed API response rejected safely',
      !malformedIngest.success && malformedIngest.errorCode === 'MALFORMED_RESPONSE',
      'Non-JSON response safely handled with MALFORMED_RESPONSE error code.'
    );

    // ----------------------------------------------------
    // INVARIANT 9: External HTML is not executed / sanitized
    // ----------------------------------------------------
    const dirtyHtml = '<script>alert("xss")</script><p>Clean <b>text</b></p>';
    const cleaned = sanitizeText(dirtyHtml);
    record(
      'Invariant 9: External HTML and scripts stripped during normalization',
      !cleaned.includes('<script>') && !cleaned.includes('</script>') && !cleaned.includes('<p>') && cleaned === 'Clean text',
      'HTML and script tags sanitized from external input.'
    );

    // ----------------------------------------------------
    // INVARIANT 10: Unknown metadata remains UNKNOWN
    // ----------------------------------------------------
    const normalizedMissing = normalizeRevision(
      {
        revid: 12345,
        timestamp: '2020-01-01T00:00:00Z',
        user: undefined,
        comment: undefined,
      },
      '2026-10-01T22:00:00Z'
    );
    record(
      'Invariant 10: Unknown metadata remains UNKNOWN (never fabricated)',
      normalizedMissing.author === 'UNKNOWN' && normalizedMissing.comment === 'UNKNOWN',
      'Missing author and comment mapped strictly to UNKNOWN.'
    );

    // Setup Mock Wikipedia MediaWiki API response for remaining tests
    const mockRawPage: MediaWikiPageRaw = {
      pageid: 1164,
      ns: 0,
      title: 'Artificial intelligence',
      canonicalurl: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
      revisions: [
        {
          revid: 1002,
          timestamp: '2018-05-10T12:00:00Z',
          user: 'PioneerEditor',
          comment: 'Initial article structure',
          size: 45000,
        },
        {
          revid: 1001,
          timestamp: '2015-01-01T00:00:00Z',
          user: 'OriginEditor',
          comment: 'Historical foundation edit',
          size: 30000,
        },
      ],
    };

    const observedAtTime = '2026-10-01T22:31:00Z';
    const normPage = normalizePage(mockRawPage, 'en', false, observedAtTime);
    const mappedTrace = mapWikipediaPageToTrace(normPage, observedAtTime);

    // ----------------------------------------------------
    // INVARIANT 11: Wikipedia revision becomes OBSERVED evidence
    // ----------------------------------------------------
    const evItem = mappedTrace.evidenceItems[0];
    record(
      'Invariant 11: Wikipedia revision becomes OBSERVED evidence',
      evItem.evidenceType === 'WIKIPEDIA_REVISION' &&
        evItem.epistemicState === 'OBSERVED' &&
        evItem.verificationStatus === 'observed' &&
        evItem.sourceId === 'WIKIPEDIA_PUBLIC',
      'Revision mapped to EvidenceItem with epistemicState OBSERVED.'
    );

    // ----------------------------------------------------
    // INVARIANT 12: Revision becomes timeline event
    // ----------------------------------------------------
    const timelineEvt = mappedTrace.timelineEvents[0];
    record(
      'Invariant 12: Revision becomes timeline event',
      timelineEvt.lifecycle === 'revision' &&
        timelineEvt.title === 'REVISION' &&
        timelineEvt.evidenceIds.length > 0 &&
        timelineEvt.objectId === mappedTrace.traceObject.id,
      'Revision mapped to chronological TraceEvent linked to evidence.'
    );

    // ----------------------------------------------------
    // INVARIANT 13: Historical timestamp differs from ingestion timestamp
    // ----------------------------------------------------
    const isHistoricalDistinct =
      Boolean(timelineEvt.historicalTimestamp) &&
      (timelineEvt.historicalTimestamp as string) !== (timelineEvt.observedAt as string);
    record(
      'Invariant 13: Historical timestamp differs from ingestion timestamp',
      timelineEvt.historicalTimestamp === '2015-01-01T00:00:00Z' &&
        timelineEvt.observedAt === '2026-10-01T22:31:00Z' &&
        isHistoricalDistinct,
      'Source historical event time is preserved and distinguished from observation time.'
    );

    // ----------------------------------------------------
    // INVARIANT 14: Pagination stops at configured maximum
    // ----------------------------------------------------
    // Mock paginated MediaWiki API responses
    let pageCalls = 0;
    global.fetch = async (url: RequestInfo | URL) => {
      pageCalls++;
      const urlStr = url.toString();
      const hasContinue = !urlStr.includes('rvcontinue=page2');

      return new Response(
        JSON.stringify({
          batchcomplete: !hasContinue,
          continue: hasContinue ? { rvcontinue: 'page2', continue: '||' } : undefined,
          query: {
            pages: {
              '1164': {
                pageid: 1164,
                ns: 0,
                title: 'Artificial intelligence',
                canonicalurl: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
                revisions: [
                  {
                    revid: pageCalls * 10,
                    timestamp: '2020-01-01T00:00:00Z',
                    user: `Editor${pageCalls}`,
                    comment: `Edit ${pageCalls}`,
                  },
                ],
              },
            },
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    };

    const paginatedResult = await ingestWikipediaPage('https://en.wikipedia.org/wiki/Artificial_intelligence', {
      maxRevisions: 1, // Cap at 1 revision
    });

    record(
      'Invariant 14: Pagination stops at configured maximum',
      paginatedResult.success === true &&
        paginatedResult.events?.length === 1 &&
        pageCalls === 1,
      'Ingestion stopped immediately when maxRevisions (1) was reached.'
    );

    // ----------------------------------------------------
    // INVARIANT 15: Duplicate page trace handled safely
    // ----------------------------------------------------
    // Ingest again with the same page
    const duplicateResult = await ingestWikipediaPage('https://en.wikipedia.org/wiki/Artificial_intelligence', {
      maxRevisions: 1,
    });
    record(
      'Invariant 15: Duplicate page trace handled safely',
      duplicateResult.success === true && duplicateResult.trace?.id === paginatedResult.trace?.id,
      'Duplicate page ingest safely updates without storage corruption.'
    );

    // ----------------------------------------------------
    // INVARIANT 16: Trace deletion cascades
    // ----------------------------------------------------
    const traceId = duplicateResult.trace!.id;
    const initialEvidence = await traceStore.getEvidenceForTrace(traceId);
    const initialEvents = await traceStore.getEventsForTrace(traceId);
    const hasLinkedBefore = initialEvidence.length > 0 && initialEvents.length > 0;

    await traceStore.deleteTrace(traceId);
    const postEvidence = await traceStore.getEvidenceForTrace(traceId);
    const postEvents = await traceStore.getEventsForTrace(traceId);
    const postTrace = await traceStore.getTraceById(traceId);

    record(
      'Invariant 16: Trace deletion cascades to linked evidence and events',
      hasLinkedBefore && postTrace === null && postEvidence.length === 0 && postEvents.length === 0,
      'Deleting Wikipedia trace purged all linked evidence and timeline events.'
    );

    // ----------------------------------------------------
    // INVARIANT 17: Audit events created
    // ----------------------------------------------------
    const recentAudit = auditLog.getRecentEvents(50);
    const hasStarted = recentAudit.some((e) => e.action === 'wikipedia_trace_started');
    const hasIngested = recentAudit.some((e) => e.action === 'wikipedia_revision_ingested');
    const hasCompleted = recentAudit.some((e) => e.action === 'wikipedia_trace_completed');

    record(
      'Invariant 17: Audit events created for Wikipedia trace lifecycle',
      hasStarted && hasIngested && hasCompleted,
      'Audit log recorded trace_started, revision_ingested, and trace_completed.'
    );

    // ----------------------------------------------------
    // INVARIANT 18: No secrets appear in audit log
    // ----------------------------------------------------
    const secretKeywords = ['bearer', 'token', 'secret', 'password', 'cookie'];
    const auditJson = JSON.stringify(recentAudit).toLowerCase();
    const hasSecretLeak = secretKeywords.some((kw) => auditJson.includes(`"${kw}"`) || auditJson.includes(`'${kw}'`));

    record(
      'Invariant 18: No secrets or credentials appear in audit log',
      !hasSecretLeak,
      'Sanitized audit trail contains zero credentials or tokens.'
    );

    // ----------------------------------------------------
    // INVARIANT 19: Demo data never mixes with real Wikipedia data
    // ----------------------------------------------------
    const wikiTraceInStore = mappedTrace.traceObject;
    await traceStore.saveWikipediaTraceBundle({
      trace: wikiTraceInStore,
      evidence: mappedTrace.evidenceItems,
      events: mappedTrace.timelineEvents,
    });
    const refreshedTraces = await traceStore.getAllTraces();
    const realWikiTrace = refreshedTraces.find((t) => t.id === wikiTraceInStore.id);

    record(
      'Invariant 19: Demo data never mixes with real Wikipedia data',
      realWikiTrace !== undefined && realWikiTrace.isDemo === false,
      'Real Wikipedia data stored with isDemo=false in real partition.'
    );

    // ----------------------------------------------------
    // INVARIANT 20: OBSERVED never automatically becomes VERIFIED
    // ----------------------------------------------------
    record(
      'Invariant 20: OBSERVED never automatically becomes VERIFIED',
      realWikiTrace?.epistemicState === 'OBSERVED' &&
        realWikiTrace?.verificationStatus === 'observed' &&
        mappedTrace.evidenceItems.every((e) => e.epistemicState === 'OBSERVED'),
      'External Wikipedia data is classified strictly as OBSERVED.'
    );
  } finally {
    // Restore global fetch
    global.fetch = originalFetch;
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Wikipedia Connector Invariants',
    results,
    passed,
    failed,
  };
}
