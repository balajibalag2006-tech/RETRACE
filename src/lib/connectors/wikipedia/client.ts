/**
 * RETRACE Wikipedia API Client (Upgraded for Universal History Explorer)
 *
 * Communicates with the public MediaWiki API over HTTPS using CORS (origin=*).
 * - Removes hardcoded 5-cycle / 100-revision silent caps.
 * - Uses official MediaWiki rvlimit up to 500 revisions per batch.
 * - Supports true `rvcontinue` continuation, `rvdir` (older/newer),
 *   pause, resume tokens, cancellation via AbortSignal, rate-limit handling,
 *   and incremental batch callbacks.
 */

import {
  MediaWikiPageRaw,
  MediaWikiQueryResponseRaw,
  MediaWikiRevisionRaw,
  WikipediaErrorCode,
  WikipediaIngestOptions,
  WikipediaUrlInfo,
} from './types';

export interface WikipediaFetchResult {
  success: boolean;
  rawPage?: MediaWikiPageRaw;
  hasMore?: boolean;
  resumeToken?: string | null;
  batchesCompleted?: number;
  stopReason?: 'SOURCE_EXHAUSTED' | 'USER_CANCELLED' | 'USER_PAUSED' | 'RATE_LIMITED' | 'OPERATIONAL_LIMIT' | 'ERROR';
  error?: string;
  errorCode?: WikipediaErrorCode;
}

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_REVISIONS = 500; // Raised from 100; fetchAll=true removes the cap completely
const MEDIAWIKI_MAX_BATCH_SIZE = 500; // Official anonymous MediaWiki API limit
const DEFAULT_RATE_LIMIT_DELAY_MS = 150;

/**
 * Fetches page info and paginated revision history for a validated Wikipedia article.
 * Continues via `rvcontinue` until exhausted, user cancels/pauses, rate-limited,
 * or an explicit caller-requested `maxRevisions` cap is reached.
 */
