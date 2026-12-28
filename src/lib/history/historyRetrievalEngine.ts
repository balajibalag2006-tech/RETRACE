/**
 * RETRACE Universal History Retrieval & Filtering Engine (Phases 3 & 4)
 *
 * - Paginated, resumable, pauseable, cancellable retrieval controller.
 * - Eliminates silent truncation: continues until source confirms exhaustion,
 *   user pauses/cancels, permission is revoked, rate limit hits, or an
 *   explicit operational cap is reached.
 * - Never reports fake progress percentages.
 * - Distinguishes UI display limits from underlying data retrieval limits.
 */

import {
  HistoryRetrievalProgress,
  HistoryStopReason,
  UniversalHistoryFilterState,
} from './universalHistoryTypes';

export interface RetrievalBatch<TRecord> {
  records: TRecord[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface RetrievalExecutionOptions<TRecord> {
  sourceId: string;
  initialCursor?: string | null;
  maxRecords?: number; // Undefined = retrieve all accessible history
  rateLimitDelayMs?: number;
  getRecordId: (record: TRecord) => string;
  getRecordTimestamp?: (record: TRecord) => string | null | undefined;
  fetchBatch: (
    cursor: string | null,
    signal: AbortSignal
  ) => Promise<RetrievalBatch<TRecord>>;
  onBatchPersisted?: (
    newUniqueRecords: TRecord[],
    progress: HistoryRetrievalProgress
  ) => Promise<void> | void;
  onProgress?: (progress: HistoryRetrievalProgress) => void;
  checkPermission?: () => boolean;
  signal?: AbortSignal;
  isPaused?: () => boolean;
}

export interface RetrievalExecutionResult<TRecord> {
  records: TRecord[];
  progress: HistoryRetrievalProgress;
  stopReason: HistoryStopReason;
  duplicateCount: number;
}

export async function executePaginatedHistoryRetrieval<TRecord>(
  options: RetrievalExecutionOptions<TRecord>
): Promise<RetrievalExecutionResult<TRecord>> {
  const startedAt = Date.now();
  const seenIds = new Set<string>();
  const collected: TRecord[] = [];
  let duplicateCount = 0;
  let batchesCompleted = 0;
  let cursor: string | null = options.initialCursor ?? null;
  let earliestTimestamp: string | null = null;
  let latestTimestamp: string | null = null;
  let hasMore = true;

  const makeProgress = (
    stage: HistoryRetrievalProgress['stage'],
    stopReason?: HistoryStopReason,
    error?: string
  ): HistoryRetrievalProgress => ({
    sourceId: options.sourceId,
    stage,
    recordsCollected: collected.length,
    batchesCompleted,
    earliestTimestamp,
    latestTimestamp,
    elapsedMs: Date.now() - startedAt,
    hasMore,
    stopReason,
    error,
    resumeCursor: cursor,
  });

  const emitProgress = (p: HistoryRetrievalProgress) => {
    options.onProgress?.(p);
  };

  emitProgress(makeProgress('initializing'));

  const abortController = new AbortController();
  const onExternalAbort = () => abortController.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      const p = makeProgress('cancelled', 'USER_CANCELLED');
      emitProgress(p);
      return { records: collected, progress: p, stopReason: 'USER_CANCELLED', duplicateCount };
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    while (hasMore) {
      if (abortController.signal.aborted) {
        const p = makeProgress('cancelled', 'USER_CANCELLED');
        emitProgress(p);
        return { records: collected, progress: p, stopReason: 'USER_CANCELLED', duplicateCount };
      }

      if (options.isPaused?.()) {
        const p = makeProgress('paused', 'USER_PAUSED');
        emitProgress(p);
        return { records: collected, progress: p, stopReason: 'USER_PAUSED', duplicateCount };
      }

      if (options.checkPermission && !options.checkPermission()) {
        const p = makeProgress('error', 'PERMISSION_REVOKED', 'Source permission was revoked during retrieval.');
        emitProgress(p);
        return { records: collected, progress: p, stopReason: 'PERMISSION_REVOKED', duplicateCount };
      }

      if (options.maxRecords !== undefined && collected.length >= options.maxRecords) {
        const p = makeProgress('completed', 'OPERATIONAL_LIMIT');
        emitProgress(p);
        return { records: collected, progress: p, stopReason: 'OPERATIONAL_LIMIT', duplicateCount };
      }

      emitProgress(makeProgress('fetching'));

      let batch: RetrievalBatch<TRecord>;
      try {
        batch = await options.fetchBatch(cursor, abortController.signal);
      } catch (err) {
        if (abortController.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          const p = makeProgress('cancelled', 'USER_CANCELLED');
          emitProgress(p);
          return { records: collected, progress: p, stopReason: 'USER_CANCELLED', duplicateCount };
        }
        const msg = err instanceof Error ? err.message : String(err);
        const isRateLimit = /429|rate limit/i.test(msg);
        const reason: HistoryStopReason = isRateLimit ? 'RATE_LIMITED' : 'ERROR';
        const p = makeProgress('error', reason, msg);
        emitProgress(p);
        return { records: collected, progress: p, stopReason: reason, duplicateCount };
      }

      batchesCompleted += 1;
      const newUnique: TRecord[] = [];
      for (const rec of batch.records) {
        const id = options.getRecordId(rec);
        if (seenIds.has(id)) {
          duplicateCount += 1;
          continue;
        }
        seenIds.add(id);
        newUnique.push(rec);
        collected.push(rec);

        const ts = options.getRecordTimestamp?.(rec);
        if (ts) {
          if (!earliestTimestamp || ts < earliestTimestamp) earliestTimestamp = ts;
          if (!latestTimestamp || ts > latestTimestamp) latestTimestamp = ts;
        }

        if (options.maxRecords !== undefined && collected.length >= options.maxRecords) {
          break;
        }
      }

      cursor = batch.nextCursor;
      hasMore = batch.hasMore && Boolean(batch.nextCursor);

      if (options.onBatchPersisted && newUnique.length > 0) {
        emitProgress(makeProgress('persisting'));
        await options.onBatchPersisted(newUnique, makeProgress('persisting'));
      }

      if (options.maxRecords !== undefined && collected.length >= options.maxRecords && hasMore) {
        const p = makeProgress('completed', 'OPERATIONAL_LIMIT');
        emitProgress(p);
        return { records: collected, progress: p, stopReason: 'OPERATIONAL_LIMIT', duplicateCount };
      }

      if (!hasMore) {
        const p = makeProgress('completed', 'SOURCE_EXHAUSTED');
        emitProgress(p);
        return { records: collected, progress: p, stopReason: 'SOURCE_EXHAUSTED', duplicateCount };
      }

      if (options.rateLimitDelayMs && options.rateLimitDelayMs > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, options.rateLimitDelayMs);
          abortController.signal.addEventListener(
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

    const p = makeProgress('completed', 'SOURCE_EXHAUSTED');
    emitProgress(p);
    return { records: collected, progress: p, stopReason: 'SOURCE_EXHAUSTED', duplicateCount };
  } finally {
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export interface FilterableHistoryRecord {
  id: string;
  timestamp: string;
  sourceId?: string;
  eventType?: string;
  contributor?: string;
  revisionId?: string;
  contentType?: string;
  changeCategory?: string;
  evidenceStatus?: string;
  text?: string;
}

/**
 * Applies Phase 4 Universal History Selector filters & record windowing.
 * Clearly returns BOTH totalMatchingCount and displayedRecords so UI always
 * distinguishes display limits from stored data!
 */
export function applyUniversalHistoryFilters<T extends FilterableHistoryRecord>(
  records: T[],
  filters: UniversalHistoryFilterState,
  referenceNow: Date = new Date()
): {
  totalStoredCount: number;
  totalMatchingCount: number;
  displayedRecords: T[];
  isDisplayTruncated: boolean;
} {
  const totalStoredCount = records.length;

  let filtered = records.filter((rec) => {
    const recDate = rec.timestamp && rec.timestamp !== 'UNKNOWN' ? new Date(rec.timestamp) : null;
    const hasValidDate = recDate !== null && !isNaN(recDate.getTime());

    // Date presets
    if (filters.datePreset !== 'all_years') {
      if (!hasValidDate || !recDate) return false;
      const nowMs = referenceNow.getTime();
      const recMs = recDate.getTime();

      switch (filters.datePreset) {
        case 'last_24h':
          if (nowMs - recMs > 24 * 60 * 60 * 1000 || recMs > nowMs) return false;
          break;
        case 'last_7d':
          if (nowMs - recMs > 7 * 24 * 60 * 60 * 1000 || recMs > nowMs) return false;
          break;
        case 'last_30d':
          if (nowMs - recMs > 30 * 24 * 60 * 60 * 1000 || recMs > nowMs) return false;
          break;
        case 'last_12m':
          if (nowMs - recMs > 365 * 24 * 60 * 60 * 1000 || recMs > nowMs) return false;
          break;
        case 'specific_date':
          if (filters.specificDate) {
            const isoDate = recDate.toISOString().slice(0, 10);
            if (isoDate !== filters.specificDate) return false;
            if (filters.specificTime) {
              const recTime = recDate.toISOString().slice(11, 16);
              if (!recTime.startsWith(filters.specificTime.slice(0, 2))) return false;
            }
          }
          break;
        case 'specific_month':
          if (filters.specificMonth && recDate.toISOString().slice(0, 7) !== filters.specificMonth) {
            return false;
          }
          break;
        case 'specific_year':
          if (filters.specificYear && recDate.toISOString().slice(0, 4) !== filters.specificYear) {
            return false;
          }
          break;
        case 'custom_range':
          if (filters.rangeStart) {
            const startMs = new Date(filters.rangeStart).getTime();
            if (!isNaN(startMs) && recMs < startMs) return false;
          }
          if (filters.rangeEnd) {
            const endDateStr = filters.rangeEnd.length === 10 ? `${filters.rangeEnd}T23:59:59.999Z` : filters.rangeEnd;
            const endMs = new Date(endDateStr).getTime();
            if (!isNaN(endMs) && recMs > endMs) return false;
          }
          break;
      }
    }

    if (filters.source && filters.source !== 'all' && rec.sourceId !== filters.source) return false;
    if (filters.eventType && filters.eventType !== 'all' && rec.eventType !== filters.eventType) return false;
    if (filters.contributor && filters.contributor.trim()) {
      const c = (rec.contributor || '').toLowerCase();
      if (!c.includes(filters.contributor.trim().toLowerCase())) return false;
    }
    if (filters.revisionId && filters.revisionId.trim()) {
      const r = (rec.revisionId || rec.id || '').toLowerCase();
      if (!r.includes(filters.revisionId.trim().toLowerCase())) return false;
    }
    if (filters.contentType && filters.contentType !== 'all' && rec.contentType !== filters.contentType) return false;
    if (
      filters.changeCategory &&
      filters.changeCategory !== 'all' &&
      (rec.changeCategory || '').toLowerCase() !== filters.changeCategory.toLowerCase()
    ) {
      return false;
    }
    if (
      filters.evidenceStatus &&
      filters.evidenceStatus !== 'all' &&
      (rec.evidenceStatus || '').toLowerCase() !== filters.evidenceStatus.toLowerCase()
    ) {
      return false;
    }
    if (filters.searchQuery && filters.searchQuery.trim()) {
      const q = filters.searchQuery.trim().toLowerCase();
      const hay = `${rec.id} ${rec.text || ''} ${rec.contributor || ''} ${rec.revisionId || ''} ${rec.eventType || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Sort chronologically (newest first by default for latest windows)
  filtered = [...filtered].sort((a, b) => {
    const tA = a.timestamp && a.timestamp !== 'UNKNOWN' ? new Date(a.timestamp).getTime() : 0;
    const tB = b.timestamp && b.timestamp !== 'UNKNOWN' ? new Date(b.timestamp).getTime() : 0;
    return tB - tA;
  });

  const totalMatchingCount = filtered.length;
  let displayedRecords: T[];

  switch (filters.recordWindow) {
    case 'latest_10':
      displayedRecords = filtered.slice(0, 10);
      break;
    case 'latest_20':
      displayedRecords = filtered.slice(0, 20);
      break;
    case 'latest_50':
      displayedRecords = filtered.slice(0, 50);
      break;
    case 'latest_100':
      displayedRecords = filtered.slice(0, 100);
      break;
    case 'latest_500':
      displayedRecords = filtered.slice(0, 500);
      break;
    case 'latest_1000':
      displayedRecords = filtered.slice(0, 1000);
      break;
    case 'earliest_10':
      displayedRecords = [...filtered].reverse().slice(0, 10);
      break;
    case 'earliest_50':
      displayedRecords = [...filtered].reverse().slice(0, 50);
      break;
    case 'custom': {
      const count = Math.max(1, Math.floor(filters.customCount || 1));
      displayedRecords =
        filters.customDirection === 'earliest'
          ? [...filtered].reverse().slice(0, count)
          : filtered.slice(0, count);
      break;
    }
    case 'all':
    default:
      displayedRecords = filtered;
      break;
  }

  return {
    totalStoredCount,
    totalMatchingCount,
    displayedRecords,
    isDisplayTruncated: displayedRecords.length < totalMatchingCount,
  };
}
