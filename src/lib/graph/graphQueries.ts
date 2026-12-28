/**
 * RETRACE Graph Query Engine
 *
 * Implements Section 8 Reusable Graph Queries:
 * - getNode(nodeId)
 * - getNeighbors(nodeId, maxDepth)
 * - getEdges(nodeId)
 * - getRelatedEvidence(nodeId)
 * - getRelatedEvents(nodeId)
 * - getTraceSubgraph(traceObjectId, maxDepth)
 * - getShortestRelationshipPath(sourceNodeId, targetNodeId)
 * - getNodesByType(type)
 * - getEdgesByRelationship(type)
 * - getGraphStats(traceObjectId)
 *
 * Traversal Safety Invariant:
 * Bounded graph traversal prevents accidental infinite loops and excessive memory usage.
 * Maximum traversal depth is bounded (default = 2, hard max = 5).
 */

import { traceStore } from '@/lib/storage/traceStore';
import { graphStore } from './graphStore';
import {
  GraphNode,
  GraphEdge,
  GraphNodeType,
  RelationshipType,
  TraceSubgraph,
  GraphStats,
} from './graphTypes';
import { EvidenceItem, TraceEvent } from '@/types';

const DEFAULT_TRAVERSAL_DEPTH = 2;
const MAX_TRAVERSAL_DEPTH = 5;
const MAX_TRAVERSAL_NODES = 200;

export class GraphQueryEngine {
  /**
   * Retrieves a single node by ID.
   */
  public async getNode(nodeId: string): Promise<GraphNode | null> {
    return graphStore.getNode(nodeId);
  }

  /**
   * Retrieves all incoming and outgoing edges for a given node.
   */
  public async getEdges(nodeId: string): Promise<GraphEdge[]> {
    const allEdges = await graphStore.getAllEdges();
    return allEdges.filter((e) => e.fromNodeId === nodeId || e.toNodeId === nodeId);
  }

  /**
   * Retrieves nodes of a specific type.
   */
  public async getNodesByType(type: GraphNodeType): Promise<GraphNode[]> {
    return graphStore.getNodesByType(type);
  }

  /**
   * Retrieves edges of a specific relationship type.
   */
  public async getEdgesByRelationship(type: RelationshipType): Promise<GraphEdge[]> {
    return graphStore.getEdgesByRelationship(type);
  }

  /**
   * Performs a bounded neighborhood traversal around a target node.
   */
  public async getNeighbors(
    nodeId: string,
    maxDepth: number = DEFAULT_TRAVERSAL_DEPTH
  ): Promise<{ nodes: GraphNode[]; edges: GraphEdge[] }> {
    const boundedDepth = Math.min(Math.max(1, maxDepth), MAX_TRAVERSAL_DEPTH);
    const allNodes = await graphStore.getAllNodes();
    const allEdges = await graphStore.getAllEdges();

    const nodeMap = new Map<string, GraphNode>();
    for (const n of allNodes) {
      nodeMap.set(n.id, n);
    }

    const startNode = nodeMap.get(nodeId);
    if (!startNode) {
      return { nodes: [], edges: [] };
    }

    // Build adjacency list
    const adj = new Map<string, GraphEdge[]>();
    for (const edge of allEdges) {
      if (!adj.has(edge.fromNodeId)) adj.set(edge.fromNodeId, []);
      if (!adj.has(edge.toNodeId)) adj.set(edge.toNodeId, []);
      adj.get(edge.fromNodeId)!.push(edge);
      adj.get(edge.toNodeId)!.push(edge);
    }

    const visitedNodes = new Set<string>([nodeId]);
    const collectedEdges = new Set<GraphEdge>();
    let frontier = [nodeId];
    let currentDepth = 0;

    while (frontier.length > 0 && currentDepth < boundedDepth && visitedNodes.size < MAX_TRAVERSAL_NODES) {
      const nextFrontier: string[] = [];
      for (const currId of frontier) {
        const incidentEdges = adj.get(currId) || [];
        for (const edge of incidentEdges) {
          collectedEdges.add(edge);
          const peerId = edge.fromNodeId === currId ? edge.toNodeId : edge.fromNodeId;
          if (!visitedNodes.has(peerId)) {
            visitedNodes.add(peerId);
            nextFrontier.push(peerId);
          }
        }
      }
      frontier = nextFrontier;
      currentDepth++;
    }

    const resultNodes: GraphNode[] = [];
    for (const id of visitedNodes) {
      const n = nodeMap.get(id);
      if (n) resultNodes.push(n);
    }

    return {
      nodes: resultNodes,
      edges: Array.from(collectedEdges),
    };
  }

