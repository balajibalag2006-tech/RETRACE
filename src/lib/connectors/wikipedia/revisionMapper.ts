/**
 * RETRACE Wikipedia Revision Mapper
 *
 * Transforms normalized Wikipedia page and revision data into RETRACE core primitives:
 * - TraceObject (WIKIPEDIA_PAGE)
 * - EvidenceItem[] (WIKIPEDIA_REVISION)
 * - TraceEvent[] (lifecycle: 'revision', title: 'REVISION')
 * - Relationship[] (REVISION --EDITED_BY--> AUTHOR)
 *
 * Epistemic Invariants:
 * - EpistemicState is always 'OBSERVED', never 'VERIFIED'.
 * - Historical event time is kept strictly distinct from RETRACE observation time.
 * - Missing author/comment is marked 'UNKNOWN' and never fabricated.
 * - Author graph nodes are only created if an author is explicitly present.
 */

import {
  EvidenceItem,
  Relationship,
  TraceEvent,
  TraceObject,
} from '@/types';
import { NormalizedWikipediaPage } from './types';

export interface MappedWikipediaTrace {
  traceObject: TraceObject;
  evidenceItems: EvidenceItem[];
  timelineEvents: TraceEvent[];
  relationships: Relationship[];
}

/**
 * Maps a normalized Wikipedia page and revisions into RETRACE domain primitives.
 */
export function mapWikipediaPageToTrace(
  page: NormalizedWikipediaPage,
  observedAt: string = new Date().toISOString()
): MappedWikipediaTrace {
  const traceObjectId = `tr-wiki-${page.pageId}`;

  // 1. Create Evidence Items for each revision
  const evidenceItems: EvidenceItem[] = page.revisions.map((rev) => {
    const evidenceId = `ev-wiki-${rev.revisionId}`;
    return {
      id: evidenceId,
      traceObjectId,
      sourceId: 'WIKIPEDIA_PUBLIC',
      sourceName: 'Wikipedia (Public API)',
      capturedAt: observedAt,
      eventTime: rev.timestamp,
      evidenceType: 'WIKIPEDIA_REVISION',
      externalRevisionId: rev.revisionId,
      author: rev.author,
      comment: rev.comment,
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      hash: `sha256:wiki:rev:${rev.revisionId}`,
      hashAlgorithm: 'SHA-256',
      byteSize: rev.byteSize,
      size: rev.byteSize,
      uri: `${page.canonicalUrl}?oldid=${rev.revisionId}`,
      rawPayloadSummary: `Public MediaWiki Revision #${rev.revisionId} on ${rev.timestamp} by ${rev.author}${
        rev.isMinor ? ' [minor edit]' : ''
      }. Summary: "${rev.comment === 'UNKNOWN' ? 'No summary provided' : rev.comment}"`,
      provenanceChain: [
        `Public MediaWiki API (${page.language}.wikipedia.org)`,
        `Page ID: ${page.pageId} (${page.title})`,
        `Revision ID: ${rev.revisionId}`,
        `Historical Source Time: ${rev.timestamp}`,
        `Observed by RETRACE: ${observedAt}`,
      ],
      integrityStatus: 'recorded',
      integrityNotice:
        'RETRACE observed this information from the authorized public Wikipedia source. Content is untrusted external data.',
      isDemo: false,
    };
  });

  // 2. Create Timeline Events for each revision
  const timelineEvents: TraceEvent[] = page.revisions.map((rev) => {
    const eventId = `evt-wiki-${rev.revisionId}`;
    const evidenceId = `ev-wiki-${rev.revisionId}`;

    return {
      id: eventId,
      objectId: traceObjectId,
      lifecycle: 'revision',
      title: 'REVISION',
      description:
        rev.comment !== 'UNKNOWN'
          ? rev.comment
          : 'Public revision recorded with no edit summary.',
      timestamp: rev.timestamp, // Historical timestamp drives chronological order
      historicalTimestamp: rev.timestamp,
      observedAt,
      revisionId: rev.revisionId,
      author: rev.author,
      comment: rev.comment,
      sizeDiff: rev.byteSize,
      sourceId: 'WIKIPEDIA_PUBLIC',
      sourceName: 'Wikipedia (Public API)',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      actorOrOrigin: rev.author !== 'UNKNOWN' ? rev.author : undefined,
      evidenceIds: [evidenceId],
      isDemo: false,
    };
  });

  // Sort timeline events chronologically ascending
  timelineEvents.sort((a, b) => {
    const timeA = new Date(a.timestamp).getTime();
    const timeB = new Date(b.timestamp).getTime();
    if (isNaN(timeA) || isNaN(timeB)) return 0;
    return timeA - timeB;
  });

  // 3. Create Graph Relationships (Section 17)
  const relationships: Relationship[] = [];
  for (const rev of page.revisions) {
    if (rev.author && rev.author !== 'UNKNOWN') {
      relationships.push({
        id: `rel-wiki-author-${rev.revisionId}`,
        sourceNodeId: `evt-wiki-${rev.revisionId}`,
        sourceNodeType: 'event',
        targetNodeId: `author-${encodeURIComponent(rev.author)}`,
        targetNodeType: 'person',
        relationshipType: 'edited_by',
        label: `edited by ${rev.author}`,
        confidence: 0.95,
        verificationStatus: 'observed',
        evidenceId: `ev-wiki-${rev.revisionId}`,
        isDemo: false,
      });
    }
  }

  // 4. Create the core TraceObject
  const traceObject: TraceObject = {
    id: traceObjectId,
    name: page.title,
    objectType: 'WIKIPEDIA_PAGE',
    type: 'url',
    originSourceId: 'WIKIPEDIA_PUBLIC',
    sourceId: 'WIKIPEDIA_PUBLIC',
    epistemicState: 'OBSERVED',
    verificationStatus: 'observed',
    isDemo: false,
    createdAt: 'UNKNOWN', // Epistemic invariant: never claim earliest retrieved revision is creation time
    capturedAt: observedAt,
    firstObservedAt: observedAt,
    lastObservedAt: observedAt,
    canonicalUrl: page.canonicalUrl,
    externalId: page.pageId,
    language: page.language,
    revisionCount: page.totalRevisionsRetrieved,
    earliestRevisionDate: page.earliestRevisionDate,
    latestRevisionDate: page.latestRevisionDate,
    integrityHash: `sha256:wiki:page:${page.pageId}:count:${page.totalRevisionsRetrieved}`,
    eventCount: timelineEvents.length,
    evidenceCount: evidenceItems.length,
    metadata: {
      namespace: page.namespace,
      hasMoreRevisions: page.hasMoreRevisions,
      earliestRevisionFound: page.earliestRevisionDate,
      latestRevisionRetrieved: page.latestRevisionDate,
      totalRevisionsRetrieved: page.totalRevisionsRetrieved,
      retrievalNotice: 'Showing up to 100 retrieved revisions from public MediaWiki API.',
    },
    events: timelineEvents,
    evidence: evidenceItems,
  };

  return {
    traceObject,
    evidenceItems,
    timelineEvents,
    relationships,
  };
}
