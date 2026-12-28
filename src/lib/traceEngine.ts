/**
 * RETRACE Local Trace Engine
 *
 * Implements Step 1 Core Workflow:
 * User Upload → Validate File → Read File Locally → Calculate SHA-256 →
 * Create Trace Object → Create Evidence Record → Create Initial Timeline Event →
 * Store in IndexedDB → Return Trace Bundle.
 *
 * Epistemic Rules:
 * - epistemicState = OBSERVED: The user-provided file bytes were directly observed at capture time.
 * - UNKNOWN: Used for unestablished metadata (e.g. creation date, author). Never fabricated.
 * - SHA-256: Labeled as 'Integrity fingerprint', NEVER as 'Authenticity proof'.
 * - Local-only: File buffer is discarded immediately after hashing. Zero cloud upload.
 */

import { TraceObject, EvidenceItem, TraceEvent } from '@/types';
import { validateFileArtifact } from '@/lib/security/fileValidator';
import { computeSha256, generateSecureRandomId } from '@/lib/security/crypto';
import { traceStore } from '@/lib/storage/traceStore';

export type FileProcessingStep =
  | 'validating'
  | 'hashing'
  | 'creating_trace'
  | 'sealing_evidence'
  | 'complete';

export interface ProcessFileOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  storageTimeoutMs?: number;
  hashFn?: (
    data: string | Uint8Array | ArrayBuffer,
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ) => Promise<string>;
}

export interface ProcessFileResult {
  success: boolean;
  isDuplicate?: boolean;
  cancelled?: boolean;
  timedOut?: boolean;
  existingTrace?: TraceObject;
  trace?: TraceObject;
  evidence?: EvidenceItem;
  event?: TraceEvent;
  error?: string;
  step?: FileProcessingStep;
  durationMs?: number;
  stageTimingsMs?: Partial<
    Record<'validating' | 'hashing' | 'duplicate_check' | 'creating_trace' | 'sealing_evidence', number>
  >;
}

export type LocalFileLike =
  | File
  | {
      name: string;
      size: number;
      type: string;
      arrayBuffer: () => Promise<ArrayBufferLike>;
      slice?: (start?: number, end?: number) => { arrayBuffer: () => Promise<ArrayBufferLike> };
    };

const DEFAULT_READ_HASH_TIMEOUT_MS = 15000;
const DEFAULT_STORAGE_TIMEOUT_MS = 10000;
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: string }).name === 'AbortError';
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /timed out/i.test(err.message);
}

function checkAborted(signal: AbortSignal | undefined, step: FileProcessingStep, startTime: number, stageTimingsMs: ProcessFileResult['stageTimingsMs']): ProcessFileResult | null {
  if (!signal?.aborted) return null;
  return {
    success: false,
    cancelled: true,
    error: 'File processing was cancelled.',
    step,
    durationMs: Math.round((nowMs() - startTime) * 100) / 100,
    stageTimingsMs,
  };
}

function runWithTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  timeoutMessage: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('File processing was cancelled.', 'AbortError'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(timeoutMessage));
      }, timeoutMs);
    }

    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

function resolveObjectType(mimeType: string, filename: string): TraceObject['objectType'] {
  const lowerName = filename.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (
    lowerMime.startsWith('image/') ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.webp') ||
    lowerName.endsWith('.gif')
  ) {
    return 'image';
  }

  if (
    lowerMime === 'application/pdf' ||
    lowerMime.startsWith('text/') ||
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md')
  ) {
    return 'document';
  }

  if (
    lowerMime === 'text/csv' ||
    lowerMime === 'application/json' ||
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.json')
  ) {
    return 'dataset';
  }

  return 'file';
}

/**
 * Validates, hashes, and registers a local user file into the RETRACE engine.
 */