  /**
   * Retrieves evidence items directly associated with a node or its underlying trace.
   */
  public async getRelatedEvidence(nodeId: string): Promise<EvidenceItem[]> {
    const node = await graphStore.getNode(nodeId);
    if (!node) return [];

    // If the node itself is an EVIDENCE node, return that specific evidence
    if (node.nodeType === 'EVIDENCE') {
      const allEv = await traceStore.getAllEvidence();
      const direct = allEv.find((e) => `node-evidence-${e.id}` === nodeId || e.id === nodeId);
      return direct ? [direct] : [];
    }

    // If linked to a traceObjectId, retrieve all trace evidence
    if (node.traceObjectId) {
      return traceStore.getEvidenceForTrace(node.traceObjectId);
    }

    return [];
  }

  /**
   * Retrieves timeline events directly associated with a node or its underlying trace.
   */
  public async getRelatedEvents(nodeId: string): Promise<TraceEvent[]> {
    const node = await graphStore.getNode(nodeId);
    if (!node) return [];

    // If the node itself is an EVENT node
    if (node.nodeType === 'EVENT') {
      const allEvts = await traceStore.getAllEvents();
      const direct = allEvts.find((e) => `node-event-${e.id}` === nodeId || e.id === nodeId);
      return direct ? [direct] : [];
    }

    // If linked to a traceObjectId, retrieve all trace events
    if (node.traceObjectId) {
      return traceStore.getEventsForTrace(node.traceObjectId);
    }

    return [];
  }

  /**
   * Retrieves the subgraph for a specific TraceObject up to a bounded depth.
   */
  public async getTraceSubgraph(
    traceObjectId: string,
    maxDepth: number = DEFAULT_TRAVERSAL_DEPTH
  ): Promise<TraceSubgraph> {
    const rootNodeId = `node-trace-${traceObjectId}`;
    const rootNode = await graphStore.getNode(rootNodeId);

    if (!rootNode) {
      // Fallback: check by traceObjectId
      const nodes = await graphStore.getNodesByTrace(traceObjectId);
      const edges = await graphStore.getEdgesByTrace(traceObjectId);
      return {
        traceObjectId,
        nodes,
        edges,
      };
    }

    const { nodes, edges } = await this.getNeighbors(rootNodeId, maxDepth);

    return {
      traceObjectId,
      nodes,
      edges,
    };
  }

  /**
   * Finds the shortest relationship path between two nodes using Breadth-First Search (BFS).
   * Traversal is bounded to a maximum of 6 hops to guarantee high performance and avoid cycles.
   */
  public async getShortestRelationshipPath(
    sourceNodeId: string,
    targetNodeId: string
  ): Promise<GraphEdge[] | null> {
    if (sourceNodeId === targetNodeId) return [];

    const allEdges = await graphStore.getAllEdges();

    // Build undirected adjacency graph
    const adj = new Map<string, { edge: GraphEdge; nextNode: string }[]>();
    for (const edge of allEdges) {
      if (!adj.has(edge.fromNodeId)) adj.set(edge.fromNodeId, []);
      if (!adj.has(edge.toNodeId)) adj.set(edge.toNodeId, []);

      adj.get(edge.fromNodeId)!.push({ edge, nextNode: edge.toNodeId });
      adj.get(edge.toNodeId)!.push({ edge, nextNode: edge.fromNodeId });
    }

    const queue: { nodeId: string; path: GraphEdge[] }[] = [
      { nodeId: sourceNodeId, path: [] },
    ];
    const visited = new Set<string>([sourceNodeId]);
    const MAX_HOPS = 6;

    while (queue.length > 0) {
      const { nodeId, path } = queue.shift()!;
      if (path.length >= MAX_HOPS) continue;

      const neighbors = adj.get(nodeId) || [];
      for (const { edge, nextNode } of neighbors) {
        if (nextNode === targetNodeId) {
          return [...path, edge];
        }

        if (!visited.has(nextNode)) {
          visited.add(nextNode);
          queue.push({
            nodeId: nextNode,
            path: [...path, edge],
          });
        }
      }
    }

    return null; // No path found within bounded depth
  }

  /**
   * Computes accurate, evidence-based graph statistics.
   * Section 17: "Display: Relationship count, Node count, Evidence-backed relationship count.
   * Do not display invented statistics."
   */
  public async getGraphStats(traceObjectId?: string): Promise<GraphStats> {
    const nodes = traceObjectId
      ? await graphStore.getNodesByTrace(traceObjectId)
      : await graphStore.getAllNodes(false); // real partition

    const edges = traceObjectId
      ? await graphStore.getEdgesByTrace(traceObjectId)
      : await graphStore.getAllEdges(false); // real partition

    const evidenceBackedCount = edges.filter(
      (e) => Array.isArray(e.sourceEvidenceIds) && e.sourceEvidenceIds.length > 0
    ).length;

    return {
      nodeCount: nodes.length,
      relationshipCount: edges.length,
      evidenceBackedRelationshipCount: evidenceBackedCount,
    };
  }
}

export const graphQueries = new GraphQueryEngine();
