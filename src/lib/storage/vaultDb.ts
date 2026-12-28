/**
 * RETRACE Unified IndexedDB Vault Manager
 *
 * Single source of truth for the `retrace_local_vault_v1` IndexedDB database.
 *
 * Root cause fix:
 * Previously, `graphStore.ts` opened `retrace_local_vault_v1` at DB_VERSION = 2
 * while `traceStore.ts` opened the SAME database at DB_VERSION = 6 without
 * `onversionchange` or `onblocked` handlers. Because `traceStore.ts` imports
 * `graphStore.ts`, ESM evaluated `graphStore.ts` first—holding an open v2
 * connection that permanently blocked `traceStore`'s v6 upgrade and caused
 * local file ingestion to hang indefinitely at `HASHING` during duplicate
 * lookup (`traceStore.findTraceBySha256`).
 *
 * Guarantees:
 * - Single shared DB_NAME, DB_VERSION, and IDBDatabase connection across all stores.
 * - Preserves 100% of existing IndexedDB object stores, indexes, and user data.
 * - Handles `onversionchange`, `onclose`, `onblocked`, and open timeouts safely.
 * - Provides bounded timeout helpers for IDB transactions and requests.
 */

export const VAULT_DB_NAME = 'retrace_local_vault_v1';
export const VAULT_DB_VERSION = 6;

export const VAULT_STORES = {
  TRACES: 'trace_objects',
  EVIDENCE: 'evidence_records',
  EVENTS: 'timeline_events',
  OBSERVATIONS: 'trace_observations',
  CONFLICTS: 'source_conflicts',
  INVESTIGATIONS: 'investigation_cases',
  CLAIMS: 'investigation_claims',
  EVIDENCE_RELATIONSHIPS: 'evidence_relationships',
  AI_INVESTIGATIONS: 'ai_investigation_results',
  GRAPH_NODES: 'graph_nodes',
  GRAPH_EDGES: 'graph_edges',
} as const;

export const DEFAULT_DB_OPEN_TIMEOUT_MS = 8000;
export const DEFAULT_DB_BLOCKED_GRACE_MS = 2000;
export const DEFAULT_DB_OP_TIMEOUT_MS = 10000;

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedDbInstance: IDBDatabase | null = null;
let lastVaultOpenError: string | null = null;

function clearCachedConnection(): void {
  cachedDbInstance = null;
  cachedDbPromise = null;
}

export function getLastVaultOpenError(): string | null {
  return lastVaultOpenError;
}

/**
 * Ensures all RETRACE object stores and indexes exist without deleting existing data.
 */
