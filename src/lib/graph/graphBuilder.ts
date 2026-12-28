/**
 * RETRACE Graph Builder Service
 *
 * Deterministically constructs normalized GraphNodes and evidence-backed GraphEdges
 * from existing RETRACE data primitives (TraceObject, EvidenceItem, TraceEvent).
 *
 * Epistemic & Provenance Invariants:
 * - "Every relationship must have a reason to exist."
 * - If not directly supported by available evidence, DO NOT create it.
 * - Author (PERSON) nodes are created ONLY when author is explicitly available.
 * - Missing or UNKNOWN authors NEVER produce a person node.
 * - Wikipedia-derived edges have epistemicState = 'OBSERVED'.
 * - No automatic promotion of OBSERVED to VERIFIED.
 * - Zero external API or cloud AI dependencies.
 */

import { TraceObject, EvidenceItem, TraceEvent, Observation } from '@/types';
import { GraphNode, GraphEdge } from './graphTypes';
import { formatHash } from '@/lib/utils';

export interface BuiltGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * Builds normalized graph nodes and edges for a single TraceBundle.
 */
export function buildGraphForTrace(bundle: {
  trace: TraceObject;
  evidence: EvidenceItem[];
  events: TraceEvent[];
  observations?: Observation[];
}): BuiltGraph {
  const { trace, evidence, events } = bundle;
  const isDemo = Boolean(trace.isDemo);
  const traceNodeId = `node-trace-${trace.id}`;

  const nodesMap = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeIdSet = new Set<string>();

  function addNode(node: GraphNode) {
    if (!node.type) node.type = node.nodeType;
    if (!nodesMap.has(node.id)) {
      nodesMap.set(node.id, node);
    }
  }

  function addEdge(edge: GraphEdge) {
    if (edge.fromNodeId === edge.toNodeId) return; // avoid self-ref
    if (!edge.type) edge.type = edge.relationshipType;
    if (!edge.sourceNodeId) edge.sourceNodeId = edge.fromNodeId;
    if (!edge.targetNodeId) edge.targetNodeId = edge.toNodeId;
    if (!edgeIdSet.has(edge.id)) {
      edgeIdSet.add(edge.id);
      edges.push(edge);
    }
  }

  // 1. Root TRACE_OBJECT Node
  const isWiki =
    trace.objectType === 'WIKIPEDIA_PAGE' ||
    trace.sourceId === 'WIKIPEDIA_PUBLIC' ||
    trace.originSourceId === 'WIKIPEDIA_PUBLIC';

  const isGitHub =
    trace.objectType === 'GITHUB_REPOSITORY' ||
    trace.sourceId === 'GITHUB_PUBLIC' ||
    trace.originSourceId === 'GITHUB_PUBLIC';

  const isWeb =
    trace.sourceId === 'PUBLIC_WEB' ||
    trace.originSourceId === 'PUBLIC_WEB' ||
    trace.objectType === 'url';

  let traceSubtitle = `${(trace.objectType || 'file').toUpperCase()}${trace.size ? ` • ${trace.size.toLocaleString()} B` : ''}`;
  if (isWiki) {
    traceSubtitle = `Wikipedia Article (${trace.language?.toUpperCase() || 'EN'})`;
  } else if (isGitHub) {
    traceSubtitle = `GitHub Repository (${trace.metadata?.defaultBranch || 'main'})`;
  } else if (isWeb) {
    traceSubtitle = `Public Web Page (${trace.metadata?.hostname || 'Web'})`;
  }

  const rootNode: GraphNode = {
    id: traceNodeId,
    label: trace.name,
    nodeType: 'TRACE_OBJECT',
    subtitle: traceSubtitle,
    traceObjectId: trace.id,
    sourceId: trace.sourceId || trace.originSourceId,
    epistemicState: trace.epistemicState || 'OBSERVED',
    observedAt: trace.firstObservedAt || trace.capturedAt,
    capturedAt: trace.capturedAt,
    isDemo,
    canonicalUrl: trace.canonicalUrl,
    externalId: trace.externalId,
    sha256: trace.sha256 || trace.integrityHash,
    evidenceCount: evidence.length,
    eventCount: events.length,
    metadata: {
      canonicalUrl: trace.canonicalUrl,
      language: trace.language,
      revisionCount: trace.revisionCount || evidence.length,
      mimeType: trace.mimeType,
      size: trace.size,
    },
  };
  addNode(rootNode);

  // 1.5. OBJECT IDENTITY Node (Step 5 Section 19)
  if (trace.canonicalIdentity) {
    const identityNodeId = `node-identity-${trace.id}`;
    addNode({
      id: identityNodeId,
      label: trace.canonicalIdentity,
      nodeType: 'IDENTITY',
      subtitle: `Object Identity (${trace.identityStatus || 'CONFIRMED'})`,
      traceObjectId: trace.id,
      sourceId: trace.sourceId || trace.originSourceId,
      epistemicState: trace.epistemicState || 'OBSERVED',
      isDemo,
      metadata: {
        canonicalIdentity: trace.canonicalIdentity,
        identityFingerprint: trace.identityFingerprint,
        identityStatus: trace.identityStatus || 'CONFIRMED',
      },
    });

    const primaryEvidenceId = evidence[0]?.id || `ev-init-${trace.id}`;
    addEdge({
      id: `edge-has-identity-${trace.id}`,
      fromNodeId: traceNodeId,
      toNodeId: identityNodeId,
      relationshipType: 'HAS_IDENTIFIER',
      sourceEvidenceIds: [primaryEvidenceId],
      epistemicState: trace.epistemicState || 'OBSERVED',
      createdAt: trace.firstObservedAt || trace.capturedAt || new Date().toISOString(),
      label: 'HAS_IDENTIFIER',
      isDemo,
      traceObjectId: trace.id,
      reason: 'Trace object establishes deterministic canonical identity.',
    });
  }

  // 2. SOURCE Node
  let sourceNodeId = `node-src-${trace.sourceId || 'user'}`;
  let sourceLabel = 'User Provided File';
  let sourceSubtitle = 'Local Client Artifact';
  let obsReason = 'Observed from user-selected local file artifact.';

  if (isWiki) {
    sourceNodeId = 'node-src-wikipedia';
    sourceLabel = 'Wikipedia (Public API)';
    sourceSubtitle = 'Public Encyclopedia API';
    obsReason = 'Retrieved from public MediaWiki endpoint with explicit user authorization.';
  } else if (isGitHub) {
    sourceNodeId = 'node-src-github';
    sourceLabel = 'GitHub (Public API)';
    sourceSubtitle = 'Public Git Repository Host';
    obsReason = 'Retrieved public repository metadata and commit history from GitHub.';
  } else if (isWeb) {
    sourceNodeId = 'node-src-public-web';
    sourceLabel = 'Public Web (HTTP)';
    sourceSubtitle = 'Public HTTPS Origin Server';
    obsReason = 'Retrieved public HTML metadata from user-provided HTTPS URL.';
  }

  const sourceNode: GraphNode = {
    id: sourceNodeId,
    label: sourceLabel,
    nodeType: 'SOURCE',
    subtitle: sourceSubtitle,
    traceObjectId: trace.id,
    sourceId: trace.sourceId || 'USER_PROVIDED',
    epistemicState: 'OBSERVED',
    isDemo,
  };
  addNode(sourceNode);

  // TraceObject -> OBSERVED_FROM -> Source
  const primaryEvidenceId = evidence[0]?.id || `ev-init-${trace.id}`;
  addEdge({
    id: `edge-obs-from-${trace.id}`,
    fromNodeId: traceNodeId,
    toNodeId: sourceNodeId,
    relationshipType: 'OBSERVED_FROM',
    sourceEvidenceIds: [primaryEvidenceId],
    epistemicState: 'OBSERVED',
    createdAt: trace.capturedAt || trace.firstObservedAt || new Date().toISOString(),
    label: 'OBSERVED_FROM',
    traceObjectId: trace.id,
    isDemo,
    reason: obsReason,
  });

  // Step 5 Section 9: Multi-Source Observations
  const allObservations = bundle.observations || trace.observations || [];
  for (const obs of allObservations) {
    if (obs.sourceId && obs.sourceId !== trace.sourceId && obs.sourceId !== trace.originSourceId) {
      const extraSrcNodeId = `node-src-${obs.sourceId}`;
      const extraSrcLabel = obs.sourceName || obs.sourceId;
      addNode({
        id: extraSrcNodeId,
        label: extraSrcLabel,
        nodeType: 'SOURCE',
        subtitle: 'Secondary Authorized Source',
        traceObjectId: trace.id,
        sourceId: obs.sourceId,
        epistemicState: obs.epistemicState || 'OBSERVED',
        isDemo,
      });

      addEdge({
        id: `edge-obs-from-${trace.id}-${obs.sourceId}`,
        fromNodeId: traceNodeId,
        toNodeId: extraSrcNodeId,
        relationshipType: 'OBSERVED_FROM',
        sourceEvidenceIds: obs.evidenceIds?.length ? obs.evidenceIds : [primaryEvidenceId],
        epistemicState: obs.epistemicState || 'OBSERVED',
        createdAt: obs.capturedAt,
        label: 'OBSERVED_FROM',
        traceObjectId: trace.id,
        isDemo,
        reason: `Observed from secondary source '${extraSrcLabel}'.`,
      });
    }
  }

  // 3. EVIDENCE Nodes & TraceObject HAS_EVIDENCE edges
  for (const ev of evidence) {
    const evNodeId = `node-evidence-${ev.id}`;
    addNode({
      id: evNodeId,
      label: `Evidence: ${ev.id}`,
      nodeType: 'EVIDENCE',
      subtitle: ev.evidenceType,
      traceObjectId: trace.id,
      sourceId: ev.sourceId,
      epistemicState: ev.epistemicState || 'OBSERVED',
      capturedAt: ev.capturedAt,
      eventTime: ev.eventTime || undefined,
      isDemo,
      hash: ev.sha256 || ev.hash,
      sha256: ev.sha256,
      byteSize: ev.byteSize || ev.size,
      uri: ev.uri,
      author: ev.author,
      comment: ev.comment,
      metadata: {
        rawPayloadSummary: ev.rawPayloadSummary,
        integrityStatus: ev.integrityStatus,
      },
    });

    addEdge({
      id: `edge-has-ev-${trace.id}-${ev.id}`,
      fromNodeId: traceNodeId,
      toNodeId: evNodeId,
      relationshipType: 'HAS_EVIDENCE',
      sourceEvidenceIds: [ev.id],
      epistemicState: ev.epistemicState || 'OBSERVED',
      createdAt: ev.capturedAt,
      label: 'HAS_EVIDENCE',
      traceObjectId: trace.id,
      isDemo,
      reason: `Cryptographic record ${ev.id} linked to trace capsule.`,
    });
  }

  // 4. EVENT Nodes & TraceObject HAS_EVENT edges
  for (const evt of events) {
    const evtNodeId = `node-event-${evt.id}`;
    addNode({
      id: evtNodeId,
      label: evt.title ? `${evt.title}${evt.revisionId ? ` #${evt.revisionId}` : ''}` : `Event ${evt.id}`,
      nodeType: 'EVENT',
      subtitle: evt.lifecycle.toUpperCase(),
      traceObjectId: trace.id,
      sourceId: evt.sourceId,
      epistemicState: evt.epistemicState || 'OBSERVED',
      eventTime: evt.historicalTimestamp || evt.timestamp,
      observedAt: evt.observedAt,
      isDemo,
      author: evt.author,
      comment: evt.comment || evt.description,
      byteSize: evt.sizeDiff,
      metadata: {
        lifecycle: evt.lifecycle,
        actorOrOrigin: evt.actorOrOrigin,
      },
    });

    const evtEvidenceIds = evt.evidenceIds && evt.evidenceIds.length > 0 ? evt.evidenceIds : [primaryEvidenceId];
    addEdge({
      id: `edge-has-evt-${trace.id}-${evt.id}`,
      fromNodeId: traceNodeId,
      toNodeId: evtNodeId,
      relationshipType: 'HAS_EVENT',
      sourceEvidenceIds: evtEvidenceIds,
      epistemicState: evt.epistemicState || 'OBSERVED',
      createdAt: evt.observedAt || evt.timestamp,
      label: 'HAS_EVENT',
      traceObjectId: trace.id,
      isDemo,
      reason: `Historical or capture event logged in chronological timeline.`,
    });
  }

  // 5. WIKIPEDIA SPECIFIC RELATIONSHIPS (Revisions, Authors, and Revision Edges)
  if (isWiki) {
    // Process revisions from evidence (evidenceType === 'WIKIPEDIA_REVISION')
    for (const ev of evidence) {
      if (ev.evidenceType === 'WIKIPEDIA_REVISION' || ev.externalRevisionId) {
        const revId = ev.externalRevisionId || ev.id.replace('ev-wiki-', '');
        const revNodeId = `node-rev-${revId}`;

        // Add REVISION Node
        addNode({
          id: revNodeId,
          label: `Revision #${revId}`,
          nodeType: 'REVISION',
          subtitle: ev.eventTime ? `Historical: ${ev.eventTime.slice(0, 10)}` : 'Wikipedia Revision',
          traceObjectId: trace.id,
          sourceId: 'WIKIPEDIA_PUBLIC',
          epistemicState: 'OBSERVED',
          eventTime: ev.eventTime || undefined,
          capturedAt: ev.capturedAt,
          isDemo,
          author: ev.author,
          comment: ev.comment,
          byteSize: ev.byteSize || ev.size,
          uri: ev.uri,
          externalId: revId,
        });

        // TraceObject HAS_REVISION -> Revision
        addEdge({
          id: `edge-has-rev-${trace.id}-${revId}`,
          fromNodeId: traceNodeId,
          toNodeId: revNodeId,
          relationshipType: 'HAS_REVISION',
          sourceEvidenceIds: [ev.id],
          epistemicState: 'OBSERVED',
          createdAt: ev.capturedAt,
          label: 'HAS_REVISION',
          traceObjectId: trace.id,
          isDemo,
          reason: `Wikipedia page revision recorded from public history API.`,
        });

        // Revision SUPPORTED_BY -> Evidence
        addEdge({
          id: `edge-supp-by-${revId}-${ev.id}`,
          fromNodeId: revNodeId,
          toNodeId: `node-evidence-${ev.id}`,
          relationshipType: 'SUPPORTED_BY',
          sourceEvidenceIds: [ev.id],
          epistemicState: 'OBSERVED',
          createdAt: ev.capturedAt,
          label: 'SUPPORTED_BY',
          traceObjectId: trace.id,
          isDemo,
          reason: `Revision metadata is supported by cryptographic evidence record ${ev.id}.`,
        });

        // Identity Verification Invariant:
        // Only create AUTHOR nodes when author information is actually available.
        // If author is UNKNOWN, do NOT create a fake person!
        const author = ev.author?.trim();
        if (author && author !== 'UNKNOWN' && author !== '') {
          const personNodeId = `node-person-${encodeURIComponent(author)}`;

          addNode({
            id: personNodeId,
            label: author,
            nodeType: 'PERSON',
            subtitle: 'Wikipedia Editor',
            traceObjectId: trace.id,
            sourceId: 'WIKIPEDIA_PUBLIC',
            epistemicState: 'OBSERVED',
            isDemo,
            author,
          });

          // Revision EDITED_BY -> Person
          addEdge({
            id: `edge-edited-by-${revId}-${encodeURIComponent(author)}`,
            fromNodeId: revNodeId,
            toNodeId: personNodeId,
            relationshipType: 'EDITED_BY',
            sourceEvidenceIds: [ev.id],
            epistemicState: 'OBSERVED',
            createdAt: ev.capturedAt,
            label: 'EDITED_BY',
            traceObjectId: trace.id,
            isDemo,
            reason: `Public MediaWiki revision attribution states edit was made by '${author}'.`,
          });
        }
      }
    }
  } else if (isGitHub) {
    // 6. GITHUB SPECIFIC RELATIONSHIPS (Commits, Authors, and Commit Edges - Section 13)
    for (const ev of evidence) {
      if (ev.evidenceType === 'GITHUB_COMMIT' || ev.externalRevisionId) {
        const commitSha = ev.externalRevisionId || ev.hash || ev.sha256 || 'unknown';
        const shortSha = commitSha.slice(0, 7);
        const revNodeId = `node-rev-${shortSha}`;

        // Add REVISION Node for Git Commit
        addNode({
          id: revNodeId,
          label: `Commit #${shortSha}`,
          nodeType: 'REVISION',
          subtitle: ev.eventTime ? `Historical: ${ev.eventTime.slice(0, 10)}` : 'Git Commit',
          traceObjectId: trace.id,
          sourceId: 'GITHUB_PUBLIC',
          epistemicState: 'OBSERVED',
          eventTime: ev.eventTime || undefined,
          capturedAt: ev.capturedAt,
          isDemo,
          author: ev.author,
          comment: ev.comment,
          hash: commitSha,
          sha256: commitSha,
          uri: ev.uri,
          externalId: commitSha,
        });

        // TraceObject HAS_REVISION -> Commit
        addEdge({
          id: `edge-has-rev-${trace.id}-${shortSha}`,
          fromNodeId: traceNodeId,
          toNodeId: revNodeId,
          relationshipType: 'HAS_REVISION',
          sourceEvidenceIds: [ev.id],
          epistemicState: 'OBSERVED',
          createdAt: ev.capturedAt,
          label: 'HAS_REVISION',
          traceObjectId: trace.id,
          isDemo,
          reason: `Public Git commit ${shortSha} recorded from GitHub repository history.`,
        });

        // Commit SUPPORTED_BY -> Evidence
        addEdge({
          id: `edge-supp-by-${shortSha}-${ev.id}`,
          fromNodeId: revNodeId,
          toNodeId: `node-evidence-${ev.id}`,
          relationshipType: 'SUPPORTED_BY',
          sourceEvidenceIds: [ev.id],
          epistemicState: 'OBSERVED',
          createdAt: ev.capturedAt,
          label: 'SUPPORTED_BY',
          traceObjectId: trace.id,
          isDemo,
          reason: `Commit metadata is supported by cryptographic evidence record ${ev.id}.`,
        });

        // Identity Verification Invariant (Section 13):
        // Only create PERSON when actual public author information exists.
        // Do not infer that two GitHub users are the same person.
        const author = ev.author?.trim();
        if (author && author !== 'UNKNOWN' && author !== '') {
          const personNodeId = `node-person-${encodeURIComponent(author)}`;

          addNode({
            id: personNodeId,
            label: author,
            nodeType: 'PERSON',
            subtitle: 'Git Commit Author',
            traceObjectId: trace.id,
            sourceId: 'GITHUB_PUBLIC',
            epistemicState: 'OBSERVED',
            isDemo,
            author,
          });

          // Commit EDITED_BY -> Person
          addEdge({
            id: `edge-edited-by-${shortSha}-${encodeURIComponent(author)}`,
            fromNodeId: revNodeId,
            toNodeId: personNodeId,
            relationshipType: 'EDITED_BY',
            sourceEvidenceIds: [ev.id],
            epistemicState: 'OBSERVED',
            createdAt: ev.capturedAt,
            label: 'EDITED_BY',
            traceObjectId: trace.id,
            isDemo,
            reason: `Git commit author metadata indicates commit was authored by '${author}'.`,
          });
        }
      }
    }
  } else if (isWeb && trace.canonicalUrl) {
    // 7. PUBLIC WEB: Hostname Identifier Node
    try {
      const parsedUrl = new URL(trace.canonicalUrl);
      const host = parsedUrl.hostname;
      const identNodeId = `node-ident-${host}`;

      addNode({
        id: identNodeId,
        label: host,
        nodeType: 'IDENTIFIER',
        subtitle: 'Domain Hostname',
        traceObjectId: trace.id,
        sourceId: 'PUBLIC_WEB',
        epistemicState: 'OBSERVED',
        isDemo,
      });

      addEdge({
        id: `edge-has-ident-${trace.id}`,
        fromNodeId: traceNodeId,
        toNodeId: identNodeId,
        relationshipType: 'HAS_IDENTIFIER',
        sourceEvidenceIds: [primaryEvidenceId],
        epistemicState: 'OBSERVED',
        createdAt: trace.capturedAt || new Date().toISOString(),
        label: 'HAS_IDENTIFIER',
        traceObjectId: trace.id,
        isDemo,
        reason: `Canonical domain host '${host}' associated with observed web URL.`,
      });
    } catch {
      // Ignore URL parse failure
    }
  } else {
    // 8. User File Artifact Identifier Node (e.g. SHA-256)
    if (trace.sha256) {
      const identNodeId = `node-ident-${trace.sha256.slice(0, 16)}`;
      addNode({
        id: identNodeId,
        label: `SHA-256: ${formatHash(trace.sha256, 6, 6)}`,
        nodeType: 'IDENTIFIER',
        subtitle: 'Cryptographic Integrity Digest',
        traceObjectId: trace.id,
        sourceId: trace.sourceId || 'USER_PROVIDED',
        epistemicState: 'OBSERVED',
        sha256: trace.sha256,
        isDemo,
      });

      addEdge({
        id: `edge-has-ident-${trace.id}`,
        fromNodeId: traceNodeId,
        toNodeId: identNodeId,
        relationshipType: 'HAS_IDENTIFIER',
        sourceEvidenceIds: [primaryEvidenceId],
        epistemicState: 'OBSERVED',
        createdAt: trace.capturedAt || new Date().toISOString(),
        label: 'HAS_IDENTIFIER',
        traceObjectId: trace.id,
        isDemo,
        reason: 'Locally calculated SHA-256 cryptographic bitstream fingerprint.',
      });
    }
  }

  // 7. Calculate Forensic Radar Layout Coordinates
  const nodes = Array.from(nodesMap.values());
  layoutForensicRadar(nodes, traceNodeId);

  // Compute relatedNodeCount for each node
  const neighborCounts = new Map<string, number>();
  for (const edge of edges) {
    neighborCounts.set(edge.fromNodeId, (neighborCounts.get(edge.fromNodeId) || 0) + 1);
    neighborCounts.set(edge.toNodeId, (neighborCounts.get(edge.toNodeId) || 0) + 1);
  }
  for (const node of nodes) {
    node.relatedNodeCount = neighborCounts.get(node.id) || 0;
  }

  return {
    nodes,
    edges,
  };
}

