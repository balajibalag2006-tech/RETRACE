/**
 * RETRACE Cryptographic Foundations
 * Standard Web Crypto API wrapper for local tamper-evidence and byte integrity.
 *
 * CRITICAL EPISTEMIC NOTICE:
 * A SHA-256 digest proves the integrity of the hashed bytes, NOT the truth
 * of the underlying event or statement.
 *
 * DO NOT IMPLEMENT CUSTOM CRYPTOGRAPHIC ALGORITHMS.
 * Standard Web Crypto (SubtleCrypto) is utilized exclusively.
 */

export const SHA256_INTEGRITY_NOTICE =
  'A SHA-256 digest proves integrity of the hashed bytes, not the truth of the underlying event.' as const;

export interface HashOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export const DEFAULT_HASH_TIMEOUT_MS = 30000;

/**
 * Computes a standard SHA-256 hex digest for a string, Uint8Array, or ArrayBuffer.
 * Uses native SubtleCrypto with optional timeout and cancellation support.
 */
export async function computeSha256(
  data: string | Uint8Array | ArrayBuffer,
  options?: HashOptions
): Promise<string> {
  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_HASH_TIMEOUT_MS;

  if (signal?.aborted) {
    throw new DOMException('Hashing was cancelled by user.', 'AbortError');
  }

  const subtle = getSubtleCrypto();

  let buffer: ArrayBuffer;
  if (typeof data === 'string') {
    const encoded = new TextEncoder().encode(data);
    buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
  } else if (data instanceof Uint8Array) {
    if (
      data.byteOffset === 0 &&
      data.byteLength === data.buffer.byteLength &&
      typeof ArrayBuffer !== 'undefined' &&
      data.buffer instanceof ArrayBuffer
    ) {
      buffer = data.buffer;
    } else {
      buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    }
  } else {
    buffer = data;
  }

  const digestPromise = subtle.digest('SHA-256', buffer);

  const hashBuffer = await raceWithTimeoutAndAbort(
    digestPromise,
    timeoutMs,
    signal,
    `SHA-256 hashing timed out after ${Math.round(timeoutMs / 1000)}s.`,
    'Hashing was cancelled by user.'
  );

  const hashArray = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < hashArray.length; i++) {
    hex += hashArray[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function raceWithTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  timeoutMessage: string,
  abortMessage: string
): Promise<T> {
  if (!timeoutMs && !signal) {
    return promise;
  }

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
      reject(new DOMException(abortMessage, 'AbortError'));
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

/**
 * Verifies whether provided payload bytes match an expected SHA-256 digest.
 * Verifies byte-level integrity only; does NOT verify epistemic truth.
 */
export async function verifyPayloadIntegrity(
  payload: string | Uint8Array | ArrayBuffer,
  expectedHash: string
): Promise<{
  valid: boolean;
  computedHash: string;
  notice: typeof SHA256_INTEGRITY_NOTICE;
}> {
  const computedHash = await computeSha256(payload);
  const normalizedExpected = expectedHash.trim().toLowerCase();
  const normalizedComputed = computedHash.trim().toLowerCase();

  return {
    valid: normalizedExpected === normalizedComputed,
    computedHash: normalizedComputed,
    notice: SHA256_INTEGRITY_NOTICE,
  };
}

/**
 * Generates a cryptographically secure random hexadecimal token or ID.
 */
export function generateSecureRandomId(byteLength = 16): string {
  const cryptoObj = getCrypto();
  const bytes = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a secure random nonce for CSP or session binding.
 */
export function generateSecureNonce(byteLength = 16): string {
  const cryptoObj = getCrypto();
  const bytes = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(bytes);
  // Base64 encode for CSP nonce
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa !== 'undefined') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

/**
 * Resolves standard SubtleCrypto across browser and Node.js environments.
 */
function getSubtleCrypto(): SubtleCrypto {
  const cryptoObj = getCrypto();
  if (!cryptoObj.subtle) {
    throw new Error('Web Crypto API (SubtleCrypto) is unavailable in this environment.');
  }
  return cryptoObj.subtle;
}

/**
 * Resolves Crypto interface in browser or Node.js environment.
 */
function getCrypto(): Crypto {
  if (typeof globalThis.crypto !== 'undefined') {
    return globalThis.crypto;
  }
  throw new Error('Cryptographic provider unavailable. Native crypto is required.');
}
