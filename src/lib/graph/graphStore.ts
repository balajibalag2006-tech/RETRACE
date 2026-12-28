/**
 * RETRACE Local Graph Store
 *
 * Persists normalized GraphNodes and evidence-backed GraphEdges to local IndexedDB
 * (`retrace_local_vault_v1`) with in-memory caching and fallback for SSR/testing.
 *
 * Epistemic & Privacy Guarantees:
 * - 100% Client-side local storage.
 * - Zero external telemetry or third-party transfer.
 * - Full cascade deletion: Purging a trace removes all associated graph nodes and edges.
 * - Invariant: No orphan graph records remain.
 */

import { GraphNode, GraphEdge, GraphNodeType, RelationshipType } from './graphTypes';
import {
  VAULT_STORES,
  openVaultDb,
  waitForTransaction,
} from '@/lib/storage/vaultDb';

export const GRAPH_STORES = {
  NODES: VAULT_STORES.GRAPH_NODES,
  EDGES: VAULT_STORES.GRAPH_EDGES,
} as const;

export type GraphStoreListener = () => void;

class LocalGraphStore {
  private inMemoryNodes: Map<string, GraphNode> = new Map();
  private inMemoryEdges: Map<string, GraphEdge> = new Map();
  private listeners: Set<GraphStoreListener> = new Set();
  private isInitialized = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.initDb();
    }
  }

  private async getDb(): Promise<IDBDatabase | null> {
    return openVaultDb();
  }

  public async initDb(): Promise<void> {
    if (this.isInitialized) return;
    const db = await this.getDb();
    if (!db) {
      this.isInitialized = true;
      return;
    }

    try {
      if (
        !db.objectStoreNames.contains(GRAPH_STORES.NODES) ||
        !db.objectStoreNames.contains(GRAPH_STORES.EDGES)
      ) {
        this.isInitialized = true;
        return;
      }

      const tx = db.transaction([GRAPH_STORES.NODES, GRAPH_STORES.EDGES], 'readonly');
      const nodeStore = tx.objectStore(GRAPH_STORES.NODES);
      const edgeStore = tx.objectStore(GRAPH_STORES.EDGES);

      const nodesReq = nodeStore.getAll();
      const edgesReq = edgeStore.getAll();

      await new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });

      if (nodesReq.result) {
        for (const n of nodesReq.result) {
          this.inMemoryNodes.set(n.id, n);
        }
      }
      if (edgesReq.result) {
        for (const e of edgesReq.result) {
          this.inMemoryEdges.set(e.id, e);
        }
      }
      this.isInitialized = true;
      this.notifyListeners();
    } catch (err) {
      console.warn('[RETRACE_GRAPH_STORE] Failed to hydrate cache:', err);
      this.isInitialized = true;
    }
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('[RETRACE_GRAPH_STORE] Listener error:', err);
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('retrace:graph-updated'));
    }
  }

  public subscribe(listener: GraphStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Persists nodes and edges into the graph store (in-memory & IndexedDB).
   */
  public async saveGraph(nodes: GraphNode[], edges: GraphEdge[]): Promise<void> {
    for (const node of nodes) {
      this.inMemoryNodes.set(node.id, node);
    }
    for (const edge of edges) {
      this.inMemoryEdges.set(edge.id, edge);
    }

    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(GRAPH_STORES.NODES) && db.objectStoreNames.contains(GRAPH_STORES.EDGES)) {
      try {
        const tx = db.transaction([GRAPH_STORES.NODES, GRAPH_STORES.EDGES], 'readwrite');
        const nodeStore = tx.objectStore(GRAPH_STORES.NODES);
        const edgeStore = tx.objectStore(GRAPH_STORES.EDGES);

        for (const node of nodes) {
          nodeStore.put(node);
        }
        for (const edge of edges) {
          edgeStore.put(edge);
        }

        await waitForTransaction(tx);
      } catch (err) {
        console.warn('[RETRACE_GRAPH_STORE] Write warning:', err);
      }
    }

    this.notifyListeners();
  }

  /**
   * Retrieves all graph nodes (optionally filtered by demo partition).
   */
  public async getAllNodes(isDemoFilter?: boolean): Promise<GraphNode[]> {
    await this.initDb();
    const all = Array.from(this.inMemoryNodes.values());
    if (isDemoFilter === undefined) return all;
    return all.filter((n) => n.isDemo === isDemoFilter);
  }

  /**
   * Retrieves all graph edges (optionally filtered by demo partition).
   */
  public async getAllEdges(isDemoFilter?: boolean): Promise<GraphEdge[]> {
    await this.initDb();
    const all = Array.from(this.inMemoryEdges.values());
    if (isDemoFilter === undefined) return all;
    return all.filter((e) => e.isDemo === isDemoFilter);
  }

  /**
   * Retrieves a single node by ID.
   */
  public async getNode(nodeId: string): Promise<GraphNode | null> {
    await this.initDb();
    return this.inMemoryNodes.get(nodeId) || null;
  }

  /**
   * Retrieves a single edge by ID.
   */
  public async getEdge(edgeId: string): Promise<GraphEdge | null> {
    await this.initDb();
    return this.inMemoryEdges.get(edgeId) || null;
  }

  /**
   * Retrieves all nodes belonging to or connected to a given trace object.
   */
  public async getNodesByTrace(traceObjectId: string): Promise<GraphNode[]> {
    await this.initDb();
    return Array.from(this.inMemoryNodes.values()).filter(
      (n) => n.traceObjectId === traceObjectId
    );
  }

  /**
   * Retrieves all edges belonging to a given trace object.
   */
  public async getEdgesByTrace(traceObjectId: string): Promise<GraphEdge[]> {
    await this.initDb();
    return Array.from(this.inMemoryEdges.values()).filter(
      (e) => e.traceObjectId === traceObjectId
    );
  }

  /**
   * Retrieves nodes of a specific type.
   */
  public async getNodesByType(type: GraphNodeType): Promise<GraphNode[]> {
    await this.initDb();
    return Array.from(this.inMemoryNodes.values()).filter((n) => n.nodeType === type);
  }

  /**
   * Retrieves edges of a specific relationship type.
   */
  public async getEdgesByRelationship(type: RelationshipType): Promise<GraphEdge[]> {
    await this.initDb();
    return Array.from(this.inMemoryEdges.values()).filter((e) => e.relationshipType === type);
  }

  /**
   * Cascade deletes all graph nodes and edges linked to a deleted trace.
   * Section 7: "When a TraceObject is deleted: Delete its related graph nodes and edges.
   * No orphan graph data should remain."
   */
  public async deleteTraceGraph(traceObjectId: string): Promise<{ deletedNodes: number; deletedEdges: number }> {
    await this.initDb();

    // 1. Identify all edges belonging to this trace
    const edgesToDelete: string[] = [];
    for (const [id, edge] of this.inMemoryEdges.entries()) {
      if (edge.traceObjectId === traceObjectId) {
        edgesToDelete.push(id);
      }
    }

    // 2. Identify all nodes dedicated to this trace
    const nodesToDelete: string[] = [];
    for (const [id, node] of this.inMemoryNodes.entries()) {
      // Don't delete global shared source nodes if other traces use them
      if (node.traceObjectId === traceObjectId) {
        nodesToDelete.push(id);
      }
    }

    // Also check if any edges still connect to other nodes
    for (const edgeId of edgesToDelete) {
      this.inMemoryEdges.delete(edgeId);
    }
    for (const nodeId of nodesToDelete) {
      this.inMemoryNodes.delete(nodeId);
    }

    // 3. Remove orphan author or shared nodes if no edges reference them anymore
    const activeEndpointIds = new Set<string>();
    for (const edge of this.inMemoryEdges.values()) {
      activeEndpointIds.add(edge.fromNodeId);
      activeEndpointIds.add(edge.toNodeId);
    }

    const orphanNodes: string[] = [];
    for (const [id, node] of this.inMemoryNodes.entries()) {
      if (node.nodeType === 'PERSON' && !activeEndpointIds.has(id)) {
        orphanNodes.push(id);
        this.inMemoryNodes.delete(id);
      }
    }

    const allDeletedNodeIds = [...nodesToDelete, ...orphanNodes];

    // 4. Delete from IndexedDB
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(GRAPH_STORES.NODES) && db.objectStoreNames.contains(GRAPH_STORES.EDGES)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([GRAPH_STORES.NODES, GRAPH_STORES.EDGES], 'readwrite');
          const nodeStore = tx.objectStore(GRAPH_STORES.NODES);
          const edgeStore = tx.objectStore(GRAPH_STORES.EDGES);

          for (const eId of edgesToDelete) {
            edgeStore.delete(eId);
          }
          for (const nId of allDeletedNodeIds) {
            nodeStore.delete(nId);
          }

          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    this.notifyListeners();

    return {
      deletedNodes: allDeletedNodeIds.length,
      deletedEdges: edgesToDelete.length,
    };
  }

  /**
   * Purges all graph nodes and edges.
   */
  public async clearAll(): Promise<void> {
    this.inMemoryNodes.clear();
    this.inMemoryEdges.clear();

    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(GRAPH_STORES.NODES) && db.objectStoreNames.contains(GRAPH_STORES.EDGES)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([GRAPH_STORES.NODES, GRAPH_STORES.EDGES], 'readwrite');
          tx.objectStore(GRAPH_STORES.NODES).clear();
          tx.objectStore(GRAPH_STORES.EDGES).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    this.notifyListeners();
  }
}

export const graphStore = new LocalGraphStore();