/**
 * Arranges nodes in an intuitive forensic radar intelligence matrix:
 * - Center (0, 0 or viewBox center): Target Trace Object
 * - Inner Orbit (r=170): Sources, Revisions, Identifiers
 * - Outer Orbit (r=300): Evidence, Events, Authors/Persons
 */
export function layoutForensicRadar(nodes: GraphNode[], centerNodeId: string) {
  const centerNode = nodes.find((n) => n.id === centerNodeId);
  const centerX = 425;
  const centerY = 280;

  if (centerNode) {
    centerNode.x = centerX;
    centerNode.y = centerY;
    centerNode.depth = 0;
  }

  const innerRingTypes = new Set(['SOURCE', 'REVISION', 'IDENTIFIER', 'IDENTITY']);
  const innerNodes = nodes.filter((n) => n.id !== centerNodeId && innerRingTypes.has(n.nodeType));
  const outerNodes = nodes.filter((n) => n.id !== centerNodeId && !innerRingTypes.has(n.nodeType));

  // Position Inner Ring (r = 160)
  const innerRadius = 160;
  innerNodes.forEach((node, idx) => {
    const angle = (idx / Math.max(innerNodes.length, 1)) * 2 * Math.PI - Math.PI / 2;
    node.x = Math.round(centerX + innerRadius * Math.cos(angle));
    node.y = Math.round(centerY + innerRadius * Math.sin(angle));
    node.depth = 1;
  });

  // Position Outer Ring (r = 270)
  const outerRadius = 270;
  outerNodes.forEach((node, idx) => {
    const angle = (idx / Math.max(outerNodes.length, 1)) * 2 * Math.PI - Math.PI / 3;
    node.x = Math.round(centerX + outerRadius * Math.cos(angle));
    node.y = Math.round(centerY + outerRadius * Math.sin(angle));
    node.depth = 2;
  });
}