function ensureVaultSchema(db: IDBDatabase, tx: IDBTransaction | null): void {
  if (!db.objectStoreNames.contains(VAULT_STORES.TRACES)) {
    const traceStore = db.createObjectStore(VAULT_STORES.TRACES, { keyPath: 'id' });
    traceStore.createIndex('sha256', 'sha256', { unique: false });
    traceStore.createIndex('canonicalIdentity', 'canonicalIdentity', { unique: false });
    traceStore.createIndex('identityFingerprint', 'identityFingerprint', { unique: false });
  } else if (tx) {
    const traceStore = tx.objectStore(VAULT_STORES.TRACES);
    if (!traceStore.indexNames.contains('sha256')) {
      traceStore.createIndex('sha256', 'sha256', { unique: false });
    }
    if (!traceStore.indexNames.contains('canonicalIdentity')) {
      traceStore.createIndex('canonicalIdentity', 'canonicalIdentity', { unique: false });
    }
    if (!traceStore.indexNames.contains('identityFingerprint')) {
      traceStore.createIndex('identityFingerprint', 'identityFingerprint', { unique: false });
    }
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.EVIDENCE)) {
    const evStore = db.createObjectStore(VAULT_STORES.EVIDENCE, { keyPath: 'id' });
    evStore.createIndex('traceObjectId', 'traceObjectId', { unique: false });
    evStore.createIndex('hash', 'hash', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.EVENTS)) {
    const eventStore = db.createObjectStore(VAULT_STORES.EVENTS, { keyPath: 'id' });
    eventStore.createIndex('objectId', 'objectId', { unique: false });
    eventStore.createIndex('sourceId', 'sourceId', { unique: false });
    eventStore.createIndex('lifecycle', 'lifecycle', { unique: false });
    eventStore.createIndex('timestamp', 'timestamp', { unique: false });
  } else if (tx) {
    const eventStore = tx.objectStore(VAULT_STORES.EVENTS);
    if (!eventStore.indexNames.contains('sourceId')) {
      eventStore.createIndex('sourceId', 'sourceId', { unique: false });
    }
    if (!eventStore.indexNames.contains('lifecycle')) {
      eventStore.createIndex('lifecycle', 'lifecycle', { unique: false });
    }
    if (!eventStore.indexNames.contains('timestamp')) {
      eventStore.createIndex('timestamp', 'timestamp', { unique: false });
    }
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.OBSERVATIONS)) {
    const obsStore = db.createObjectStore(VAULT_STORES.OBSERVATIONS, { keyPath: 'id' });
    obsStore.createIndex('traceObjectId', 'traceObjectId', { unique: false });
    obsStore.createIndex('sourceId', 'sourceId', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.CONFLICTS)) {
    const conflictStore = db.createObjectStore(VAULT_STORES.CONFLICTS, { keyPath: 'id' });
    conflictStore.createIndex('traceObjectId', 'traceObjectId', { unique: false });
    conflictStore.createIndex('status', 'status', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.GRAPH_NODES)) {
    const nodeStore = db.createObjectStore(VAULT_STORES.GRAPH_NODES, { keyPath: 'id' });
    nodeStore.createIndex('nodeType', 'nodeType', { unique: false });
    nodeStore.createIndex('traceObjectId', 'traceObjectId', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.GRAPH_EDGES)) {
    const edgeStore = db.createObjectStore(VAULT_STORES.GRAPH_EDGES, { keyPath: 'id' });
    edgeStore.createIndex('fromNodeId', 'fromNodeId', { unique: false });
    edgeStore.createIndex('toNodeId', 'toNodeId', { unique: false });
    edgeStore.createIndex('relationshipType', 'relationshipType', { unique: false });
    edgeStore.createIndex('traceObjectId', 'traceObjectId', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.INVESTIGATIONS)) {
    const caseStore = db.createObjectStore(VAULT_STORES.INVESTIGATIONS, { keyPath: 'id' });
    caseStore.createIndex('status', 'status', { unique: false });
    caseStore.createIndex('updatedAt', 'updatedAt', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.CLAIMS)) {
    const claimStore = db.createObjectStore(VAULT_STORES.CLAIMS, { keyPath: 'id' });
    claimStore.createIndex('caseId', 'caseId', { unique: false });
    claimStore.createIndex('reviewStatus', 'reviewStatus', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.EVIDENCE_RELATIONSHIPS)) {
    const relStore = db.createObjectStore(VAULT_STORES.EVIDENCE_RELATIONSHIPS, { keyPath: 'id' });
    relStore.createIndex('sourceId', 'sourceId', { unique: false });
    relStore.createIndex('targetId', 'targetId', { unique: false });
    relStore.createIndex('relationshipType', 'relationshipType', { unique: false });
  }

  if (!db.objectStoreNames.contains(VAULT_STORES.AI_INVESTIGATIONS)) {
    const aiStore = db.createObjectStore(VAULT_STORES.AI_INVESTIGATIONS, { keyPath: 'id' });
    aiStore.createIndex('caseId', 'caseId', { unique: false });
    aiStore.createIndex('traceObjectId', 'traceObjectId', { unique: false });
    aiStore.createIndex('mode', 'mode', { unique: false });
    aiStore.createIndex('generatedAt', 'generatedAt', { unique: false });
  }
}

/**
 * Opens (or reuses) the single shared IndexedDB connection for the RETRACE vault.
 * Returns null in SSR/Node environments without IndexedDB or when opening fails/times out.
 */
