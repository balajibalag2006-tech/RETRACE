/**
 * RETRACE Local-First Trace Store
 *
 * Implements a persistent, client-side, local-first storage architecture using IndexedDB
 * with in-memory caching and fallback for SSR/testing environments.
 *
 * Security & Privacy Guarantees:
 * - Local-first: Never transmits trace records to external servers.
 * - Minimum data storage: Stores structured metadata, digests, and provenance references.
 *   Raw file buffers are immediately released after SHA-256 hashing.
 * - Full cascade deletion: Removing a trace purges its TraceObject, linked EvidenceItems,
 *   and TraceEvents without silent remnants.
 * - Duplicate prevention: Detects collisions on SHA-256 integrity digests.
 * - Prepared for future local AES-GCM envelope encryption.
 */

import { TraceObject, EvidenceItem, TraceEvent, Observation, ConflictRecord } from '@/types';
import { auditLog } from '@/lib/security/auditLog';
import { graphStore } from '@/lib/graph/graphStore';
import { buildGraphForTrace, buildGraphFromAllTraces } from '@/lib/graph/graphBuilder';
import {
  resolveDigitalObjectIdentity,
  detectSourceConflicts,
  TraceSearchResult,
} from '@/lib/intelligence/identity';
import {
  HistoricalEvent,
  normalizeHistoricalEvent,
  normalizeHistoricalEvents,
} from '@/lib/timeline';
import {
  InvestigationCase,
  InvestigationClaim,
  EvidenceRelationship,
} from '@/lib/investigation';
import { SavedInvestigationResult } from '@/lib/investigator/investigatorTypes';
import {
  VAULT_STORES,
  openVaultDb,
  waitForTransaction,
  waitForRequest,
  DEFAULT_DB_OP_TIMEOUT_MS,
} from '@/lib/storage/vaultDb';

const STORES = VAULT_STORES;

export interface TraceBundle {
  trace: TraceObject;
  evidence: EvidenceItem[];
  events: TraceEvent[];
}

export type TraceStoreListener = () => void;

class LocalTraceStore {
  private inMemoryTraces: Map<string, TraceObject> = new Map();
  private inMemoryEvidence: Map<string, EvidenceItem> = new Map();
  private inMemoryEvents: Map<string, TraceEvent> = new Map();
  private inMemoryObservations: Map<string, Observation> = new Map();
  private inMemoryConflicts: Map<string, ConflictRecord> = new Map();
  private inMemoryCases: Map<string, InvestigationCase> = new Map();
  private inMemoryClaims: Map<string, InvestigationClaim> = new Map();
  private inMemoryEvidenceRelationships: Map<string, EvidenceRelationship> = new Map();
  private inMemoryAiInvestigations: Map<string, SavedInvestigationResult> = new Map();
  private listeners: Set<TraceStoreListener> = new Set();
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
      // Hydrate memory cache from IndexedDB
      const tx = db.transaction(
        [STORES.TRACES, STORES.EVIDENCE, STORES.EVENTS, STORES.OBSERVATIONS, STORES.CONFLICTS],
        'readonly'
      );
      const traceStore = tx.objectStore(STORES.TRACES);
      const evStore = tx.objectStore(STORES.EVIDENCE);
      const eventStore = tx.objectStore(STORES.EVENTS);
      const obsStore = tx.objectStore(STORES.OBSERVATIONS);
      const confStore = tx.objectStore(STORES.CONFLICTS);

      const tracesReq = traceStore.getAll();
      const evReq = evStore.getAll();
      const eventsReq = eventStore.getAll();
      const obsReq = obsStore.getAll();
      const confReq = confStore.getAll();

      await waitForTransaction(tx, DEFAULT_DB_OP_TIMEOUT_MS);

      if (tracesReq.result) {
        for (const t of tracesReq.result) {
          this.inMemoryTraces.set(t.id, t);
        }
      }
      if (evReq.result) {
        for (const e of evReq.result) {
          this.inMemoryEvidence.set(e.id, e);
        }
      }
      if (eventsReq.result) {
        for (const ev of eventsReq.result) {
          this.inMemoryEvents.set(ev.id, ev);
        }
      }
      if (obsReq.result) {
        for (const o of obsReq.result) {
          this.inMemoryObservations.set(o.id, o);
        }
      }
      if (confReq.result) {
        for (const c of confReq.result) {
          this.inMemoryConflicts.set(c.id, c);
        }
      }

      // Hydrate investigation stores if present
      const extraStores: string[] = [];
      if (db.objectStoreNames.contains(STORES.INVESTIGATIONS)) extraStores.push(STORES.INVESTIGATIONS);
      if (db.objectStoreNames.contains(STORES.CLAIMS)) extraStores.push(STORES.CLAIMS);
      if (db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) extraStores.push(STORES.EVIDENCE_RELATIONSHIPS);
      if (db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) extraStores.push(STORES.AI_INVESTIGATIONS);

      if (extraStores.length > 0) {
        const tx2 = db.transaction(extraStores, 'readonly');
        let casesReq: IDBRequest<InvestigationCase[]> | undefined;
        let claimsReq: IDBRequest<InvestigationClaim[]> | undefined;
        let relsReq: IDBRequest<EvidenceRelationship[]> | undefined;
        let aiReq: IDBRequest<SavedInvestigationResult[]> | undefined;

        if (db.objectStoreNames.contains(STORES.INVESTIGATIONS)) {
          casesReq = tx2.objectStore(STORES.INVESTIGATIONS).getAll();
        }
        if (db.objectStoreNames.contains(STORES.CLAIMS)) {
          claimsReq = tx2.objectStore(STORES.CLAIMS).getAll();
        }
        if (db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) {
          relsReq = tx2.objectStore(STORES.EVIDENCE_RELATIONSHIPS).getAll();
        }
        if (db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) {
          aiReq = tx2.objectStore(STORES.AI_INVESTIGATIONS).getAll();
        }

        await new Promise<void>((resolve) => {
          tx2.oncomplete = () => resolve();
          tx2.onerror = () => resolve();
        });

        if (casesReq?.result) {
          for (const c of casesReq.result) {
            this.inMemoryCases.set(c.id, c);
          }
        }
        if (claimsReq?.result) {
          for (const cl of claimsReq.result) {
            this.inMemoryClaims.set(cl.id, cl);
          }
        }
        if (relsReq?.result) {
          for (const r of relsReq.result) {
            this.inMemoryEvidenceRelationships.set(r.id, r);
          }
        }
        if (aiReq?.result) {
          for (const a of aiReq.result) {
            this.inMemoryAiInvestigations.set(a.id, a);
          }
        }
      }

