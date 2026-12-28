/**
 * RETRACE File Ingestion & IndexedDB Deadlock Regression Test Suite
 *
 * Covers the confirmed root cause (graphStore DB_VERSION=2 vs traceStore DB_VERSION=6
 * blocking IndexedDB open indefinitely during HASHING duplicate lookup) as well as
 * full local file ingestion scenarios: JPG, PNG, larger image, PDF, TXT, duplicate,
 * unsupported, corrupted, unreadable, cancellation, timeout, hashing failure, and
 * retry recovery with real SHA-256 verification against node:crypto.
 */

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { processLocalFileArtifact, FileProcessingStep } from '../../traceEngine';
import { traceStore } from '../../storage/traceStore';
import {
  VAULT_DB_NAME,
  VAULT_DB_VERSION,
  VAULT_STORES,
  openVaultDb,
  closeVaultDb,
} from '../../storage/vaultDb';
import { graphStore } from '../../graph/graphStore';

function expectedSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function createSliceableMockFile(
  name: string,
  type: string,
  bytes: Uint8Array,
  options?: {
    onFullRead?: () => void;
    onSliceRead?: (start?: number, end?: number) => void;
    throwOnRead?: Error;
  }
) {
  return {
    name,
    type,
    size: bytes.byteLength,
    slice: (start?: number, end?: number) => ({
      arrayBuffer: async (): Promise<ArrayBuffer> => {
        options?.onSliceRead?.(start, end);
        if (options?.throwOnRead) throw options.throwOnRead;
        const sliced = bytes.slice(start ?? 0, end ?? bytes.byteLength);
        return sliced.buffer.slice(sliced.byteOffset, sliced.byteOffset + sliced.byteLength);
      },
    }),
    arrayBuffer: async (): Promise<ArrayBuffer> => {
      options?.onFullRead?.();
      if (options?.throwOnRead) throw options.throwOnRead;
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    },
  };
}

function makeFakeJpeg(sizeBytes: number): Uint8Array {
  const buf = new Uint8Array(Math.max(sizeBytes, 16));
  // Valid JPEG SOI + APP0 header
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  buf[4] = 0x00;
  buf[5] = 0x10;
  buf[6] = 0x4a; // J
  buf[7] = 0x46; // F
  buf[8] = 0x49; // I
  buf[9] = 0x46; // F
  buf[10] = 0x00;
  // Deterministic content fill
  for (let i = 11; i < buf.length - 2; i++) {
    buf[i] = (i * 31 + 17) & 0xff;
  }
  // JPEG EOI
  buf[buf.length - 2] = 0xff;
  buf[buf.length - 1] = 0xd9;
  return buf;
}

function makeFakePng(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  ]);
}

function createStepRecorder() {
  const steps: FileProcessingStep[] = [];
  return {
    steps,
    onStep: (step: FileProcessingStep) => steps.push(step),
  };
}

/**
 * Minimal in-memory mock IndexedDB that faithfully enforces version-upgrade
 * blocking when another connection is held open without closing on versionchange.
 */
