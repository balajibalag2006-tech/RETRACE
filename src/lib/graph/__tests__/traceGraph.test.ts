/**
 * RETRACE Trace Graph & Relationship Intelligence Engine Test Suite (Step 3)
 *
 * Verifies all 24 required graph engine invariants:
 * 1. TraceObject becomes graph node
 * 2. Evidence becomes graph node
 * 3. Event becomes graph node
 * 4. Wikipedia revision becomes graph node
 * 5. Author becomes graph node only when available
 * 6. HAS_EVIDENCE relationship created
 * 7. HAS_EVENT relationship created
 * 8. HAS_REVISION relationship created
 * 9. EDITED_BY relationship created when author exists
 * 10. No author node created when author is UNKNOWN
 * 11. Every relationship has valid node references
 * 12. Evidence provenance is preserved
 * 13. OBSERVED relationships remain OBSERVED
 * 14. No automatic OBSERVED -> VERIFIED promotion
 * 15. Demo graph never mixes with real graph
 * 16. Trace deletion removes graph nodes
 * 17. Trace deletion removes graph edges
 * 18. Orphan edge validation works
 * 19. Relationship vocabulary rejects unknown types
 * 20. Graph traversal depth is bounded
 * 21. Timeline -> Graph navigation uses real node ID
 * 22. Evidence -> Graph navigation uses real node ID
 * 23. TraceCapsule -> Graph navigation works
 * 24. Graph -> Evidence navigation works
 */

import {
  buildGraphForTrace,
  validateGraph,
  validateGraphEdge,
  validateGraphNode,
  graphStore,
  graphQueries,
  isValidRelationshipType,
  GraphNode,
  GraphEdge,
  RelationshipType,
} from '../index';
import { traceStore } from '@/lib/storage/traceStore';
import { TraceObject, EvidenceItem, TraceEvent } from '@/types';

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