      // Sync graphStore if traces exist
      await graphStore.initDb();
      const existingGraphNodes = await graphStore.getAllNodes();
      if (this.inMemoryTraces.size > 0 && existingGraphNodes.length === 0) {
        const built = buildGraphFromAllTraces(
          Array.from(this.inMemoryTraces.values()),
          Array.from(this.inMemoryEvidence.values()),
          Array.from(this.inMemoryEvents.values())
        );
        await graphStore.saveGraph(built.nodes, built.edges);
      }

      this.isInitialized = true;
      this.notifyListeners();
    } catch (err) {
      console.warn('[RETRACE_STORAGE] Failed to hydrate cache from IndexedDB:', err);
      this.isInitialized = true;
    }
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('[RETRACE_STORAGE] Listener error:', err);
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('retrace:trace-updated'));
    }
  }

  public subscribe(listener: TraceStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Checks if an existing trace matches a SHA-256 digest.
   * Prevents accidental duplicates and establishes trace reuse.
   */
  public async findTraceBySha256(sha256: string): Promise<TraceObject | null> {
    const cleanHash = sha256.trim().toLowerCase();

    // Check memory cache
    for (const trace of this.inMemoryTraces.values()) {
      if (
        trace.sha256?.toLowerCase() === cleanHash ||
        trace.integrityHash?.toLowerCase() === cleanHash
      ) {
        return trace;
      }
    }

    const db = await this.getDb();
    if (!db) return null;

    try {
      const tx = db.transaction([STORES.TRACES], 'readonly');
      const store = tx.objectStore(STORES.TRACES);
      if (store.indexNames.contains('sha256')) {
        const index = store.index('sha256');
        const result = await waitForRequest<TraceObject | undefined>(
          index.get(cleanHash),
          DEFAULT_DB_OP_TIMEOUT_MS
        );
        return result || null;
      }
      const all = await waitForRequest<TraceObject[]>(
        store.getAll(),
        DEFAULT_DB_OP_TIMEOUT_MS
      );
      return (
        all.find(
          (t) =>
            t.sha256?.toLowerCase() === cleanHash ||
            t.integrityHash?.toLowerCase() === cleanHash
        ) || null
      );
    } catch (err) {
      console.warn('[RETRACE_STORAGE] SHA-256 duplicate lookup failed:', err);
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  /**
   * Finds an existing trace matching a canonical identity.
   */
  public async findTraceByCanonicalIdentity(canonicalIdentity: string): Promise<TraceObject | null> {
    const clean = canonicalIdentity.trim().toLowerCase();
    for (const trace of this.inMemoryTraces.values()) {
      if (trace.canonicalIdentity?.toLowerCase() === clean) {
        return trace;
      }
    }
    const db = await this.getDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction([STORES.TRACES], 'readonly');
        const store = tx.objectStore(STORES.TRACES);
        if (store.indexNames.contains('canonicalIdentity')) {
          const index = store.index('canonicalIdentity');
          const req = index.get(clean);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    });
  }

  /**
   * Finds an existing trace matching an identity fingerprint.
   */
  public async findTraceByFingerprint(fingerprint: string): Promise<TraceObject | null> {
    const clean = fingerprint.trim().toLowerCase();
    for (const trace of this.inMemoryTraces.values()) {
      if (trace.identityFingerprint?.toLowerCase() === clean) {
        return trace;
      }
    }
    const db = await this.getDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction([STORES.TRACES], 'readonly');
        const store = tx.objectStore(STORES.TRACES);
        if (store.indexNames.contains('identityFingerprint')) {
          const index = store.index('identityFingerprint');
          const req = index.get(clean);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    });
  }

  /**
   * Retrieves observations linked to a specific trace object.
   */
  public async getObservationsForTrace(traceId: string): Promise<Observation[]> {
    await this.initDb();
    return Array.from(this.inMemoryObservations.values())
      .filter((o) => o.traceObjectId === traceId)
      .sort((a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime());
  }

  public async getAllObservations(): Promise<Observation[]> {
    await this.initDb();
    return Array.from(this.inMemoryObservations.values());
  }

  public async saveObservation(observation: Observation): Promise<void> {
    this.inMemoryObservations.set(observation.id, observation);
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction([STORES.OBSERVATIONS], 'readwrite');
          tx.objectStore(STORES.OBSERVATIONS).put(observation);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        } catch (err) {
          reject(err);
        }
      });
    }
    this.notifyListeners();
  }

  /**
   * Retrieves conflict records linked to a specific trace object.
   */
  public async getConflictsForTrace(traceId: string): Promise<ConflictRecord[]> {
    await this.initDb();
    return Array.from(this.inMemoryConflicts.values()).filter((c) => c.traceObjectId === traceId);
  }

  public async getAllConflicts(): Promise<ConflictRecord[]> {
    await this.initDb();
    return Array.from(this.inMemoryConflicts.values());
  }

  public async saveConflict(conflict: ConflictRecord): Promise<void> {
    this.inMemoryConflicts.set(conflict.id, conflict);
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction([STORES.CONFLICTS], 'readwrite');
          tx.objectStore(STORES.CONFLICTS).put(conflict);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        } catch (err) {
          reject(err);
        }
      });
    }
    this.notifyListeners();
  }

  // =========================================================================
  // Step 7: Investigation Cases
  // =========================================================================

  public async getAllCases(): Promise<InvestigationCase[]> {
    await this.initDb();
    return Array.from(this.inMemoryCases.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public async getCase(id: string): Promise<InvestigationCase | null> {
    await this.initDb();
    return this.inMemoryCases.get(id) || null;
  }

  public async saveCase(caseObj: InvestigationCase): Promise<void> {
    this.inMemoryCases.set(caseObj.id, caseObj);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.INVESTIGATIONS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.INVESTIGATIONS], 'readwrite');
          tx.objectStore(STORES.INVESTIGATIONS).put(caseObj);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  public async deleteCase(id: string): Promise<void> {
    this.inMemoryCases.delete(id);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.INVESTIGATIONS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.INVESTIGATIONS], 'readwrite');
          tx.objectStore(STORES.INVESTIGATIONS).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  // =========================================================================
  // Step 7: Claims & Conclusion Ledger
  // =========================================================================

  public async getAllClaims(): Promise<InvestigationClaim[]> {
    await this.initDb();
    return Array.from(this.inMemoryClaims.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public async getClaimsForCase(caseId: string): Promise<InvestigationClaim[]> {
    await this.initDb();
    return Array.from(this.inMemoryClaims.values()).filter((c) => c.caseId === caseId);
  }

  public async saveClaim(claim: InvestigationClaim): Promise<void> {
    this.inMemoryClaims.set(claim.id, claim);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.CLAIMS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.CLAIMS], 'readwrite');
          tx.objectStore(STORES.CLAIMS).put(claim);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  public async deleteClaim(id: string): Promise<void> {
    this.inMemoryClaims.delete(id);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.CLAIMS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.CLAIMS], 'readwrite');
          tx.objectStore(STORES.CLAIMS).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  // =========================================================================
  // Step 7: Evidence Relationships
  // =========================================================================

  public async getAllEvidenceRelationships(): Promise<EvidenceRelationship[]> {
    await this.initDb();
    return Array.from(this.inMemoryEvidenceRelationships.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public async saveEvidenceRelationship(rel: EvidenceRelationship): Promise<void> {
    this.inMemoryEvidenceRelationships.set(rel.id, rel);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.EVIDENCE_RELATIONSHIPS], 'readwrite');
          tx.objectStore(STORES.EVIDENCE_RELATIONSHIPS).put(rel);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  public async deleteEvidenceRelationship(id: string): Promise<void> {
    this.inMemoryEvidenceRelationships.delete(id);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.EVIDENCE_RELATIONSHIPS], 'readwrite');
          tx.objectStore(STORES.EVIDENCE_RELATIONSHIPS).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  // =========================================================================
  // Step 8: AI Investigation Results Persistence
  // =========================================================================

  public async getAllAiInvestigationResults(filter?: {
    caseId?: string;
    traceObjectId?: string;
    mode?: string;
  }): Promise<SavedInvestigationResult[]> {
    await this.initDb();
    let results = Array.from(this.inMemoryAiInvestigations.values());

    if (filter) {
      if (filter.caseId) {
        results = results.filter((r) => r.caseId === filter.caseId);
      }
      if (filter.traceObjectId) {
        results = results.filter((r) => r.traceObjectId === filter.traceObjectId);
      }
      if (filter.mode) {
        results = results.filter((r) => r.mode === filter.mode);
      }
    }

    return results.sort(
      (a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime()
    );
  }

  public async getAiInvestigationResult(id: string): Promise<SavedInvestigationResult | null> {
    await this.initDb();
    return this.inMemoryAiInvestigations.get(id) || null;
  }

  public async saveAiInvestigationResult(result: SavedInvestigationResult): Promise<void> {
    this.inMemoryAiInvestigations.set(result.id, result);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.AI_INVESTIGATIONS], 'readwrite');
          tx.objectStore(STORES.AI_INVESTIGATIONS).put(result);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    auditLog.recordEvent({
      action: 'evidence_created',
      targetResourceId: result.id,
      dataClassification: 'USER_PROVIDED',
      description: `Saved AI investigation analysis in mode '${result.mode}' (${result.providerMode}).`,
      metadata: {
        investigationId: result.id,
        mode: result.mode,
        providerMode: result.providerMode,
        recordCount: result.selectedRecordIds.length,
      },
      status: 'success',
    });

    this.notifyListeners();
  }

  public async deleteAiInvestigationResult(id: string): Promise<boolean> {
    const existed = this.inMemoryAiInvestigations.delete(id);
    const db = await this.getDb();
    if (db && db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.AI_INVESTIGATIONS], 'readwrite');
          tx.objectStore(STORES.AI_INVESTIGATIONS).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
    return existed;
  }

  public async resolveConflict(conflictId: string, resolutionNote = ''): Promise<void> {
    const conflict = this.inMemoryConflicts.get(conflictId);
    if (!conflict) return;
    conflict.status = 'RESOLVED';
    conflict.resolutionNote = resolutionNote;
    conflict.resolvedAt = new Date().toISOString();
    await this.saveConflict(conflict);
    auditLog.recordEvent({
      action: 'conflict_resolved',
      targetResourceId: conflict.id,
      dataClassification: 'USER_PROVIDED',
      description: `Conflict '${conflict.id}' on field '${conflict.field}' was explicitly resolved by user.`,
      metadata: { conflictId: conflict.id, field: conflict.field },
      status: 'success',
    });
  }

  /**
   * Refreshes an existing trace by recording a new observation (Step 5 Section 8, 17).
   */
  public async addObservationToTrace(
    traceId: string,
    observation: Observation,
    newEvidence: EvidenceItem[] = [],
    newEvents: TraceEvent[] = []
  ): Promise<TraceObject | null> {
    await this.initDb();
    const trace = this.inMemoryTraces.get(traceId);
    if (!trace) return null;

    // Update trace observation timestamps and counts
    trace.lastObservedAt = observation.capturedAt;
    trace.observationCount = (trace.observationCount || 1) + 1;
    trace.evidenceCount += newEvidence.length;
    trace.eventCount += newEvents.length;

    // Add sourceId to sourceIds if not present
    const defaultSrc = trace.sourceId || trace.originSourceId || 'USER_PROVIDED';
    const srcIds = new Set<string>((trace.sourceIds || [defaultSrc]).filter((s): s is string => Boolean(s)));
    srcIds.add(observation.sourceId);
    trace.sourceIds = Array.from(srcIds);

    // Save observation in memory
    this.inMemoryObservations.set(observation.id, observation);
    for (const ev of newEvidence) {
      this.inMemoryEvidence.set(ev.id, ev);
    }
    for (const evt of newEvents) {
      this.inMemoryEvents.set(evt.id, evt);
    }

    // Detect conflicts across all observations for this trace
    const allObs = Array.from(this.inMemoryObservations.values()).filter((o) => o.traceObjectId === traceId);
    const conflicts = detectSourceConflicts(trace, allObs);
    for (const c of conflicts) {
      if (!this.inMemoryConflicts.has(c.id)) {
        this.inMemoryConflicts.set(c.id, c);
        auditLog.recordEvent({
          action: 'conflict_detected',
          targetResourceId: c.id,
          dataClassification: 'USER_PROVIDED',
          description: `Conflict detected on field '${c.field}' between source '${c.sourceA}' and '${c.sourceB}'.`,
          metadata: { field: c.field, sourceA: c.sourceA, sourceB: c.sourceB },
          status: 'success',
        });
      }
    }

    // Persist changes to IndexedDB
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(
            [STORES.TRACES, STORES.EVIDENCE, STORES.EVENTS, STORES.OBSERVATIONS, STORES.CONFLICTS],
            'readwrite'
          );
          tx.objectStore(STORES.TRACES).put(trace);
          tx.objectStore(STORES.OBSERVATIONS).put(observation);
          for (const ev of newEvidence) {
            tx.objectStore(STORES.EVIDENCE).put(ev);
          }
          for (const evt of newEvents) {
            tx.objectStore(STORES.EVENTS).put(evt);
          }
          for (const c of conflicts) {
            tx.objectStore(STORES.CONFLICTS).put(c);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    // Rebuild and update graph with new observations and evidence
    try {
      const allEv = await this.getEvidenceForTrace(traceId);
      const allEvt = await this.getEventsForTrace(traceId);
      const built = buildGraphForTrace({
        trace,
        evidence: allEv,
        events: allEvt,
        observations: allObs,
      });
      await graphStore.saveGraph(built.nodes, built.edges);
    } catch (err) {
      console.warn('[RETRACE_STORAGE] Graph update warning:', err);
    }

    auditLog.recordEvent({
      action: 'observation_created',
      sourceId: observation.sourceId,
      targetResourceId: observation.id,
      dataClassification: 'USER_PROVIDED',
      description: `Recorded new observation for trace '${trace.name}' (${traceId}) from source '${observation.sourceId}'.`,
      metadata: { observationId: observation.id, traceId },
      status: 'success',
    });

    this.notifyListeners();
    return trace;
  }

  /**
   * Deterministic local trace search (Step 5 Section 20).
   * Searches by: display name, canonical URL, external ID, SHA-256, object ID, source, object type.
   * ZERO external API or AI calls.
   */
  public async searchTraces(query: string): Promise<TraceSearchResult[]> {
    await this.initDb();
    const q = query.trim().toLowerCase();
    if (!q) {
      return (await this.getAllTraces()).map((t) => ({
        trace: t,
        matchField: 'displayName',
        matchValue: t.displayName || t.name,
        relevanceScore: 1.0,
      }));
    }

    const results: TraceSearchResult[] = [];
    for (const trace of this.inMemoryTraces.values()) {
      let matched = false;

      // Match Object ID
      if (trace.id.toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'id', matchValue: trace.id, relevanceScore: 1.0 });
        matched = true;
      }
      // Match Display Name or name
      else if ((trace.displayName || trace.name).toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'displayName', matchValue: trace.displayName || trace.name, relevanceScore: 0.9 });
        matched = true;
      }
      // Match Canonical Identity or Canonical URL
      else if (trace.canonicalIdentity?.toLowerCase().includes(q) || trace.canonicalUrl?.toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'canonicalIdentity', matchValue: trace.canonicalIdentity || trace.canonicalUrl || '', relevanceScore: 0.85 });
        matched = true;
      }
      // Match SHA-256
      else if (trace.sha256?.toLowerCase().includes(q) || trace.integrityHash?.toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'sha256', matchValue: trace.sha256 || trace.integrityHash || '', relevanceScore: 0.8 });
        matched = true;
      }
      // Match External ID
      else if (trace.externalId?.toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'externalId', matchValue: trace.externalId, relevanceScore: 0.75 });
        matched = true;
      }
      // Match Source ID
      else if (trace.sourceId?.toLowerCase().includes(q) || trace.originSourceId?.toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'sourceId', matchValue: trace.sourceId || trace.originSourceId || '', relevanceScore: 0.7 });
        matched = true;
      }
      // Match Object Type
      else if (String(trace.objectType).toLowerCase().includes(q)) {
        results.push({ trace, matchField: 'objectType', matchValue: String(trace.objectType), relevanceScore: 0.65 });
        matched = true;
      }

      if (!matched && trace.metadata) {
        for (const [k, v] of Object.entries(trace.metadata)) {
          if (String(v).toLowerCase().includes(q)) {
            results.push({ trace, matchField: 'externalId', matchValue: `${k}: ${v}`, relevanceScore: 0.6 });
            break;
          }
        }
      }
    }

    return results.sort((a, b) => b.relevanceScore - a.relevanceScore);
  }

  /**
   * Retrieves a single trace by ID.
   */
  public async getTraceById(traceId: string): Promise<TraceObject | null> {
    if (this.inMemoryTraces.has(traceId)) {
      return this.inMemoryTraces.get(traceId) || null;
    }

    const db = await this.getDb();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction([STORES.TRACES], 'readonly');
        const store = tx.objectStore(STORES.TRACES);
        const req = store.get(traceId);

        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  /**
   * Retrieves a single trace by ID (alias for getTraceById).
   */
  public async getTrace(traceId: string): Promise<TraceObject | null> {
    return this.getTraceById(traceId);
  }

  /**
   * Retrieves diagnostic storage health metadata.
   */
  public getStorageDiagnostics(): {
    isInitialized: boolean;
    traceCount: number;
    evidenceCount: number;
    eventCount: number;
    observationCount: number;
    casesCount: number;
    claimsCount: number;
    isInMemoryOnly: boolean;
  } {
    return {
      isInitialized: this.isInitialized,
      traceCount: this.inMemoryTraces.size,
      evidenceCount: this.inMemoryEvidence.size,
      eventCount: this.inMemoryEvents.size,
      observationCount: this.inMemoryObservations.size,
      casesCount: this.inMemoryCases.size,
      claimsCount: this.inMemoryClaims.size,
      isInMemoryOnly: typeof window === 'undefined' || !window.indexedDB,
    };
  }

  /**
   * Retrieves all real user traces.
   */
  public async getAllTraces(): Promise<TraceObject[]> {
    await this.initDb();
    return Array.from(this.inMemoryTraces.values()).sort(
      (a, b) => new Date(b.firstObservedAt || 0).getTime() - new Date(a.firstObservedAt || 0).getTime()
    );
  }

  /**
   * Retrieves all real evidence items.
   */
  public async getAllEvidence(): Promise<EvidenceItem[]> {
    await this.initDb();
    return Array.from(this.inMemoryEvidence.values()).sort(
      (a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
    );
  }

  /**
   * Retrieves evidence linked to a specific trace object.
   */
  public async getEvidenceForTrace(traceId: string): Promise<EvidenceItem[]> {
    await this.initDb();
    return Array.from(this.inMemoryEvidence.values()).filter(
      (e) => e.traceObjectId === traceId
    );
  }

  /**
   * Retrieves all real timeline events.
   */
  public async getAllEvents(): Promise<TraceEvent[]> {
    await this.initDb();
    return Array.from(this.inMemoryEvents.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  /**
   * Retrieves all real timeline events normalized into Step 6 HistoricalEvent model.
   */
  public async getAllHistoricalEvents(): Promise<HistoricalEvent[]> {
    await this.initDb();
    const all = Array.from(this.inMemoryEvents.values());
    const traceMap = this.inMemoryTraces;
    return all.map((ev) => normalizeHistoricalEvent(ev, traceMap.get(ev.objectId) || null));
  }

  /**
   * Retrieves timeline events for a specific trace object.
   */
  public async getEventsForTrace(traceId: string): Promise<TraceEvent[]> {
    await this.initDb();
    return Array.from(this.inMemoryEvents.values())
      .filter((e) => e.objectId === traceId)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  /**
   * Retrieves timeline events for a specific trace object normalized into Step 6 HistoricalEvent model.
   */
  public async getHistoricalEventsForTrace(traceId: string): Promise<HistoricalEvent[]> {
    await this.initDb();
    const trace = this.inMemoryTraces.get(traceId) || null;
    const evts = Array.from(this.inMemoryEvents.values()).filter((e) => e.objectId === traceId);
    return normalizeHistoricalEvents(evts, trace);
  }

  /**
   * Saves or updates a single timeline event with deduplication.
   */
  public async saveEvent(event: TraceEvent): Promise<void> {
    this.inMemoryEvents.set(event.id, event);
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.EVENTS], 'readwrite');
          tx.objectStore(STORES.EVENTS).put(event);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  /**
   * Saves multiple timeline events with stable deduplication.
   */
  public async saveEvents(events: TraceEvent[]): Promise<void> {
    for (const evt of events) {
      this.inMemoryEvents.set(evt.id, evt);
    }
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORES.EVENTS], 'readwrite');
          const store = tx.objectStore(STORES.EVENTS);
          for (const evt of events) {
            store.put(evt);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notifyListeners();
  }

  /**
   * Saves a new trace bundle (TraceObject + initial EvidenceItem + CAPTURED TraceEvent).
   * Records audit logs for trace_created, file_observed, and evidence_created.
   */
  public async saveTraceBundle(bundle: {
    trace: TraceObject;
    evidence: EvidenceItem;
    event: TraceEvent;
  }): Promise<void> {
    const { trace, evidence, event } = bundle;

    // Check for duplicate digest
    if (trace.sha256) {
      const existing = await this.findTraceBySha256(trace.sha256);
      if (existing) {
        throw new Error(
          `[DUPLICATE_TRACE_DETECTED] An existing trace for SHA-256 '${trace.sha256.slice(0, 16)}...' already exists (${existing.name}).`
        );
      }
    }

    // Step 5: Ensure identity and display name are populated
    const resolved = resolveDigitalObjectIdentity({
      objectType: trace.objectType,
      sourceType: trace.sourceId || trace.originSourceId,
      name: trace.name,
      displayName: trace.displayName,
      url: trace.canonicalUrl,
      sha256: trace.sha256,
      metadata: trace.metadata,
      externalIdentifiers: trace.externalIdentifiers,
    });
    if (!trace.displayName) trace.displayName = resolved.displayName;
    if (!trace.canonicalIdentity) trace.canonicalIdentity = resolved.canonicalIdentity;
    if (!trace.identityFingerprint) trace.identityFingerprint = resolved.identityFingerprint;
    if (!trace.identityStatus) trace.identityStatus = resolved.status;
    if (!trace.sourceIds || trace.sourceIds.length === 0) {
      trace.sourceIds = [trace.sourceId || trace.originSourceId || 'USER_PROVIDED'];
    }
    if (trace.observationCount === undefined) {
      trace.observationCount = 1;
    }

    // Primary observation
    const primaryObs: Observation = {
      id: `obs-primary-${trace.id}`,
      traceObjectId: trace.id,
      sourceId: trace.sourceId || trace.originSourceId || 'USER_PROVIDED',
      sourceName: 'User Provided File',
      capturedAt: trace.capturedAt || trace.firstObservedAt || new Date().toISOString(),
      sourceEventTime: trace.createdAt !== 'UNKNOWN' ? trace.createdAt : null,
      evidenceIds: [evidence.id],
      epistemicState: trace.epistemicState || 'OBSERVED',
      status: 'ACTIVE',
      isDemo: trace.isDemo,
      metadata: trace.metadata,
    };

    // Persist atomically to IndexedDB FIRST so failed writes never leave partial in-memory records
    const db = await this.getDb();
    if (db) {
      const tx = db.transaction(
        [STORES.TRACES, STORES.EVIDENCE, STORES.EVENTS, STORES.OBSERVATIONS],
        'readwrite'
      );
      tx.objectStore(STORES.TRACES).put(trace);
      tx.objectStore(STORES.EVIDENCE).put(evidence);
      tx.objectStore(STORES.EVENTS).put(event);
      tx.objectStore(STORES.OBSERVATIONS).put(primaryObs);

      await waitForTransaction(tx, DEFAULT_DB_OP_TIMEOUT_MS);
    }

    // Commit to in-memory cache only after IndexedDB transaction succeeds (or in SSR/fallback mode)
    this.inMemoryTraces.set(trace.id, trace);
    this.inMemoryEvidence.set(evidence.id, evidence);
    this.inMemoryEvents.set(event.id, event);
    this.inMemoryObservations.set(primaryObs.id, primaryObs);

    // Record audit events without raw content or secrets
    auditLog.recordEvent({
      action: 'file_observed',
      sourceId: trace.sourceId || 'USER_PROVIDED',
      sourceName: 'User Provided File',
      targetResourceId: trace.id,
      dataClassification: 'USER_PROVIDED',
      description: `Observed local user file '${trace.name}' (${trace.mimeType}, ${trace.size || trace.metadata?.size || 'unknown'} bytes).`,
      metadata: {
        filename: trace.name,
        sizeBytes: trace.size || 0,
        sha256Fingerprint: trace.sha256?.slice(0, 16) || '',
        epistemicState: trace.epistemicState || 'OBSERVED',
      },
      status: 'success',
    });

    auditLog.recordEvent({
      action: 'evidence_created',
      sourceId: evidence.sourceId,
      sourceName: evidence.sourceName,
      targetResourceId: evidence.id,
      dataClassification: 'USER_PROVIDED',
      description: `Created initial evidence record '${evidence.id}' for trace '${trace.id}'.`,
      metadata: {
        evidenceId: evidence.id,
        traceObjectId: trace.id,
        hashAlgorithm: evidence.hashAlgorithm || 'SHA-256',
        integrityStatus: evidence.integrityStatus || 'SHA-256 computed',
      },
      status: 'success',
    });

    auditLog.recordEvent({
      action: 'trace_created',
      sourceId: trace.sourceId || 'USER_PROVIDED',
      sourceName: 'Local User Artifact',
      targetResourceId: trace.id,
      dataClassification: 'USER_PROVIDED',
      description: `Initialized trace capsule for '${trace.name}' under local sandbox perimeter.`,
      metadata: {
        traceId: trace.id,
        objectType: trace.objectType,
        epistemicState: trace.epistemicState || 'OBSERVED',
      },
      status: 'success',
    });

    // Generate and persist graph nodes and edges
    try {
      const builtGraph = buildGraphForTrace({
        trace,
        evidence: [evidence],
        events: [event],
      });
      await graphStore.saveGraph(builtGraph.nodes, builtGraph.edges);
    } catch (err) {
      console.warn('[RETRACE_STORAGE] Graph generation warning:', err);
    }

    this.notifyListeners();
  }

  /**
   * Saves a Wikipedia trace bundle containing a TraceObject and multiple EvidenceItems and TraceEvents.
   */
  public async saveWikipediaTraceBundle(bundle: {
    trace: TraceObject;
    evidence: EvidenceItem[];
    events: TraceEvent[];
  }): Promise<void> {
    const { trace, evidence, events } = bundle;

    // Step 5: Ensure identity and display name are populated
    const resolved = resolveDigitalObjectIdentity({
      objectType: trace.objectType,
      sourceType: trace.sourceId || trace.originSourceId,
      name: trace.name,
      displayName: trace.displayName,
      url: trace.canonicalUrl,
      sha256: trace.sha256,
      metadata: trace.metadata,
      externalIdentifiers: trace.externalIdentifiers,
    });
    if (!trace.displayName) trace.displayName = resolved.displayName;
    if (!trace.canonicalIdentity) trace.canonicalIdentity = resolved.canonicalIdentity;
    if (!trace.identityFingerprint) trace.identityFingerprint = resolved.identityFingerprint;
    if (!trace.identityStatus) trace.identityStatus = resolved.status;
    if (!trace.sourceIds || trace.sourceIds.length === 0) {
      trace.sourceIds = [trace.sourceId || trace.originSourceId || 'WIKIPEDIA_PUBLIC'];
    }
    if (trace.observationCount === undefined) {
      trace.observationCount = 1;
    }

    // Save in memory cache
    this.inMemoryTraces.set(trace.id, trace);
    for (const ev of evidence) {
      this.inMemoryEvidence.set(ev.id, ev);
    }
    for (const evt of events) {
      this.inMemoryEvents.set(evt.id, evt);
    }

    // Primary observation
    const primaryObs: Observation = {
      id: `obs-primary-${trace.id}`,
      traceObjectId: trace.id,
      sourceId: trace.sourceId || trace.originSourceId || 'WIKIPEDIA_PUBLIC',
      sourceName: trace.metadata?.['Source Classification']
        ? String(trace.metadata['Source Classification'])
        : trace.sourceId || 'Authorized Source',
      capturedAt: trace.capturedAt || trace.firstObservedAt || new Date().toISOString(),
      sourceEventTime: trace.earliestRevisionDate || trace.createdAt || null,
      evidenceIds: evidence.map((e) => e.id),
      epistemicState: trace.epistemicState || 'OBSERVED',
      status: 'ACTIVE',
      isDemo: trace.isDemo,
      metadata: trace.metadata,
    };
    this.inMemoryObservations.set(primaryObs.id, primaryObs);

    // Save in IndexedDB
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        try {
          const tx = db.transaction(
            [STORES.TRACES, STORES.EVIDENCE, STORES.EVENTS, STORES.OBSERVATIONS],
            'readwrite'
          );
          tx.objectStore(STORES.TRACES).put(trace);
          const evStore = tx.objectStore(STORES.EVIDENCE);
          for (const ev of evidence) {
            evStore.put(ev);
          }
          const eventStore = tx.objectStore(STORES.EVENTS);
          for (const evt of events) {
            eventStore.put(evt);
          }
          tx.objectStore(STORES.OBSERVATIONS).put(primaryObs);

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        } catch (err) {
          console.warn('[RETRACE_STORAGE] Wikipedia bundle transaction write warning:', err);
          resolve(); // Memory cache is retained
        }
      });
    }

    // Generate and persist Wikipedia graph nodes and edges
    try {
      const builtGraph = buildGraphForTrace({
        trace,
        evidence,
        events,
      });
      await graphStore.saveGraph(builtGraph.nodes, builtGraph.edges);
    } catch (err) {
      console.warn('[RETRACE_STORAGE] Wikipedia graph generation warning:', err);
    }

    this.notifyListeners();
  }

  /**
   * Deletes a trace object and cascades deletion to linked evidence and events.
   * Records audit event for trace_deleted.
   */
  public async deleteTrace(traceId: string): Promise<boolean> {
    const trace = this.inMemoryTraces.get(traceId);
    if (!trace) {
      return false;
    }

    // Find linked evidence IDs
    const linkedEvidenceIds: string[] = [];
    for (const [evId, ev] of this.inMemoryEvidence.entries()) {
      if (ev.traceObjectId === traceId) {
        linkedEvidenceIds.push(evId);
        this.inMemoryEvidence.delete(evId);
      }
    }

    // Find linked event IDs
    const linkedEventIds: string[] = [];
    for (const [eventId, ev] of this.inMemoryEvents.entries()) {
      if (ev.objectId === traceId) {
        linkedEventIds.push(eventId);
        this.inMemoryEvents.delete(eventId);
      }
    }

    // Step 5: Find linked observation IDs
    const linkedObsIds: string[] = [];
    for (const [obsId, obs] of this.inMemoryObservations.entries()) {
      if (obs.traceObjectId === traceId) {
        linkedObsIds.push(obsId);
        this.inMemoryObservations.delete(obsId);
      }
    }

    // Step 5: Find linked conflict IDs
    const linkedConflictIds: string[] = [];
    for (const [confId, conf] of this.inMemoryConflicts.entries()) {
      if (conf.traceObjectId === traceId) {
        linkedConflictIds.push(confId);
        this.inMemoryConflicts.delete(confId);
      }
    }

    // Step 7: Prune relationships, claims, and unlink cases
    const purgedRelIds: string[] = [];
    for (const [relId, rel] of this.inMemoryEvidenceRelationships.entries()) {
      if (
        rel.sourceId === traceId ||
        rel.targetId === traceId ||
        linkedEvidenceIds.includes(rel.sourceId) ||
        linkedEvidenceIds.includes(rel.targetId) ||
        rel.supportingEvidenceIds.some((evId) => linkedEvidenceIds.includes(evId))
      ) {
        purgedRelIds.push(relId);
        this.inMemoryEvidenceRelationships.delete(relId);
      }
    }

    const purgedClaimIds: string[] = [];
    for (const [claimId, cl] of this.inMemoryClaims.entries()) {
      if (cl.associatedTraceIds.includes(traceId)) {
        const remaining = cl.associatedTraceIds.filter((t) => t !== traceId);
        if (remaining.length === 0) {
          purgedClaimIds.push(claimId);
          this.inMemoryClaims.delete(claimId);
        } else {
          cl.associatedTraceIds = remaining;
          cl.updatedAt = new Date().toISOString();
        }
      }
    }

    for (const [, c] of this.inMemoryCases.entries()) {
      if (c.associatedTraceIds.includes(traceId)) {
        c.associatedTraceIds = c.associatedTraceIds.filter((t) => t !== traceId);
        c.selectedEvidenceIds = c.selectedEvidenceIds.filter((e) => !linkedEvidenceIds.includes(e));
        c.updatedAt = new Date().toISOString();
      }
    }

    const purgedAiResultIds: string[] = [];
    for (const [aiId, aiResult] of this.inMemoryAiInvestigations.entries()) {
      if (aiResult.traceObjectId === traceId) {
        purgedAiResultIds.push(aiId);
        this.inMemoryAiInvestigations.delete(aiId);
      }
    }

    this.inMemoryTraces.delete(traceId);

    // Delete from IndexedDB
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const storeList: string[] = [
            STORES.TRACES,
            STORES.EVIDENCE,
            STORES.EVENTS,
            STORES.OBSERVATIONS,
            STORES.CONFLICTS,
          ];
          if (db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) storeList.push(STORES.EVIDENCE_RELATIONSHIPS);
          if (db.objectStoreNames.contains(STORES.CLAIMS)) storeList.push(STORES.CLAIMS);
          if (db.objectStoreNames.contains(STORES.INVESTIGATIONS)) storeList.push(STORES.INVESTIGATIONS);
          if (db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) storeList.push(STORES.AI_INVESTIGATIONS);

          const tx = db.transaction(storeList, 'readwrite');
          tx.objectStore(STORES.TRACES).delete(traceId);
          for (const evId of linkedEvidenceIds) {
            tx.objectStore(STORES.EVIDENCE).delete(evId);
          }
          for (const eventId of linkedEventIds) {
            tx.objectStore(STORES.EVENTS).delete(eventId);
          }
          for (const obsId of linkedObsIds) {
            tx.objectStore(STORES.OBSERVATIONS).delete(obsId);
          }
          for (const confId of linkedConflictIds) {
            tx.objectStore(STORES.CONFLICTS).delete(confId);
          }
          if (db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) {
            const relStore = tx.objectStore(STORES.EVIDENCE_RELATIONSHIPS);
            for (const rId of purgedRelIds) relStore.delete(rId);
          }
          if (db.objectStoreNames.contains(STORES.CLAIMS)) {
            const clStore = tx.objectStore(STORES.CLAIMS);
            for (const cId of purgedClaimIds) clStore.delete(cId);
          }
          if (db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) {
            const aiStore = tx.objectStore(STORES.AI_INVESTIGATIONS);
            for (const aId of purgedAiResultIds) aiStore.delete(aId);
          }
          if (db.objectStoreNames.contains(STORES.INVESTIGATIONS)) {
            const caseStore = tx.objectStore(STORES.INVESTIGATIONS);
            for (const c of this.inMemoryCases.values()) {
              caseStore.put(c);
            }
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    // Cascade delete graph records
    try {
      await graphStore.deleteTraceGraph(traceId);
    } catch (err) {
      console.warn('[RETRACE_STORAGE] Graph cascade delete error:', err);
    }

    // Record audit event
    auditLog.recordEvent({
      action: 'trace_deleted',
      targetResourceId: traceId,
      dataClassification: 'USER_PROVIDED',
      description: `Trace '${trace.name}' (${traceId}) and all linked evidence records were deleted by user.`,
      metadata: {
        deletedTraceId: traceId,
        purgedEvidenceCount: linkedEvidenceIds.length,
        purgedEventsCount: linkedEventIds.length,
        purgedObservationsCount: linkedObsIds.length,
        purgedConflictsCount: linkedConflictIds.length,
      },
      status: 'success',
    });

    this.notifyListeners();
    return true;
  }

  /**
   * Clears all traces from the store (Danger Zone wipe).
   */
  public async clearAll(): Promise<void> {
    const count = this.inMemoryTraces.size;
    this.inMemoryTraces.clear();
    this.inMemoryEvidence.clear();
    this.inMemoryEvents.clear();
    this.inMemoryObservations.clear();
    this.inMemoryConflicts.clear();
    this.inMemoryCases.clear();
    this.inMemoryClaims.clear();
    this.inMemoryEvidenceRelationships.clear();
    this.inMemoryAiInvestigations.clear();

    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const storeList: string[] = [
            STORES.TRACES,
            STORES.EVIDENCE,
            STORES.EVENTS,
            STORES.OBSERVATIONS,
            STORES.CONFLICTS,
          ];
          if (db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) storeList.push(STORES.EVIDENCE_RELATIONSHIPS);
          if (db.objectStoreNames.contains(STORES.CLAIMS)) storeList.push(STORES.CLAIMS);
          if (db.objectStoreNames.contains(STORES.INVESTIGATIONS)) storeList.push(STORES.INVESTIGATIONS);
          if (db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) storeList.push(STORES.AI_INVESTIGATIONS);

          const tx = db.transaction(storeList, 'readwrite');
          tx.objectStore(STORES.TRACES).clear();
          tx.objectStore(STORES.EVIDENCE).clear();
          tx.objectStore(STORES.EVENTS).clear();
          tx.objectStore(STORES.OBSERVATIONS).clear();
          tx.objectStore(STORES.CONFLICTS).clear();
          if (db.objectStoreNames.contains(STORES.EVIDENCE_RELATIONSHIPS)) tx.objectStore(STORES.EVIDENCE_RELATIONSHIPS).clear();
          if (db.objectStoreNames.contains(STORES.CLAIMS)) tx.objectStore(STORES.CLAIMS).clear();
          if (db.objectStoreNames.contains(STORES.INVESTIGATIONS)) tx.objectStore(STORES.INVESTIGATIONS).clear();
          if (db.objectStoreNames.contains(STORES.AI_INVESTIGATIONS)) tx.objectStore(STORES.AI_INVESTIGATIONS).clear();

          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    try {
      await graphStore.clearAll();
    } catch (err) {
      console.warn('[RETRACE_STORAGE] Graph clearAll error:', err);
    }

    auditLog.recordEvent({
      action: 'data_deleted',
      dataClassification: 'SENSITIVE',
      description: `User purged all ${count} trace object(s) and associated records from local storage.`,
      metadata: {
        purgedTraceCount: count,
      },
      status: 'success',
    });

    this.notifyListeners();
  }
}

export const traceStore = new LocalTraceStore();