export async function openVaultDb(timeoutMs = DEFAULT_DB_OPEN_TIMEOUT_MS): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return null;
  }

  if (cachedDbInstance) {
    return cachedDbInstance;
  }

  if (!cachedDbPromise) {
    cachedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
      let settled = false;
      let openTimer: ReturnType<typeof setTimeout> | null = null;
      let blockedTimer: ReturnType<typeof setTimeout> | null = null;

      const clearTimers = () => {
        if (openTimer !== null) {
          clearTimeout(openTimer);
          openTimer = null;
        }
        if (blockedTimer !== null) {
          clearTimeout(blockedTimer);
          blockedTimer = null;
        }
      };

      const finish = (db: IDBDatabase | null, errorMessage?: string) => {
        if (settled) {
          // If the DB eventually opened after timeout, close it cleanly so it never blocks others.
          if (db) {
            try {
              db.close();
            } catch {
              // ignore close error
            }
          }
          return;
        }
        settled = true;
        clearTimers();
        if (db) {
          lastVaultOpenError = null;
          cachedDbInstance = db;
          resolve(db);
        } else {
          lastVaultOpenError = errorMessage || 'IndexedDB unavailable.';
          clearCachedConnection();
          resolve(null);
        }
      };

      openTimer = setTimeout(() => {
        console.warn(
          `[RETRACE_STORAGE] IndexedDB open timed out after ${timeoutMs}ms. Falling back so operations do not hang.`
        );
        finish(
          null,
          `Local IndexedDB vault did not respond within ${Math.round(timeoutMs / 1000)}s. Close other RETRACE tabs and retry.`
        );
      }, timeoutMs);

      try {
        const req = window.indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);

        req.onupgradeneeded = (e) => {
          const openReq = e.target as IDBOpenDBRequest;
          ensureVaultSchema(openReq.result, openReq.transaction);
        };

        req.onblocked = () => {
          console.warn(
            `[RETRACE_STORAGE] IndexedDB upgrade to v${VAULT_DB_VERSION} is blocked by an open connection.`
          );
          if (blockedTimer === null) {
            blockedTimer = setTimeout(() => {
              finish(
                null,
                'Local IndexedDB vault upgrade is blocked by another open tab or stale connection. Please reload or close other RETRACE tabs and retry.'
              );
            }, DEFAULT_DB_BLOCKED_GRACE_MS);
          }
        };

        req.onsuccess = () => {
          const db = req.result;

          db.onversionchange = () => {
            console.warn(
              '[RETRACE_STORAGE] IndexedDB version change detected. Closing connection to prevent deadlock.'
            );
            try {
              db.close();
            } catch {
              // ignore close error
            }
            if (cachedDbInstance === db) {
              clearCachedConnection();
            }
          };

          db.onclose = () => {
            if (cachedDbInstance === db) {
              clearCachedConnection();
            }
          };

          finish(db);
        };

        req.onerror = () => {
          const errName = req.error?.name || 'UnknownError';
          const errMsg = req.error?.message || 'IndexedDB open error.';
          console.warn(`[RETRACE_STORAGE] IndexedDB open error (${errName}): ${errMsg}`);
          finish(null, `IndexedDB open error (${errName}): ${errMsg}`);
        };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn('[RETRACE_STORAGE] IndexedDB unavailable:', errMsg);
        finish(null, `IndexedDB unavailable: ${errMsg}`);
      }
    });
  }

  return cachedDbPromise;
}

/**
 * Closes and resets the cached IndexedDB connection.
 */
export function closeVaultDb(): void {
  if (cachedDbInstance) {
    try {
      cachedDbInstance.close();
    } catch {
      // ignore close error
    }
  }
  clearCachedConnection();
}

/**
 * Awaits an IndexedDB transaction commit with explicit error, abort, and timeout handling.
 */
export function waitForTransaction(
  tx: IDBTransaction,
  timeoutMs = DEFAULT_DB_OP_TIMEOUT_MS
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        tx.abort();
      } catch {
        // ignore abort error
      }
      reject(new Error(`Local database transaction timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);

    const done = (err?: Error | DOMException | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        reject(err instanceof Error ? err : new Error(String(err) || 'IndexedDB transaction failed.'));
      } else {
        resolve();
      }
    };

    tx.oncomplete = () => done();
    tx.onerror = () => done(tx.error || new Error('IndexedDB transaction error.'));
    tx.onabort = () => done(tx.error || new Error('IndexedDB transaction was aborted.'));
  });
}

/**
 * Awaits an IndexedDB request result with explicit error and timeout handling.
 */
export function waitForRequest<T>(
  req: IDBRequest<T>,
  timeoutMs = DEFAULT_DB_OP_TIMEOUT_MS
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Local database query timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);

    req.onsuccess = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(req.result);
    };

    req.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(req.error || new Error('IndexedDB request failed.'));
    };
  });
}