function createMockIndexedDb(options?: {
  initialVersion?: number;
  simulateExternalBlocker?: boolean;
  failNextWriteTx?: Error;
}) {
  let currentVersion = options?.initialVersion ?? 0;
  const openCalls: { name: string; version?: number }[] = [];
  const storeNames = new Set<string>();
  const data = new Map<string, Map<string, Record<string, unknown>>>();
  let blockedCount = 0;

  const ensureStore = (name: string) => {
    storeNames.add(name);
    if (!data.has(name)) {
      data.set(name, new Map());
    }
  };

  let failWriteRemaining = options?.failNextWriteTx ? 1 : 0;

  const makeDb = (): IDBDatabase => {
    const db = {
      name: VAULT_DB_NAME,
      get version() {
        return currentVersion;
      },
      objectStoreNames: {
        contains: (name: string) => storeNames.has(name),
      } as DOMStringList,
      onversionchange: null as ((ev: Event) => unknown) | null,
      onclose: null as ((ev: Event) => unknown) | null,
      close: () => {
        // closed cleanly
      },
      createObjectStore: (name: string) => {
        ensureStore(name);
        return {
          createIndex: () => ({}),
          indexNames: { contains: () => true },
        };
      },
      transaction: (stores: string[] | string, mode: IDBTransactionMode = 'readonly') => {
        const names = Array.isArray(stores) ? stores : [stores];
        const shouldFailWrite = mode === 'readwrite' && failWriteRemaining > 0;
        if (shouldFailWrite) {
          failWriteRemaining -= 1;
        }
        const pendingOps: (() => void)[] = [];
        const tx: Record<string, unknown> = {
          error: null,
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          abort: () => {
            tx.error = new Error('Transaction aborted');
            queueMicrotask(() => (tx.onabort as (() => void) | null)?.());
          },
          objectStore: (storeName: string) => {
            ensureStore(storeName);
            const map = data.get(storeName)!;
            const makeReq = <T,>(resultFn: () => T) => {
              const req: Record<string, unknown> = {
                result: undefined,
                error: null,
                onsuccess: null as (() => void) | null,
                onerror: null as (() => void) | null,
              };
              pendingOps.push(() => {
                req.result = resultFn();
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            };
            return {
              indexNames: { contains: () => true },
              index: (indexName: string) => ({
                get: (value: string) =>
                  makeReq(() => {
                    for (const row of map.values()) {
                      if (String(row[indexName] ?? '').toLowerCase() === String(value).toLowerCase()) {
                        return row;
                      }
                    }
                    return undefined;
                  }),
              }),
              get: (key: string) => makeReq(() => map.get(key)),
              getAll: () => makeReq(() => Array.from(map.values())),
              put: (val: Record<string, unknown>) => {
                if (!shouldFailWrite) {
                  pendingOps.push(() => {
                    map.set(String(val.id), val);
                  });
                }
                return {};
              },
              delete: (key: string) => {
                pendingOps.push(() => {
                  map.delete(String(key));
                });
                return {};
              },
              clear: () => {
                pendingOps.push(() => {
                  map.clear();
                });
                return {};
              },
            };
          },
        };

        // Execute operations asynchronously like real IndexedDB
        setTimeout(() => {
          if (shouldFailWrite) {
            tx.error = options?.failNextWriteTx || new Error('QuotaExceededError');
            (tx.onerror as (() => void) | null)?.();
            return;
          }
          void names;
          for (const op of pendingOps) op();
          (tx.oncomplete as (() => void) | null)?.();
        }, 5);

        return tx as unknown as IDBTransaction;
      },
    };
    return db as unknown as IDBDatabase;
  };

  const indexedDB = {
    open: (name: string, version?: number) => {
      openCalls.push({ name, version });
      const req: Record<string, unknown> = {
        result: null,
        error: null,
        transaction: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      setTimeout(() => {
        if (options?.simulateExternalBlocker) {
          blockedCount += 1;
          (req.onblocked as ((ev: Event) => void) | null)?.({} as Event);
          return;
        }
        if (version !== undefined && version < currentVersion) {
          req.error = { name: 'VersionError', message: `Requested version (${version}) is less than existing version (${currentVersion}).` };
          (req.onerror as ((ev: Event) => void) | null)?.({} as Event);
          return;
        }
        const db = makeDb();
        req.result = db;
        if (version !== undefined && version > currentVersion) {
          currentVersion = version;
          req.transaction = db.transaction(Array.from(storeNames), 'versionchange');
          (req.onupgradeneeded as ((ev: { target: typeof req }) => void) | null)?.({ target: req });
        }
        (req.onsuccess as ((ev: { target: typeof req }) => void) | null)?.({ target: req });
      }, 5);

      return req as unknown as IDBOpenDBRequest;
    },
  };

  return {
    indexedDB,
    openCalls,
    storeNames,
    data,
    getBlockedCount: () => blockedCount,
    getVersion: () => currentVersion,
  };
}

export async function runAllFileIngestionRegressionTests(): Promise<{
  passed: number;
  failed: number;
  results: { testName: string; passed: boolean; message?: string; durationMs?: number }[];
}> {
  const results: { testName: string; passed: boolean; message?: string; durationMs?: number }[] = [];
  const timings: Record<string, number> = {};

  function record(testName: string, passed: boolean, message?: string, durationMs?: number) {
    results.push({ testName, passed, message, durationMs });
    if (durationMs !== undefined) {
      timings[testName] = durationMs;
    }
  }

  // Ensure clean store before running
  await traceStore.clearAll();

  // 1. Structural regression: single DB version across traceStore & graphStore
  try {
    const graphSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/graph/graphStore.ts'),
      'utf8'
    );
    const traceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/storage/traceStore.ts'),
      'utf8'
    );
    const hasConflictingVersion =
      /DB_VERSION\s*=\s*2/.test(graphSrc) || /indexedDB\.open\(/.test(graphSrc) || /indexedDB\.open\(/.test(traceSrc);
    const usesSharedVault = graphSrc.includes('openVaultDb') && traceSrc.includes('openVaultDb');
    const passed = !hasConflictingVersion && usesSharedVault && VAULT_DB_VERSION === 6;
    record(
      'reg_1_single_shared_indexeddb_version',
      passed,
      passed
        ? `Both traceStore and graphStore share ${VAULT_DB_NAME} v${VAULT_DB_VERSION} via openVaultDb()`
        : 'FAILED: Conflicting DB_VERSION or duplicate indexedDB.open detected'
    );
  } catch (err) {
    record('reg_1_single_shared_indexeddb_version', false, String(err));
  }

  // 2. Concurrent openVaultDb() regression with mocked browser IndexedDB (zero deadlock, all 11 stores)
  const originalWindow = (globalThis as { window?: unknown }).window;
  try {
    closeVaultDb();
    const mock = createMockIndexedDb({ initialVersion: 0 });
    (globalThis as { window?: unknown }).window = {
      indexedDB: mock.indexedDB,
      dispatchEvent: () => true,
      CustomEvent: class CustomEvent {
        constructor(public type: string) {}
      },
    };

    const [db1, db2] = await Promise.all([openVaultDb(2000), openVaultDb(2000)]);
    const allStoresPresent = Object.values(VAULT_STORES).every((s) => mock.storeNames.has(s));
    const singleOpenOnly = mock.openCalls.length === 1 && mock.openCalls[0].version === VAULT_DB_VERSION;
    const passed = Boolean(
      db1 &&
        db2 &&
        db1 === db2 &&
        singleOpenOnly &&
        mock.getBlockedCount() === 0 &&
        allStoresPresent
    );
    record(
      'reg_2_concurrent_indexeddb_open_no_deadlock',
      passed,
      passed
        ? `Shared connection opened once at v${mock.getVersion()} with ${mock.storeNames.size} stores, 0 blocked events`
        : `FAILED: openCalls=${JSON.stringify(mock.openCalls)}, blocked=${mock.getBlockedCount()}, stores=${mock.storeNames.size}`
    );

    // Ensure onversionchange handler closes cleanly
    const versionChangeOk = typeof db1?.onversionchange === 'function';
    if (versionChangeOk && db1?.onversionchange) {
      db1.onversionchange({} as IDBVersionChangeEvent);
    }
    record(
      'reg_3_indexeddb_versionchange_handler_installed',
      versionChangeOk,
      versionChangeOk
        ? 'db.onversionchange handler registered and closes stale connection'
        : 'FAILED: Missing db.onversionchange handler'
    );
  } catch (err) {
    record('reg_2_concurrent_indexeddb_open_no_deadlock', false, String(err));
  } finally {
    closeVaultDb();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }

  // 4. Blocked IndexedDB open settles gracefully instead of hanging forever
  try {
    closeVaultDb();
    const blockedMock = createMockIndexedDb({ simulateExternalBlocker: true });
    (globalThis as { window?: unknown }).window = {
      indexedDB: blockedMock.indexedDB,
    };
    const t0 = Date.now();
    const db = await openVaultDb(3000);
    const elapsed = Date.now() - t0;
    const passed = db === null && blockedMock.getBlockedCount() === 1 && elapsed < 3500;
    record(
      'reg_4_indexeddb_blocked_never_hangs',
      passed,
      passed
        ? `Blocked IndexedDB open returned null safely in ${elapsed}ms instead of hanging`
        : `FAILED: db=${Boolean(db)}, blocked=${blockedMock.getBlockedCount()}, elapsed=${elapsed}ms`,
      elapsed
    );
  } catch (err) {
    record('reg_4_indexeddb_blocked_never_hangs', false, String(err));
  } finally {
    closeVaultDb();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }

  // 5. Small JPG ingestion + exact SHA-256 + exact 5-step sequence + single full read
  try {
    let fullReads = 0;
    let sliceReads = 0;
    const jpgBytes = makeFakeJpeg(4096);
    const jpgFile = createSliceableMockFile('photo-small.jpg', 'image/jpeg', jpgBytes, {
      onFullRead: () => { fullReads += 1; },
      onSliceRead: () => { sliceReads += 1; },
    });
    const rec = createStepRecorder();
    const res = await processLocalFileArtifact(jpgFile, rec.onStep);
    const digest = expectedSha256(jpgBytes);
    const expectedOrder = ['validating', 'hashing', 'creating_trace', 'sealing_evidence', 'complete'];
    const orderOk = JSON.stringify(rec.steps) === JSON.stringify(expectedOrder);
    const passed = Boolean(
      res.success &&
        res.trace?.sha256 === digest &&
        res.evidence?.sha256 === digest &&
        res.event?.lifecycle === 'captured' &&
        orderOk &&
        sliceReads === 1 &&
        fullReads === 1
    );
    record(
      'reg_5_small_jpg_all_stages_and_single_read',
      passed,
      passed
        ? `4KB JPG ingested in ${res.durationMs}ms (1 header slice + 1 full read), SHA-256 verified`
        : `FAILED: err=${res.error}, steps=${rec.steps.join('>')}, sliceReads=${sliceReads}, fullReads=${fullReads}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_5_small_jpg_all_stages_and_single_read', false, String(err));
  }

  // 6. PNG image ingestion + exact SHA-256
  try {
    const pngBytes = makeFakePng();
    const pngFile = createSliceableMockFile('capture.png', 'image/png', pngBytes);
    const rec = createStepRecorder();
    const res = await processLocalFileArtifact(pngFile, rec.onStep);
    const passed = Boolean(
      res.success &&
        res.trace?.sha256 === expectedSha256(pngBytes) &&
        res.trace?.objectType === 'image' &&
        rec.steps[rec.steps.length - 1] === 'complete'
    );
    record(
      'reg_6_png_image_ingestion',
      passed,
      passed ? `PNG ingested in ${res.durationMs}ms, SHA-256 verified` : `FAILED: ${res.error}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_6_png_image_ingestion', false, String(err));
  }

  // 7. Larger image within supported 10MB limit (5MB JPEG)
  try {
    const largeBytes = makeFakeJpeg(5 * 1024 * 1024);
    const largeFile = createSliceableMockFile('photo-5mb.jpeg', 'image/jpeg', largeBytes);
    const rec = createStepRecorder();
    const res = await processLocalFileArtifact(largeFile, rec.onStep);
    const passed = Boolean(
      res.success &&
        res.trace?.sha256 === expectedSha256(largeBytes) &&
        res.trace?.size === largeBytes.byteLength &&
        rec.steps.length === 5
    );
    record(
      'reg_7_large_5mb_jpeg_ingestion',
      passed,
      passed
        ? `5MB JPEG ingested in ${res.durationMs}ms (hash=${res.stageTimingsMs?.hashing}ms), SHA-256 verified`
        : `FAILED: ${res.error}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_7_large_5mb_jpeg_ingestion', false, String(err));
  }

  // 8. PDF document ingestion
  try {
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n%RETRACE forensic test document\n%%EOF');
    const pdfFile = createSliceableMockFile('evidence-report.pdf', 'application/pdf', pdfBytes);
    const res = await processLocalFileArtifact(pdfFile);
    const passed = Boolean(
      res.success &&
        res.trace?.sha256 === expectedSha256(pdfBytes) &&
        res.trace?.objectType === 'document'
    );
    record(
      'reg_8_pdf_ingestion',
      passed,
      passed ? `PDF ingested in ${res.durationMs}ms, SHA-256 verified` : `FAILED: ${res.error}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_8_pdf_ingestion', false, String(err));
  }

  // 9. Text file ingestion
  try {
    const txtBytes = new TextEncoder().encode('RETRACE forensic log line 1\nLine 2\n');
    const txtFile = createSliceableMockFile('notes.txt', 'text/plain', txtBytes);
    const res = await processLocalFileArtifact(txtFile);
    const passed = Boolean(
      res.success &&
        res.trace?.sha256 === expectedSha256(txtBytes) &&
        res.trace?.objectType === 'document'
    );
    record(
      'reg_9_txt_ingestion',
      passed,
      passed ? `TXT ingested in ${res.durationMs}ms, SHA-256 verified` : `FAILED: ${res.error}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_9_txt_ingestion', false, String(err));
  }

  // 10. Duplicate file detection (no duplicate trace created)
  try {
    const preCount = (await traceStore.getAllTraces()).length;
    const dupBytes = new TextEncoder().encode('RETRACE forensic log line 1\nLine 2\n');
    const dupFile = createSliceableMockFile('notes-duplicate.txt', 'text/plain', dupBytes);
    const res = await processLocalFileArtifact(dupFile);
    const postCount = (await traceStore.getAllTraces()).length;
    const passed = Boolean(!res.success && res.isDuplicate && res.existingTrace?.name === 'notes.txt' && preCount === postCount);
    record(
      'reg_10_duplicate_file_prevented',
      passed,
      passed
        ? `Duplicate detected cleanly in ${res.durationMs}ms; trace count unchanged (${postCount})`
        : `FAILED: isDuplicate=${res.isDuplicate}, pre=${preCount}, post=${postCount}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_10_duplicate_file_prevented', false, String(err));
  }

  // 11. Unsupported file rejected without reading bytes
  try {
    let readAttempted = false;
    const badFile = createSliceableMockFile('unknown.bin', 'application/octet-stream', new Uint8Array([1, 2, 3]), {
      onFullRead: () => { readAttempted = true; },
      onSliceRead: () => { readAttempted = true; },
    });
    const res = await processLocalFileArtifact(badFile);
    const passed = Boolean(!res.success && res.step === 'validating' && !readAttempted);
    record(
      'reg_11_unsupported_file_fast_reject',
      passed,
      passed ? 'Unsupported .bin rejected at validating without reading file bytes' : `FAILED: readAttempted=${readAttempted}, err=${res.error}`
    );
  } catch (err) {
    record('reg_11_unsupported_file_fast_reject', false, String(err));
  }

  // 12. Corrupted JPEG (text bytes with .jpg extension) rejected clearly
  try {
    const preCount = (await traceStore.getAllTraces()).length;
    const corruptBytes = new TextEncoder().encode('definitely not a valid jpeg image file');
    const corruptFile = createSliceableMockFile('corrupt.jpg', 'image/jpeg', corruptBytes);
    const res = await processLocalFileArtifact(corruptFile);
    const postCount = (await traceStore.getAllTraces()).length;
    const passed = Boolean(
      !res.success &&
        res.step === 'validating' &&
        /header|corrupted|signature/i.test(res.error || '') &&
        preCount === postCount
    );
    record(
      'reg_12_corrupted_jpg_rejected',
      passed,
      passed ? `Corrupted JPG rejected at validating: ${res.error}` : `FAILED: err=${res.error}`
    );
  } catch (err) {
    record('reg_12_corrupted_jpg_rejected', false, String(err));
  }

  // 13. Unreadable file surfaces explicit error instead of silently continuing
  try {
    const brokenFile = createSliceableMockFile('unreadable.txt', 'text/plain', new Uint8Array([65, 66, 67]), {
      throwOnRead: new Error('NotReadableError: Permission revoked'),
    });
    const res = await processLocalFileArtifact(brokenFile);
    const passed = Boolean(!res.success && res.step === 'validating' && /NotReadableError/i.test(res.error || ''));
    record(
      'reg_13_unreadable_file_error_reported',
      passed,
      passed ? `Unreadable file error reported at validating: ${res.error}` : `FAILED: err=${res.error}`
    );
  } catch (err) {
    record('reg_13_unreadable_file_error_reported', false, String(err));
  }

  // 14. Cancelled processing during hashing leaves zero partial records
  try {
    const preCount = (await traceStore.getAllTraces()).length;
    const cancelBytes = new TextEncoder().encode('cancel-me-mid-hash-payload-2026');
    const cancelFile = createSliceableMockFile('cancel-test.txt', 'text/plain', cancelBytes);
    const controller = new AbortController();
    const res = await processLocalFileArtifact(cancelFile, undefined, {
      signal: controller.signal,
      hashFn: async () => {
        setTimeout(() => controller.abort(), 15);
        return new Promise<string>(() => {
          // Intentionally never resolves
        });
      },
    });
    const postCount = (await traceStore.getAllTraces()).length;
    const passed = Boolean(!res.success && res.cancelled === true && res.step === 'hashing' && preCount === postCount);
    record(
      'reg_14_cancelled_processing_clean',
      passed,
      passed ? `Cancelled cleanly at hashing in ${res.durationMs}ms with zero orphan records` : `FAILED: ${JSON.stringify(res)}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_14_cancelled_processing_clean', false, String(err));
  }

  // 15. Simulated hashing failure reports clear error and retry succeeds
  try {
    const retryBytes = new TextEncoder().encode('retry-after-hash-failure-payload-2026');
    const retryFile = createSliceableMockFile('retry-hash.txt', 'text/plain', retryBytes);
    const preCount = (await traceStore.getAllTraces()).length;

    const failRes = await processLocalFileArtifact(retryFile, undefined, {
      hashFn: async () => {
        throw new Error('Simulated SubtleCrypto failure');
      },
    });
    const midCount = (await traceStore.getAllTraces()).length;

    const retryRes = await processLocalFileArtifact(retryFile);
    const postCount = (await traceStore.getAllTraces()).length;

    const passed = Boolean(
      !failRes.success &&
        failRes.step === 'hashing' &&
        /Simulated SubtleCrypto failure/i.test(failRes.error || '') &&
        midCount === preCount &&
        retryRes.success &&
        retryRes.trace?.sha256 === expectedSha256(retryBytes) &&
        postCount === preCount + 1
    );
    record(
      'reg_15_simulated_hashing_failure_and_retry',
      passed,
      passed
        ? 'Hashing failure reported clearly with zero orphan records; retry succeeded with verified SHA-256'
        : `FAILED: failRes=${failRes.error}, retryRes=${retryRes.error}`
    );
  } catch (err) {
    record('reg_15_simulated_hashing_failure_and_retry', false, String(err));
  }

  // 16. Simulated hung hashing times out cleanly instead of hanging forever
  try {
    const hangBytes = new TextEncoder().encode('timeout-hash-payload-2026');
    const hangFile = createSliceableMockFile('timeout.txt', 'text/plain', hangBytes);
    const res = await processLocalFileArtifact(hangFile, undefined, {
      timeoutMs: 80,
      hashFn: () => new Promise<string>(() => { /* intentionally hung */ }),
    });
    const passed = Boolean(!res.success && res.timedOut === true && res.step === 'hashing');
    record(
      'reg_16_hung_hashing_timeout',
      passed,
      passed ? `Hung hashing timed out safely in ${res.durationMs}ms` : `FAILED: ${JSON.stringify(res)}`,
      res.durationMs
    );
  } catch (err) {
    record('reg_16_hung_hashing_timeout', false, String(err));
  }

  // 17. Failed IndexedDB write rolls back / does not pollute in-memory cache (retry succeeds cleanly)
  try {
    closeVaultDb();
    const failWriteMock = createMockIndexedDb({
      initialVersion: 0,
      failNextWriteTx: new Error('QuotaExceededError: Mock disk full'),
    });
    (globalThis as { window?: unknown }).window = {
      indexedDB: failWriteMock.indexedDB,
      dispatchEvent: () => true,
      CustomEvent: class CustomEvent {
        constructor(public type: string) {}
      },
    };
    const atomicBytes = makeFakeJpeg(1024);
    const atomicFile = createSliceableMockFile('atomic-write.jpg', 'image/jpeg', atomicBytes);
    const preCount = (await traceStore.getAllTraces()).length;

    const failSave = await processLocalFileArtifact(atomicFile);
    const midCount = (await traceStore.getAllTraces()).length;

    // Retry should NOT hit a false duplicate from a partial cache entry!
    const retrySave = await processLocalFileArtifact(atomicFile);
    const postCount = (await traceStore.getAllTraces()).length;

    const passed = Boolean(
      !failSave.success &&
        failSave.step === 'sealing_evidence' &&
        midCount === preCount &&
        retrySave.success &&
        !retrySave.isDuplicate &&
        postCount === preCount + 1
    );
    record(
      'reg_17_atomic_idb_write_no_partial_records',
      passed,
      passed
        ? 'Failed IDB write left zero partial cache records; retry succeeded without false duplicate'
        : `FAILED: failSave=${failSave.error}, mid=${midCount}, pre=${preCount}, retry=${retrySave.error}, post=${postCount}`
    );
  } catch (err) {
    record('reg_17_atomic_idb_write_no_partial_records', false, String(err));
  } finally {
    closeVaultDb();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }

  // Silence unused import warning for graphStore in case TS checks
  void graphStore;

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;
  return { passed: passedCount, failed: failedCount, results };
}