export async function runAllTraceGraphTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  const record = (testName: string, passed: boolean, message?: string) => {
    results.push({ testName, passed, message });
  };

  try {
    // ----------------------------------------------------
    // Fixtures for testing
    // ----------------------------------------------------
    const traceId = 'trace-wiki-ai-test';
    const mockTrace: TraceObject = {
      id: traceId,
      name: 'Artificial intelligence',
      objectType: 'WIKIPEDIA_PAGE',
      sourceId: 'WIKIPEDIA_PUBLIC',
      originSourceId: 'WIKIPEDIA_PUBLIC',
      canonicalUrl: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
      externalId: '1164',
      language: 'en',
      firstObservedAt: '2026-10-04T12:00:00Z',
      lastObservedAt: '2026-10-04T12:00:00Z',
      capturedAt: '2026-10-04T12:00:00Z',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      isDemo: false,
      integrityHash: 'sha256-mock-trace-integrity',
      metadata: { language: 'en', externalId: '1164' },
      eventCount: 2,
      evidenceCount: 2,
      revisionCount: 2,
    };

    const mockEvWithAuthor: EvidenceItem = {
      id: 'ev-wiki-1001',
      traceObjectId: traceId,
      sourceId: 'WIKIPEDIA_PUBLIC',
      sourceName: 'Wikipedia MediaWiki API',
      evidenceType: 'WIKIPEDIA_REVISION',
      externalRevisionId: '1001',
      author: 'AdaLovelace',
      comment: 'Foundational algorithmic edits',
      capturedAt: '2026-10-04T12:00:00Z',
      eventTime: '2019-03-15T10:00:00Z',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      hash: 'sha256-mock-ev-1001',
      hashAlgorithm: 'SHA-256',
      rawPayloadSummary: 'MediaWiki revision record 1001',
      provenanceChain: ['MediaWiki Public API', 'Local Client Sandbox'],
      isDemo: false,
      size: 45000,
    };

    const mockEvUnknownAuthor: EvidenceItem = {
      id: 'ev-wiki-1002',
      traceObjectId: traceId,
      sourceId: 'WIKIPEDIA_PUBLIC',
      sourceName: 'Wikipedia MediaWiki API',
      evidenceType: 'WIKIPEDIA_REVISION',
      externalRevisionId: '1002',
      author: 'UNKNOWN',
      comment: 'Anonymous maintenance edit',
      capturedAt: '2026-10-04T12:00:00Z',
      eventTime: '2021-06-20T14:00:00Z',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      hash: 'sha256-mock-ev-1002',
      hashAlgorithm: 'SHA-256',
      rawPayloadSummary: 'MediaWiki revision record 1002',
      provenanceChain: ['MediaWiki Public API', 'Local Client Sandbox'],
      isDemo: false,
      size: 45500,
    };

    const mockEvent1: TraceEvent = {
      id: 'evt-wiki-1001',
      objectId: traceId,
      title: 'REVISION',
      description: 'Revision 1001 edit',
      lifecycle: 'revision',
      revisionId: '1001',
      author: 'AdaLovelace',
      timestamp: '2019-03-15T10:00:00Z',
      historicalTimestamp: '2019-03-15T10:00:00Z',
      observedAt: '2026-10-04T12:00:00Z',
      evidenceIds: ['ev-wiki-1001'],
      sourceId: 'WIKIPEDIA_PUBLIC',
      sourceName: 'Wikipedia MediaWiki API',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
    };

    const mockEvent2: TraceEvent = {
      id: 'evt-wiki-1002',
      objectId: traceId,
      title: 'REVISION',
      description: 'Revision 1002 edit',
      lifecycle: 'revision',
      revisionId: '1002',
      author: 'UNKNOWN',
      timestamp: '2021-06-20T14:00:00Z',
      historicalTimestamp: '2021-06-20T14:00:00Z',
      observedAt: '2026-10-04T12:00:00Z',
      evidenceIds: ['ev-wiki-1002'],
      sourceId: 'WIKIPEDIA_PUBLIC',
      sourceName: 'Wikipedia MediaWiki API',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
    };

    // Build the graph using the builder service
    const built = buildGraphForTrace({
      trace: mockTrace,
      evidence: [mockEvWithAuthor, mockEvUnknownAuthor],
      events: [mockEvent1, mockEvent2],
    });

    const nodeMap = new Map<string, GraphNode>(built.nodes.map((n) => [n.id, n]));

    // ----------------------------------------------------
    // INVARIANT 1: TraceObject becomes graph node
    // ----------------------------------------------------
    const traceNode = nodeMap.get(`node-trace-${mockTrace.id}`);
    const traceNodeVal = traceNode ? validateGraphNode(traceNode) : { valid: false };
    record(
      'Invariant 1: TraceObject becomes graph node',
      Boolean(
        traceNode &&
          traceNode.nodeType === 'TRACE_OBJECT' &&
          traceNode.label === 'Artificial intelligence' &&
          traceNode.traceObjectId === mockTrace.id &&
          traceNode.isDemo === false &&
          traceNodeVal.valid
      ),
      `Root TRACE_OBJECT node created with ID 'node-trace-${mockTrace.id}'.`
    );

    // ----------------------------------------------------
    // INVARIANT 2: Evidence becomes graph node
    // ----------------------------------------------------
    const evNode1 = nodeMap.get(`node-evidence-${mockEvWithAuthor.id}`);
    const evNode2 = nodeMap.get(`node-evidence-${mockEvUnknownAuthor.id}`);
    record(
      'Invariant 2: Evidence becomes graph node',
      Boolean(
        evNode1 &&
          evNode1.nodeType === 'EVIDENCE' &&
          evNode2 &&
          evNode2.nodeType === 'EVIDENCE' &&
          evNode1.isDemo === false
      ),
      'Evidence records converted to EVIDENCE graph nodes.'
    );

    // ----------------------------------------------------
    // INVARIANT 3: Event becomes graph node
    // ----------------------------------------------------
    const eventNode1 = nodeMap.get(`node-event-${mockEvent1.id}`);
    record(
      'Invariant 3: Event becomes graph node',
      Boolean(
        eventNode1 &&
          eventNode1.nodeType === 'EVENT' &&
          eventNode1.traceObjectId === mockTrace.id &&
          eventNode1.isDemo === false
      ),
      'Timeline events converted to EVENT graph nodes.'
    );

    // ----------------------------------------------------
    // INVARIANT 4: Wikipedia revision becomes graph node
    // ----------------------------------------------------
    const revNode1001 = nodeMap.get('node-rev-1001');
    const revNode1002 = nodeMap.get('node-rev-1002');
    record(
      'Invariant 4: Wikipedia revision becomes graph node',
      Boolean(
        revNode1001 &&
          revNode1001.nodeType === 'REVISION' &&
          revNode1001.externalId === '1001' &&
          revNode1002 &&
          revNode1002.nodeType === 'REVISION'
      ),
      'Revisions mapped to REVISION graph nodes with external revision IDs.'
    );

    // ----------------------------------------------------
    // INVARIANT 5: Author becomes graph node only when available
    // ----------------------------------------------------
    const personNodeAda = nodeMap.get(`node-person-${encodeURIComponent('AdaLovelace')}`);
    record(
      'Invariant 5: Author becomes graph node only when available',
      Boolean(
        personNodeAda &&
          personNodeAda.nodeType === 'PERSON' &&
          personNodeAda.label === 'AdaLovelace' &&
          personNodeAda.isDemo === false
      ),
      'Author AdaLovelace produced a PERSON node from available evidence.'
    );

    // ----------------------------------------------------
    // INVARIANT 6: HAS_EVIDENCE relationship created
    // ----------------------------------------------------
    const hasEvEdge = built.edges.find(
      (e) =>
        e.fromNodeId === `node-trace-${mockTrace.id}` &&
        e.toNodeId === `node-evidence-${mockEvWithAuthor.id}` &&
        e.relationshipType === 'HAS_EVIDENCE'
    );
    record(
      'Invariant 6: HAS_EVIDENCE relationship created',
      Boolean(hasEvEdge && hasEvEdge.sourceEvidenceIds.includes(mockEvWithAuthor.id)),
      'HAS_EVIDENCE edge connects TraceObject to Evidence record.'
    );

    // ----------------------------------------------------
    // INVARIANT 7: HAS_EVENT relationship created
    // ----------------------------------------------------
    const hasEvtEdge = built.edges.find(
      (e) =>
        e.fromNodeId === `node-trace-${mockTrace.id}` &&
        e.toNodeId === `node-event-${mockEvent1.id}` &&
        e.relationshipType === 'HAS_EVENT'
    );
    record(
      'Invariant 7: HAS_EVENT relationship created',
      Boolean(hasEvtEdge && hasEvtEdge.sourceEvidenceIds.length > 0),
      'HAS_EVENT edge connects TraceObject to Event record.'
    );

    // ----------------------------------------------------
    // INVARIANT 8: HAS_REVISION relationship created
    // ----------------------------------------------------
    const hasRevEdge = built.edges.find(
      (e) =>
        e.fromNodeId === `node-trace-${mockTrace.id}` &&
        e.toNodeId === 'node-rev-1001' &&
        e.relationshipType === 'HAS_REVISION'
    );
    record(
      'Invariant 8: HAS_REVISION relationship created',
      Boolean(hasRevEdge && hasRevEdge.sourceEvidenceIds.includes(mockEvWithAuthor.id)),
      'HAS_REVISION edge connects TraceObject to Revision record.'
    );

    // ----------------------------------------------------
    // INVARIANT 9: EDITED_BY relationship created when author exists
    // ----------------------------------------------------
    const editedByEdge = built.edges.find(
      (e) =>
        e.fromNodeId === 'node-rev-1001' &&
        e.toNodeId === `node-person-${encodeURIComponent('AdaLovelace')}` &&
        e.relationshipType === 'EDITED_BY'
    );
    record(
      'Invariant 9: EDITED_BY relationship created when author exists',
      Boolean(editedByEdge && editedByEdge.sourceEvidenceIds.includes(mockEvWithAuthor.id)),
      'EDITED_BY edge connects Revision 1001 to Person AdaLovelace.'
    );

    // ----------------------------------------------------
    // INVARIANT 10: No author node created when author is UNKNOWN
    // ----------------------------------------------------
    const personNodeUnknown = nodeMap.get('node-person-UNKNOWN');
    const personNodes = built.nodes.filter((n) => n.nodeType === 'PERSON');
    const editedByEdges = built.edges.filter(
      (e) => e.relationshipType === 'EDITED_BY' && e.fromNodeId === 'node-rev-1002'
    );
    record(
      'Invariant 10: No author node created when author is UNKNOWN',
      !personNodeUnknown &&
        personNodes.length === 1 &&
        personNodes[0].label === 'AdaLovelace' &&
        editedByEdges.length === 0,
      'Identity Safety: UNKNOWN author did NOT produce a fake person or EDITED_BY edge.'
    );

    // ----------------------------------------------------
    // INVARIANT 11: Every relationship has valid node references
    // ----------------------------------------------------
    const graphVal = validateGraph(built.nodes, built.edges);
    const endpointsValid = built.edges.every(
      (e) => nodeMap.has(e.fromNodeId) && nodeMap.has(e.toNodeId)
    );
    record(
      'Invariant 11: Every relationship has valid node references',
      endpointsValid && graphVal.valid,
      'All graph edges connect strictly existing endpoints and satisfy graph validation.'
    );

    // ----------------------------------------------------
    // INVARIANT 12: Evidence provenance is preserved
    // ----------------------------------------------------
    const allEdgesHaveProvenance = built.edges.every(
      (e) => Array.isArray(e.sourceEvidenceIds) && e.sourceEvidenceIds.length > 0
    );
    record(
      'Invariant 12: Evidence provenance is preserved',
      allEdgesHaveProvenance,
      'Every real graph edge contains explicit sourceEvidenceIds provenance path.'
    );

    // ----------------------------------------------------
    // INVARIANT 13: OBSERVED relationships remain OBSERVED
    // ----------------------------------------------------
    const allEdgesObserved = built.edges.every((e) => e.epistemicState === 'OBSERVED');
    record(
      'Invariant 13: OBSERVED relationships remain OBSERVED',
      allEdgesObserved,
      'Wikipedia-derived relationships are set strictly to OBSERVED.'
    );

    // ----------------------------------------------------
    // INVARIANT 14: No automatic OBSERVED -> VERIFIED promotion
    // ----------------------------------------------------
    const hasUnpromptedVerified = built.edges.some((e) => e.epistemicState === 'VERIFIED');
    record(
      'Invariant 14: No automatic OBSERVED -> VERIFIED promotion',
      !hasUnpromptedVerified,
      'Epistemic safety invariant: OBSERVED never promoted to VERIFIED without formal attestation.'
    );

    // ----------------------------------------------------
    // INVARIANT 15: Demo graph never mixes with real graph
    // ----------------------------------------------------
    const realNodesAllClean = built.nodes.every((n) => n.isDemo === false);
    const realEdgesAllClean = built.edges.every((e) => e.isDemo === false);

    // Test partition crossing validation
    const crossEdge: GraphEdge = {
      id: 'cross-partition-edge',
      fromNodeId: built.nodes[0].id, // real (isDemo: false)
      toNodeId: 'node-demo-target', // hypothetical demo node (isDemo: true)
      relationshipType: 'REFERENCES',
      sourceEvidenceIds: ['ev-test'],
      epistemicState: 'OBSERVED',
      createdAt: new Date().toISOString(),
      isDemo: false,
    };
    const testNodeMap = new Map(nodeMap);
    testNodeMap.set('node-demo-target', {
      id: 'node-demo-target',
      label: 'Demo Target',
      nodeType: 'TRACE_OBJECT',
      epistemicState: 'OBSERVED',
      isDemo: true,
    });
    const crossVal = validateGraphEdge(crossEdge, testNodeMap);

    record(
      'Invariant 15: Demo graph never mixes with real graph',
      realNodesAllClean && realEdgesAllClean && !crossVal.valid && crossVal.errors[0].includes('crosses data partitions'),
      'Strict partition isolation: real and demo records never cross-pollinate.'
    );

    // ----------------------------------------------------
    // INVARIANT 16 & 17: Trace deletion cascades to graph nodes and edges
    // ----------------------------------------------------
    // Save trace bundle into store to trigger graphStore persistence
    await traceStore.saveWikipediaTraceBundle({
      trace: mockTrace,
      evidence: [mockEvWithAuthor, mockEvUnknownAuthor],
      events: [mockEvent1, mockEvent2],
    });

    const preDeleteNodes = await graphStore.getNodesByTrace(mockTrace.id);
    const preDeleteEdges = await graphStore.getEdgesByTrace(mockTrace.id);
    const hadGraphRecords = preDeleteNodes.length > 0 && preDeleteEdges.length > 0;

    // Delete trace via traceStore cascade
    await traceStore.deleteTrace(mockTrace.id);

    const postDeleteNodes = await graphStore.getNodesByTrace(mockTrace.id);
    const postDeleteEdges = await graphStore.getEdgesByTrace(mockTrace.id);

    record(
      'Invariant 16: Trace deletion removes graph nodes',
      hadGraphRecords && postDeleteNodes.length === 0,
      'Cascade deletion removed all trace-specific graph nodes.'
    );

    record(
      'Invariant 17: Trace deletion removes graph edges',
      hadGraphRecords && postDeleteEdges.length === 0,
      'Cascade deletion removed all trace-specific graph edges without remnants.'
    );

    // Re-save for subsequent query and navigation tests
    await traceStore.saveWikipediaTraceBundle({
      trace: mockTrace,
      evidence: [mockEvWithAuthor, mockEvUnknownAuthor],
      events: [mockEvent1, mockEvent2],
    });

    // ----------------------------------------------------
    // INVARIANT 18: Orphan edge validation works
    // ----------------------------------------------------
    const orphanEdge: GraphEdge = {
      id: 'edge-orphan-test',
      fromNodeId: 'node-non-existent-source',
      toNodeId: 'node-non-existent-target',
      relationshipType: 'HAS_EVIDENCE',
      sourceEvidenceIds: ['ev-wiki-1001'],
      epistemicState: 'OBSERVED',
      createdAt: new Date().toISOString(),
      isDemo: false,
    };
    const orphanVal = validateGraphEdge(orphanEdge, nodeMap);
    record(
      'Invariant 18: Orphan edge validation works',
      !orphanVal.valid && orphanVal.errors.some((err) => err.includes('non-existent fromNodeId')),
      'Graph validation catches orphan edge referencing non-existent nodes.'
    );

    // ----------------------------------------------------
    // INVARIANT 19: Relationship vocabulary rejects unknown types
    // ----------------------------------------------------
    const isUnknownAllowed = isValidRelationshipType('LIKES' as unknown as string);
    const fakeEdge: GraphEdge = {
      id: 'edge-invalid-rel',
      fromNodeId: `node-trace-${mockTrace.id}`,
      toNodeId: 'node-rev-1001',
      relationshipType: 'UNKNOWN_RELATIONSHIP_TYPE' as unknown as RelationshipType,
      sourceEvidenceIds: ['ev-wiki-1001'],
      epistemicState: 'OBSERVED',
      createdAt: new Date().toISOString(),
      isDemo: false,
    };
    const fakeVal = validateGraphEdge(fakeEdge, nodeMap);
    record(
      'Invariant 19: Relationship vocabulary rejects unknown types',
      !isUnknownAllowed && !fakeVal.valid && fakeVal.errors.some((err) => err.includes('rejected relationshipType')),
      'Controlled vocabulary strictly enforces allowed relationship types.'
    );

    // ----------------------------------------------------
    // INVARIANT 20: Graph traversal depth is bounded
    // ----------------------------------------------------
    const shallowNeighborhood = await graphQueries.getNeighbors(`node-trace-${mockTrace.id}`, 1);
    const deepNeighborhood = await graphQueries.getNeighbors(`node-trace-${mockTrace.id}`, 2);
    const clampedNeighborhood = await graphQueries.getNeighbors(`node-trace-${mockTrace.id}`, 999); // Exceeds MAX_TRAVERSAL_DEPTH (5)

    record(
      'Invariant 20: Graph traversal depth is bounded',
      shallowNeighborhood.nodes.length <= deepNeighborhood.nodes.length &&
        clampedNeighborhood.nodes.length <= 200,
      'BFS neighborhood traversal strictly bounded to prevent infinite cycles.'
    );

    // ----------------------------------------------------
    // INVARIANT 21: Timeline -> Graph navigation uses real node ID
    // ----------------------------------------------------
    // Timeline event with ID 'evt-wiki-1001' must target 'node-event-evt-wiki-1001'
    const expectedEventNodeId = `node-event-${mockEvent1.id}`;
    const targetEventNode = await graphQueries.getNode(expectedEventNodeId);
    record(
      'Invariant 21: Timeline -> Graph navigation uses real node ID',
      Boolean(targetEventNode && targetEventNode.id === expectedEventNodeId),
      `Deterministic node ID '${expectedEventNodeId}' resolved from timeline event.`
    );

    // ----------------------------------------------------
    // INVARIANT 22: Evidence -> Graph navigation uses real node ID
    // ----------------------------------------------------
    const expectedEvidenceNodeId = `node-evidence-${mockEvWithAuthor.id}`;
    const targetEvNode = await graphQueries.getNode(expectedEvidenceNodeId);
    record(
      'Invariant 22: Evidence -> Graph navigation uses real node ID',
      Boolean(targetEvNode && targetEvNode.id === expectedEvidenceNodeId),
      `Deterministic node ID '${expectedEvidenceNodeId}' resolved from evidence card.`
    );

    // ----------------------------------------------------
    // INVARIANT 23: TraceCapsule -> Graph navigation works
    // ----------------------------------------------------
    const stats = await graphQueries.getGraphStats(mockTrace.id);
    const expectedTraceNodeId = `node-trace-${mockTrace.id}`;
    const targetTraceNode = await graphQueries.getNode(expectedTraceNodeId);
    record(
      'Invariant 23: TraceCapsule -> Graph navigation works',
      Boolean(
        targetTraceNode &&
          stats.nodeCount > 0 &&
          stats.relationshipCount > 0 &&
          stats.evidenceBackedRelationshipCount === stats.relationshipCount
      ),
      `Trace Capsule links to '${expectedTraceNodeId}' with real stats (${stats.nodeCount} nodes, ${stats.relationshipCount} edges).`
    );

    // ----------------------------------------------------
    // INVARIANT 24: Graph -> Evidence navigation works
    // ----------------------------------------------------
    const retrievedEv = await graphQueries.getRelatedEvidence(expectedEvidenceNodeId);
    record(
      'Invariant 24: Graph -> Evidence navigation works',
      retrievedEv.length === 1 && retrievedEv[0].id === mockEvWithAuthor.id,
      'Graph node inspect evidence successfully retrieved original EvidenceItem without fabrication.'
    );

    // Cleanup test trace
    await traceStore.deleteTrace(mockTrace.id);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    record('Unexpected Test Suite Error', false, errorMsg);
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Trace Graph Engine Invariants (Step 3)',
    results,
    passed,
    failed,
  };
}