export async function processLocalFileArtifact(
  file: LocalFileLike,
  onStepProgress?: (step: FileProcessingStep) => void,
  options?: ProcessFileOptions
): Promise<ProcessFileResult> {
  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_READ_HASH_TIMEOUT_MS;
  const storageTimeoutMs = options?.storageTimeoutMs ?? DEFAULT_STORAGE_TIMEOUT_MS;
  const hashFn = options?.hashFn ?? computeSha256;

  const totalStart = nowMs();
  const stageTimingsMs: NonNullable<ProcessFileResult['stageTimingsMs']> = {};

  const abortedBeforeStart = checkAborted(signal, 'validating', totalStart, stageTimingsMs);
  if (abortedBeforeStart) return abortedBeforeStart;

  // Step 1: Validating
  const validateStart = nowMs();
  onStepProgress?.('validating');

  // 1a. Validate metadata first (size, extension, dangerous types) before reading bytes
  const metadataValidation = validateFileArtifact({
    name: file.name,
    size: file.size,
    type: file.type,
  });

  if (!metadataValidation.valid) {
    stageTimingsMs.validating = Math.round((nowMs() - validateStart) * 100) / 100;
    return {
      success: false,
      error: metadataValidation.reason || 'File validation failed.',
      step: 'validating',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }

  // 1b. Read first 64 bytes for magic signature inspection (avoid double full-file read)
  let headerBytes: Uint8Array | undefined;
  let cachedFullBuffer: ArrayBufferLike | null = null;
  try {
    if (typeof file.slice === 'function') {
      const headerBuffer = await runWithTimeoutAndAbort(
        file.slice(0, 64).arrayBuffer(),
        timeoutMs,
        signal,
        `Reading file header timed out after ${Math.round(timeoutMs / 1000)}s.`
      );
      headerBytes = new Uint8Array(headerBuffer);
    } else {
      cachedFullBuffer = await runWithTimeoutAndAbort(
        file.arrayBuffer(),
        timeoutMs,
        signal,
        `Reading file bytes timed out after ${Math.round(timeoutMs / 1000)}s.`
      );
      headerBytes = new Uint8Array(cachedFullBuffer.slice(0, 64));
    }
  } catch (err) {
    stageTimingsMs.validating = Math.round((nowMs() - validateStart) * 100) / 100;
    if (isAbortError(err)) {
      return {
        success: false,
        cancelled: true,
        error: 'File processing was cancelled.',
        step: 'validating',
        durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
        stageTimingsMs,
      };
    }
    return {
      success: false,
      timedOut: isTimeoutError(err),
      error: `Failed to read file bytes: ${err instanceof Error ? err.message : String(err)}`,
      step: 'validating',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }

  const validation = validateFileArtifact(
    {
      name: file.name,
      size: file.size,
      type: file.type,
    },
    headerBytes
  );
  stageTimingsMs.validating = Math.round((nowMs() - validateStart) * 100) / 100;

  if (!validation.valid) {
    cachedFullBuffer = null;
    return {
      success: false,
      error: validation.reason || 'File validation failed.',
      step: 'validating',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }

  const abortedAfterValidate = checkAborted(signal, 'validating', totalStart, stageTimingsMs);
  if (abortedAfterValidate) return abortedAfterValidate;

  // Step 2: Hashing
  const hashStart = nowMs();
  onStepProgress?.('hashing');
  let sha256Digest: string;

  try {
    const fullBuffer =
      cachedFullBuffer ??
      (await runWithTimeoutAndAbort(
        file.arrayBuffer(),
        timeoutMs,
        signal,
        `Reading file bytes timed out after ${Math.round(timeoutMs / 1000)}s.`
      ));
    cachedFullBuffer = null;

    const hashInput =
      typeof ArrayBuffer !== 'undefined' && fullBuffer instanceof ArrayBuffer
        ? fullBuffer
        : new Uint8Array(fullBuffer);

    sha256Digest = await runWithTimeoutAndAbort(
      hashFn(hashInput, { signal, timeoutMs }),
      timeoutMs,
      signal,
      `SHA-256 hashing timed out after ${Math.round(timeoutMs / 1000)}s.`
    );

    if (typeof sha256Digest !== 'string' || !SHA256_HEX_REGEX.test(sha256Digest)) {
      throw new Error('Computed SHA-256 digest is invalid.');
    }
    sha256Digest = sha256Digest.toLowerCase();
    // Buffer is automatically collected by GC. Never retained permanently.
  } catch (err) {
    cachedFullBuffer = null;
    stageTimingsMs.hashing = Math.round((nowMs() - hashStart) * 100) / 100;
    if (isAbortError(err)) {
      return {
        success: false,
        cancelled: true,
        error: 'File hashing was cancelled.',
        step: 'hashing',
        durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
        stageTimingsMs,
      };
    }
    return {
      success: false,
      timedOut: isTimeoutError(err),
      error: `Cryptographic digest calculation failed: ${err instanceof Error ? err.message : String(err)}`,
      step: 'hashing',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }
  stageTimingsMs.hashing = Math.round((nowMs() - hashStart) * 100) / 100;

  const abortedAfterHash = checkAborted(signal, 'hashing', totalStart, stageTimingsMs);
  if (abortedAfterHash) return abortedAfterHash;

  // Step 2.5: Duplicate Detection (with bounded timeout & explicit error handling)
  const dupStart = nowMs();
  let existingTrace: TraceObject | null = null;
  try {
    existingTrace = await runWithTimeoutAndAbort(
      traceStore.findTraceBySha256(sha256Digest),
      storageTimeoutMs,
      signal,
      `Duplicate check against local vault timed out after ${Math.round(storageTimeoutMs / 1000)}s.`
    );
  } catch (err) {
    stageTimingsMs.duplicate_check = Math.round((nowMs() - dupStart) * 100) / 100;
    if (isAbortError(err)) {
      return {
        success: false,
        cancelled: true,
        error: 'File processing was cancelled.',
        step: 'hashing',
        durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
        stageTimingsMs,
      };
    }
    return {
      success: false,
      timedOut: isTimeoutError(err),
      error: `Local vault duplicate lookup failed: ${err instanceof Error ? err.message : String(err)}`,
      step: 'hashing',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }
  stageTimingsMs.duplicate_check = Math.round((nowMs() - dupStart) * 100) / 100;

  if (existingTrace) {
    return {
      success: false,
      isDuplicate: true,
      existingTrace,
      error: `Existing trace detected with identical SHA-256 integrity fingerprint (${existingTrace.name}).`,
      step: 'hashing',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }

  const abortedBeforeCreate = checkAborted(signal, 'creating_trace', totalStart, stageTimingsMs);
  if (abortedBeforeCreate) return abortedBeforeCreate;

  // Step 3: Creating Trace Object
  const createStart = nowMs();
  onStepProgress?.('creating_trace');
  const captureTimeIso = new Date().toISOString();
  const traceId = `trace-${generateSecureRandomId(8)}`;
  const objectType = resolveObjectType(file.type, validation.sanitizedFilename);

  const traceObject: TraceObject = {
    id: traceId,
    name: validation.sanitizedFilename,
    objectType,
    type: objectType === 'image' || objectType === 'dataset' ? 'file' : (objectType as TraceObject['type']),
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    // Epistemic invariant: Filesystem creation date cannot be reliably determined by browser APIs.
    // Explicitly designate as 'UNKNOWN' rather than fabricating a timestamp.
    createdAt: 'UNKNOWN',
    capturedAt: captureTimeIso,
    sha256: sha256Digest,
    epistemicState: 'OBSERVED',
    sourceId: 'USER_PROVIDED',
    isDemo: false,
    originSourceId: 'USER_PROVIDED',
    firstObservedAt: captureTimeIso,
    lastObservedAt: captureTimeIso,
    integrityHash: sha256Digest,
    verificationStatus: 'observed',
    metadata: {
      'Source Classification': 'USER_PROVIDED',
      'Integrity Fingerprint': sha256Digest,
      'Capture Environment': 'Local Browser Sandbox',
      'Epistemic Certainty': 'OBSERVED (Direct file intake)',
      'Filesystem Creation Date': 'UNKNOWN (Not established)',
      'MIME Type': file.type || 'application/octet-stream',
      'Byte Size': `${file.size} bytes`,
    },
    eventCount: 1,
    evidenceCount: 1,
  };
  stageTimingsMs.creating_trace = Math.round((nowMs() - createStart) * 100) / 100;

  const abortedBeforeSeal = checkAborted(signal, 'sealing_evidence', totalStart, stageTimingsMs);
  if (abortedBeforeSeal) return abortedBeforeSeal;

  // Step 4: Sealing Evidence Record
  const sealStart = nowMs();
  onStepProgress?.('sealing_evidence');
  const evidenceId = `EV-${generateSecureRandomId(4).toUpperCase()}${generateSecureRandomId(4).toUpperCase()}`;

  const evidenceRecord: EvidenceItem = {
    id: evidenceId,
    traceObjectId: traceId,
    sourceId: 'USER_PROVIDED',
    sourceName: 'User Provided File',
    capturedAt: captureTimeIso,
    eventTime: null, // Unknown - no historical timestamp verified
    evidenceType: 'user_file_observation',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    hash: sha256Digest,
    sha256: sha256Digest,
    hashAlgorithm: 'SHA-256',
    byteSize: file.size,
    size: file.size,
    mimeType: file.type || 'application/octet-stream',
    rawPayloadSummary: `Local file observed: '${validation.sanitizedFilename}' (${file.size} bytes). SHA-256 computed in memory.`,
    provenanceChain: [
      'User client local filesystem',
      'In-browser SubtleCrypto SHA-256 seal',
      'IndexedDB isolated local vault',
    ],
    integrityStatus: 'SHA-256 computed',
    integrityNotice: 'The file bytes were observed and hashed at capture time.',
    isDemo: false,
  };

  // Step 5: Initial Timeline Event (CAPTURED)
  const eventId = `evt-${generateSecureRandomId(6)}`;
  const initialEvent: TraceEvent = {
    id: eventId,
    objectId: traceId,
    lifecycle: 'captured',
    title: 'CAPTURED',
    description: `File '${validation.sanitizedFilename}' was directly provided by user and sealed with SHA-256 integrity fingerprint.`,
    timestamp: captureTimeIso,
    observedAt: captureTimeIso,
    sourceId: 'USER_PROVIDED',
    sourceName: 'User Provided',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    actorOrOrigin: 'Local User Session',
    evidenceIds: [evidenceId],
    isDemo: false,
  };

  // Store atomically in persistent local storage before advancing to 'complete'
  try {
    await runWithTimeoutAndAbort(
      traceStore.saveTraceBundle({
        trace: traceObject,
        evidence: evidenceRecord,
        event: initialEvent,
      }),
      storageTimeoutMs,
      signal,
      `Saving sealed evidence to local vault timed out after ${Math.round(storageTimeoutMs / 1000)}s.`
    );
  } catch (err) {
    stageTimingsMs.sealing_evidence = Math.round((nowMs() - sealStart) * 100) / 100;
    if (isAbortError(err)) {
      return {
        success: false,
        cancelled: true,
        error: 'Saving evidence was cancelled.',
        step: 'sealing_evidence',
        durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
        stageTimingsMs,
      };
    }
    const errMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      timedOut: isTimeoutError(err),
      error: `Failed to seal and persist evidence: ${errMsg}`,
      step: 'sealing_evidence',
      durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
      stageTimingsMs,
    };
  }
  stageTimingsMs.sealing_evidence = Math.round((nowMs() - sealStart) * 100) / 100;

  onStepProgress?.('complete');

  return {
    success: true,
    trace: traceObject,
    evidence: evidenceRecord,
    event: initialEvent,
    step: 'complete',
    durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
    stageTimingsMs,
  };
}
