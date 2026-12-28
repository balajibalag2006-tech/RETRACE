/**
 * RETRACE GitHub Public API Client (Upgraded for Universal History Explorer)
 *
 * - Public API endpoints only (https://api.github.com/repos/:owner/:repo)
 * - Strict read-only access (no tokens, no private repositories, no write actions)
 * - True multi-page `Link: rel="next"` pagination (per_page=100 per API page)
 * - Supports branch selection, file-path commit history, fetchAll, pause/resume,
 *   AbortSignal cancellation, rate-limit handling, and batch progress callbacks.
 */

import {
  GitHubRepoInfo,
  GitHubRawRepoMetadata,
  GitHubRawCommit,
  GitHubIngestOptions,
} from './types';
import { safeFetch } from '../core/connectorUtils';
import { ConnectorErrorCode } from '../core/connectorTypes';

export interface GitHubFetchResult {
  success: boolean;
  rawRepo?: GitHubRawRepoMetadata;
  rawCommits?: GitHubRawCommit[];
  hasMore?: boolean;
  nextPageUrl?: string | null;
  batchesCompleted?: number;
  branchUsed?: string;
  stopReason?: 'SOURCE_EXHAUSTED' | 'USER_CANCELLED' | 'USER_PAUSED' | 'RATE_LIMITED' | 'OPERATIONAL_LIMIT' | 'ERROR';
  error?: string;
  errorCode?: ConnectorErrorCode;
}

const GITHUB_PER_PAGE = 100;
const DEFAULT_MAX_COMMITS = 500; // Raised from 100; fetchAll=true removes the cap completely
const DEFAULT_RATE_LIMIT_DELAY_MS = 120;

/**
 * Parses the RFC 5988 `Link` header from GitHub API responses and extracts `rel="next"`.
 * Strictly validates that the continuation URL remains on https://api.github.com.
 */
