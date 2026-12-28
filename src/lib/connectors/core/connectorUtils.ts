/**
 * RETRACE Connector Network & Safety Utilities
 *
 * Implements Section 16 & 27:
 * - Timeouts & AbortControllers
 * - Response size bounding
 * - HTML / Script tag sanitization
 * - SSRF / Host validation
 */

import { validateTargetUrl } from '@/lib/security/urlValidator';
import { createSecurityBlockedError, createTimeoutError, createNetworkError } from './connectorErrors';

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxSizeBytes?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  statusText: string;
  headers: Headers;
  text: () => Promise<string>;
  json: <T = unknown>() => Promise<T>;
}

/**
 * Executes a network fetch with timeout, SSRF validation, and size capping.
 */
export async function safeFetch(
  url: string,
  sourceId: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const { timeoutMs = 8000, maxSizeBytes = 1024 * 512, headers = {}, signal } = options;

  // 1. SSRF and Domain boundary check
  const boundaryCheck = validateTargetUrl(url);
  if (!boundaryCheck.valid) {
    throw createSecurityBlockedError(
      sourceId,
      `Network request blocked by SSRF perimeter: ${boundaryCheck.reason}`,
      url
    );
  }

  // 2. Abort controller for timeout
  const timeoutController = new AbortController();
  const timer = setTimeout(() => {
    timeoutController.abort();
  }, timeoutMs);

  // Link caller signal if provided
  if (signal) {
    signal.addEventListener('abort', () => timeoutController.abort());
  }

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json, text/html, application/xhtml+xml, */*;q=0.8',
        ...headers,
      },
      signal: timeoutController.signal,
    });

    // Content length verification if header provided
    const contentLength = res.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > maxSizeBytes) {
      throw createSecurityBlockedError(
        sourceId,
        `Response size (${contentLength} bytes) exceeds configured safety limit (${maxSizeBytes} bytes).`,
        `Size: ${contentLength}`
      );
    }

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
      text: async () => {
        const bodyText = await res.text();
        if (bodyText.length > maxSizeBytes) {
          throw createSecurityBlockedError(
            sourceId,
            `Response text size (${bodyText.length} bytes) exceeds safety limit (${maxSizeBytes} bytes).`
          );
        }
        return bodyText;
      },
      json: async <T = unknown>() => {
        const text = await res.text();
        if (text.length > maxSizeBytes) {
          throw createSecurityBlockedError(
            sourceId,
            `Response JSON size (${text.length} bytes) exceeds safety limit (${maxSizeBytes} bytes).`
          );
        }
        try {
          return JSON.parse(text) as T;
        } catch {
          throw createNetworkError(sourceId, 'Malformed response: Received non-JSON body from server.');
        }
      },
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw createTimeoutError(sourceId, timeoutMs);
    }
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === 'SECURITY_BLOCKED') {
      throw err;
    }
    throw createNetworkError(sourceId, err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sanitizes untrusted strings: strips HTML tags, control characters, scripts.
 */
export function sanitizeConnectorText(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();
}