export async function fetchWikipediaRevisionHistory(
  urlInfo: WikipediaUrlInfo,
  options: WikipediaIngestOptions = {}
): Promise<WikipediaFetchResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRevisions = options.fetchAll ? Infinity : (options.maxRevisions ?? DEFAULT_MAX_REVISIONS);
  const direction = options.direction ?? 'older';
  const rateLimitDelayMs = options.rateLimitDelayMs ?? DEFAULT_RATE_LIMIT_DELAY_MS;

  let continueToken: string | undefined = options.resumeToken;
  const allRevisions: MediaWikiRevisionRaw[] = [];
  const seenRevIds = new Set<number>();
  let pageMetadata: MediaWikiPageRaw | undefined = undefined;
  let hasMore = false;
  let batchesCompleted = 0;

  try {
    while (allRevisions.length < maxRevisions) {
      if (options.signal?.aborted) {
        if (pageMetadata) pageMetadata.revisions = allRevisions;
        return {
          success: allRevisions.length > 0,
          rawPage: pageMetadata,
          hasMore: Boolean(continueToken),
          resumeToken: continueToken || null,
          batchesCompleted,
          stopReason: 'USER_CANCELLED',
          error: allRevisions.length === 0 ? 'Wikipedia history retrieval cancelled.' : undefined,
        };
      }

      if (options.isPaused?.()) {
        if (pageMetadata) pageMetadata.revisions = allRevisions;
        return {
          success: allRevisions.length > 0,
          rawPage: pageMetadata,
          hasMore: Boolean(continueToken),
          resumeToken: continueToken || null,
          batchesCompleted,
          stopReason: 'USER_PAUSED',
        };
      }

      const remaining = maxRevisions === Infinity ? MEDIAWIKI_MAX_BATCH_SIZE : maxRevisions - allRevisions.length;
      const limitForThisBatch = Math.max(1, Math.min(MEDIAWIKI_MAX_BATCH_SIZE, remaining));

      const endpointUrl = new URL(urlInfo.apiEndpoint);
      endpointUrl.searchParams.set('action', 'query');
      endpointUrl.searchParams.set('prop', 'revisions|info');
      endpointUrl.searchParams.set('inprop', 'url');
      endpointUrl.searchParams.set('titles', urlInfo.title);
      endpointUrl.searchParams.set('rvprop', 'ids|timestamp|user|comment|size|flags|tags|sha1');
      endpointUrl.searchParams.set('rvlimit', String(limitForThisBatch));
      endpointUrl.searchParams.set('rvdir', direction);
      endpointUrl.searchParams.set('format', 'json');
      endpointUrl.searchParams.set('origin', '*');

      if (continueToken) {
        endpointUrl.searchParams.set('rvcontinue', continueToken);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const onExternalAbort = () => controller.abort();
      options.signal?.addEventListener('abort', onExternalAbort, { once: true });

      let response: Response;
      try {
        response = await fetch(endpointUrl.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
      } catch (err: unknown) {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onExternalAbort);
        if (options.signal?.aborted) {
          if (pageMetadata) pageMetadata.revisions = allRevisions;
          return {
            success: allRevisions.length > 0,
            rawPage: pageMetadata,
            hasMore: Boolean(continueToken),
            resumeToken: continueToken || null,
            batchesCompleted,
            stopReason: 'USER_CANCELLED',
            error: allRevisions.length === 0 ? 'Wikipedia history retrieval cancelled.' : undefined,
          };
        }
        const isAbort = err instanceof Error && err.name === 'AbortError';
        return {
          success: false,
          rawPage: pageMetadata ? { ...pageMetadata, revisions: allRevisions } : undefined,
          hasMore: Boolean(continueToken),
          resumeToken: continueToken || null,
          batchesCompleted,
          stopReason: 'ERROR',
          error: isAbort
            ? `MediaWiki API request timed out after ${timeoutMs}ms.`
            : `Network connection to Wikipedia failed: ${err instanceof Error ? err.message : 'Unknown network failure'}`,
          errorCode: 'NETWORK_ERROR',
        };
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onExternalAbort);
      }

      if (response.status === 429) {
        if (pageMetadata) pageMetadata.revisions = allRevisions;
        return {
          success: allRevisions.length > 0,
          rawPage: pageMetadata,
          hasMore: true,
          resumeToken: continueToken || null,
          batchesCompleted,
          stopReason: 'RATE_LIMITED',
          error: 'Rate limit encountered from Wikipedia API (HTTP 429). You can resume shortly.',
          errorCode: 'RATE_LIMITED',
        };
      }

      if (!response.ok) {
        return {
          success: false,
          rawPage: pageMetadata ? { ...pageMetadata, revisions: allRevisions } : undefined,
          hasMore: Boolean(continueToken),
          resumeToken: continueToken || null,
          batchesCompleted,
          stopReason: 'ERROR',
          error: `Wikipedia API returned HTTP status ${response.status} (${response.statusText}).`,
          errorCode: 'FAILED',
        };
      }

      let data: MediaWikiQueryResponseRaw;
      try {
        data = await response.json();
      } catch {
        return {
          success: false,
          batchesCompleted,
          stopReason: 'ERROR',
          error: 'Failed to parse MediaWiki API response as valid JSON.',
          errorCode: 'MALFORMED_RESPONSE',
        };
      }

      if (data.error) {
        return {
          success: false,
          batchesCompleted,
          stopReason: 'ERROR',
          error: `MediaWiki API error: ${data.error.info || data.error.code}`,
          errorCode: 'FAILED',
        };
      }

      const pages = data.query?.pages;
      if (!pages || typeof pages !== 'object') {
        return {
          success: false,
          batchesCompleted,
          stopReason: 'ERROR',
          error: 'Malformed MediaWiki response: missing query.pages.',
          errorCode: 'MALFORMED_RESPONSE',
        };
      }

      const pageKey = Object.keys(pages)[0];
      if (!pageKey) {
        return {
          success: false,
          batchesCompleted,
          stopReason: 'ERROR',
          error: 'No page data returned by Wikipedia API.',
          errorCode: 'PAGE_NOT_FOUND',
        };
      }

      const rawPage = pages[pageKey];

      if (rawPage.missing !== undefined || pageKey === '-1') {
        if (rawPage.invalid !== undefined) {
          return {
            success: false,
            batchesCompleted,
            stopReason: 'ERROR',
            error: `Invalid Wikipedia article title: ${rawPage.invalidreason || urlInfo.title}`,
            errorCode: 'INVALID_WIKIPEDIA_URL',
          };
        }
        return {
          success: false,
          batchesCompleted,
          stopReason: 'ERROR',
          error: `Wikipedia article "${urlInfo.title}" does not exist.`,
          errorCode: 'PAGE_NOT_FOUND',
        };
      }

      if (!pageMetadata) {
        pageMetadata = {
          pageid: rawPage.pageid,
          ns: rawPage.ns,
          title: rawPage.title,
          canonicalurl: rawPage.canonicalurl,
          revisions: [],
        };
      }

      const batchRevs = (rawPage.revisions || []).filter((r) => {
        if (seenRevIds.has(r.revid)) return false;
        seenRevIds.add(r.revid);
        return true;
      });
      allRevisions.push(...batchRevs);
      batchesCompleted += 1;

      if (data.continue?.rvcontinue) {
        continueToken = data.continue.rvcontinue;
        hasMore = true;
      } else {
        continueToken = undefined;
        hasMore = false;
      }

      if (options.onBatch) {
        await options.onBatch({
          batchNumber: batchesCompleted,
          batchRevisions: batchRevs,
          totalCollected: allRevisions.length,
          resumeToken: continueToken || null,
          hasMore,
        });
      }

      if (!hasMore) {
        break;
      }

      if (allRevisions.length >= maxRevisions) {
        break;
      }

      if (rateLimitDelayMs > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, rateLimitDelayMs);
          options.signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
      }
    }

    if (!pageMetadata) {
      return {
        success: false,
        batchesCompleted,
        stopReason: 'ERROR',
        error: 'Failed to extract page metadata from Wikipedia.',
        errorCode: 'PAGE_NOT_FOUND',
      };
    }

    pageMetadata.revisions = allRevisions;

    if (allRevisions.length === 0) {
      return {
        success: false,
        rawPage: pageMetadata,
        batchesCompleted,
        stopReason: 'SOURCE_EXHAUSTED',
        error: 'No revision history is publicly available for this page.',
        errorCode: 'NO_HISTORY_AVAILABLE',
      };
    }

    return {
      success: true,
      rawPage: pageMetadata,
      hasMore,
      resumeToken: continueToken || null,
      batchesCompleted,
      stopReason: hasMore ? 'OPERATIONAL_LIMIT' : 'SOURCE_EXHAUSTED',
    };
  } catch (err: unknown) {
    return {
      success: false,
      batchesCompleted,
      stopReason: 'ERROR',
      error: `Unexpected error during Wikipedia fetch: ${err instanceof Error ? err.message : String(err)}`,
      errorCode: 'FAILED',
    };
  }
}