export function parseGitHubNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (match && match[1]) {
      try {
        const parsed = new URL(match[1]);
        if (parsed.protocol === 'https:' && parsed.hostname === 'api.github.com') {
          return parsed.toString();
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function fetchGitHubRepoData(
  info: GitHubRepoInfo,
  options: GitHubIngestOptions = {}
): Promise<GitHubFetchResult> {
  const { owner, repo } = info;
  const maxCommits = options.fetchAll ? Infinity : (options.maxCommits ?? DEFAULT_MAX_COMMITS);
  const rateLimitDelayMs = options.rateLimitDelayMs ?? DEFAULT_RATE_LIMIT_DELAY_MS;

  const baseHeaders = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'RETRACE-Local-Forensics-Engine/1.0',
  };

  // 1. Fetch Repository Public Metadata
  const repoApiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  let rawRepo: GitHubRawRepoMetadata;
  try {
    const res = await safeFetch(repoApiUrl, 'src-github', {
      headers: baseHeaders,
      timeoutMs: 10000,
      signal: options.signal,
    });

    if (res.status === 404) {
      return {
        success: false,
        stopReason: 'ERROR',
        error: `Repository '${owner}/${repo}' was not found or is private. RETRACE only accesses public repositories.`,
        errorCode: 'NOT_FOUND',
      };
    }

    if (res.status === 403) {
      const rateLimitRemaining = res.headers.get('x-ratelimit-remaining');
      if (rateLimitRemaining === '0') {
        return {
          success: false,
          stopReason: 'RATE_LIMITED',
          error: 'GitHub Public API rate limit exceeded. Please wait before retrying.',
          errorCode: 'RATE_LIMITED',
        };
      }
      return {
        success: false,
        stopReason: 'ERROR',
        error: 'Access forbidden: GitHub Public API rejected the request.',
        errorCode: 'FORBIDDEN',
      };
    }

    if (!res.ok) {
      return {
        success: false,
        stopReason: 'ERROR',
        error: `GitHub API error: HTTP ${res.status} ${res.statusText}`,
        errorCode: 'INVALID_RESPONSE',
      };
    }

    rawRepo = await res.json<GitHubRawRepoMetadata>();

    if (rawRepo.private) {
      return {
        success: false,
        stopReason: 'ERROR',
        error: 'Private repository detected. RETRACE does not access private GitHub repositories.',
        errorCode: 'FORBIDDEN',
      };
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const code: ConnectorErrorCode =
      typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code: unknown }).code === 'string'
        ? ((err as { code: string }).code as ConnectorErrorCode)
        : 'NETWORK_ERROR';
    return {
      success: false,
      stopReason: options.signal?.aborted ? 'USER_CANCELLED' : 'ERROR',
      error: `Failed to connect to GitHub API: ${msg}`,
      errorCode: code,
    };
  }

  // 2. Paginated Commit History using `Link: rel="next"`
  const branchUsed = options.branch || rawRepo.default_branch || 'main';
  let nextUrl: string | null = null;
  if (options.resumeUrl) {
    try {
      const parsed = new URL(options.resumeUrl);
      if (parsed.protocol === 'https:' && parsed.hostname === 'api.github.com') {
        nextUrl = parsed.toString();
      }
    } catch {
      nextUrl = null;
    }
  }
  if (!nextUrl) {
    const firstPage = new URL(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits`
    );
    const perPage = maxCommits === Infinity ? GITHUB_PER_PAGE : Math.max(1, Math.min(GITHUB_PER_PAGE, maxCommits));
    firstPage.searchParams.set('per_page', String(perPage));
    if (options.branch) firstPage.searchParams.set('sha', options.branch);
    if (options.path) firstPage.searchParams.set('path', options.path);
    nextUrl = firstPage.toString();
  }

  const rawCommits: GitHubRawCommit[] = [];
  const seenShas = new Set<string>();
  let hasMore = false;
  let batchesCompleted = 0;

  while (nextUrl && rawCommits.length < maxCommits) {
    if (options.signal?.aborted) {
      return {
        success: true,
        rawRepo,
        rawCommits,
        hasMore: true,
        nextPageUrl: nextUrl,
        batchesCompleted,
        branchUsed,
        stopReason: 'USER_CANCELLED',
      };
    }

    if (options.isPaused?.()) {
      return {
        success: true,
        rawRepo,
        rawCommits,
        hasMore: true,
        nextPageUrl: nextUrl,
        batchesCompleted,
        branchUsed,
        stopReason: 'USER_PAUSED',
      };
    }

    try {
      const commitsRes = await safeFetch(nextUrl, 'src-github', {
        headers: baseHeaders,
        timeoutMs: 10000,
        signal: options.signal,
      });

      if (commitsRes.status === 403 && commitsRes.headers.get('x-ratelimit-remaining') === '0') {
        return {
          success: true,
          rawRepo,
          rawCommits,
          hasMore: true,
          nextPageUrl: nextUrl,
          batchesCompleted,
          branchUsed,
          stopReason: 'RATE_LIMITED',
          error: 'GitHub Public API rate limit reached. Partial commit history preserved; resume when limit resets.',
          errorCode: 'RATE_LIMITED',
        };
      }

      if (!commitsRes.ok) {
        if (batchesCompleted === 0) {
          // Empty repo or non-fatal metadata-only fallback
          hasMore = false;
          nextUrl = null;
          break;
        }
        return {
          success: true,
          rawRepo,
          rawCommits,
          hasMore: true,
          nextPageUrl: nextUrl,
          batchesCompleted,
          branchUsed,
          stopReason: 'ERROR',
          error: `Stopped at page ${batchesCompleted + 1}: HTTP ${commitsRes.status}.`,
        };
      }

      const batchData = await commitsRes.json<GitHubRawCommit[]>();
      if (!Array.isArray(batchData) || batchData.length === 0) {
        hasMore = false;
        nextUrl = null;
        break;
      }

      const uniqueBatch: GitHubRawCommit[] = [];
      for (const c of batchData) {
        if (!c?.sha || seenShas.has(c.sha)) continue;
        seenShas.add(c.sha);
        uniqueBatch.push(c);
        rawCommits.push(c);
        if (rawCommits.length >= maxCommits) break;
      }

      batchesCompleted += 1;
      const parsedNext = parseGitHubNextLink(commitsRes.headers.get('link'));
      nextUrl = parsedNext;
      hasMore = Boolean(parsedNext);

      if (options.onBatch) {
        await options.onBatch({
          batchNumber: batchesCompleted,
          batchCommits: uniqueBatch,
          totalCollected: rawCommits.length,
          nextPageUrl: nextUrl,
          hasMore,
        });
      }

      if (!hasMore || rawCommits.length >= maxCommits) {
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
    } catch {
      if (batchesCompleted === 0) {
        hasMore = false;
        nextUrl = null;
        break;
      }
      return {
        success: true,
        rawRepo,
        rawCommits,
        hasMore: true,
        nextPageUrl: nextUrl,
        batchesCompleted,
        branchUsed,
        stopReason: options.signal?.aborted ? 'USER_CANCELLED' : 'ERROR',
      };
    }
  }

  return {
    success: true,
    rawRepo,
    rawCommits,
    hasMore,
    nextPageUrl: nextUrl,
    batchesCompleted,
    branchUsed,
    stopReason: hasMore ? 'OPERATIONAL_LIMIT' : 'SOURCE_EXHAUSTED',
  };
}