/**
 * Aggregates all traces into a unified graph.
 */
export function buildGraphFromAllTraces(
  traces: TraceObject[],
  allEvidence: EvidenceItem[],
  allEvents: TraceEvent[]
): BuiltGraph {
  const allNodesMap = new Map<string, GraphNode>();
  const allEdgesMap = new Map<string, GraphEdge>();

  // Group evidence and events by traceObjectId
  const evByTrace = new Map<string, EvidenceItem[]>();
  for (const ev of allEvidence) {
    const tId = ev.traceObjectId || '';
    if (!evByTrace.has(tId)) evByTrace.set(tId, []);
    evByTrace.get(tId)!.push(ev);
  }

  const evtByTrace = new Map<string, TraceEvent[]>();
  for (const evt of allEvents) {
    const tId = evt.objectId || '';
    if (!evtByTrace.has(tId)) evtByTrace.set(tId, []);
    evtByTrace.get(tId)!.push(evt);
  }

  for (const trace of traces) {
    const traceEvidence = evByTrace.get(trace.id) || [];
    const traceEvents = evtByTrace.get(trace.id) || [];

    const built = buildGraphForTrace({
      trace,
      evidence: traceEvidence,
      events: traceEvents,
    });

    for (const node of built.nodes) {
      allNodesMap.set(node.id, node);
    }
    for (const edge of built.edges) {
      allEdgesMap.set(edge.id, edge);
    }
  }

  return {
    nodes: Array.from(allNodesMap.values()),
    edges: Array.from(allEdgesMap.values()),
  };
}
