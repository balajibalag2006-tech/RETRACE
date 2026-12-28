/**
 * RETRACE Public Web Archive Client Helper (Phase 8)
 *
 * Discovers timestamped historical snapshots from Internet Archive via the
 * SSRF-guarded `/api/web-history` route, and finds the closest snapshot to
 * any user-selected date while always displaying its actual capture timestamp.
 */

export interface WebArchiveSnapshot {
  waybackTimestamp: string;
  capturedAt: string;
  originalUrl: string;
  mimeType: string;
  statusCode: number;
  digest: string;
  lengthBytes: number;
  archiveUrl: string;
}

export interface WebArchiveDiscoveryResult {
  success: boolean;
  snapshots: WebArchiveSnapshot[];
  resumeKey: string | null;
  hasMore: boolean;
  notice?: string;
  error?: string;
}

export async function discoverWebArchiveSnapshots(
  url: string,
  options?: { limit?: number; resumeKey?: string | null; signal?: AbortSignal }
): Promise<WebArchiveDiscoveryResult> {
  const params = new URLSearchParams({ url });
  if (options?.limit) params.set('limit', String(options.limit));
  if (options?.resumeKey) params.set('resumeKey', options.resumeKey);

  try {
    const res = await fetch(`/api/web-history?${params.toString()}`, {
      signal: options?.signal,
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      return {
        success: false,
        snapshots: [],
        resumeKey: null,
        hasMore: false,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      success: true,
      snapshots: data.snapshots || [],
      resumeKey: data.resumeKey || null,
      hasMore: Boolean(data.hasMore),
      notice: data.notice,
    };
  } catch (err) {
    return {
      success: false,
      snapshots: [],
      resumeKey: null,
      hasMore: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Finds either an exact-date snapshot or the closest available snapshot to a target date.
 * Always distinguishes exact match vs nearest approximation!
 */
export function findClosestArchiveSnapshot(
  snapshots: WebArchiveSnapshot[],
  targetIsoDate: string
): {
  exactMatch: boolean;
  snapshot: WebArchiveSnapshot | null;
  distanceHours: number | null;
} {
  if (!snapshots.length) {
    return { exactMatch: false, snapshot: null, distanceHours: null };
  }
  const targetMs = new Date(targetIsoDate).getTime();
  if (isNaN(targetMs)) {
    return { exactMatch: false, snapshot: null, distanceHours: null };
  }

  let best: WebArchiveSnapshot = snapshots[0];
  let bestDiff = Infinity;
  let exact = false;
  const targetDatePrefix = new Date(targetMs).toISOString().slice(0, 10);

  for (const snap of snapshots) {
    const snapMs = new Date(snap.capturedAt).getTime();
    if (isNaN(snapMs)) continue;
    const diff = Math.abs(snapMs - targetMs);
    if (snap.capturedAt.slice(0, 10) === targetDatePrefix) {
      exact = true;
    }
    if (diff < bestDiff) {
      bestDiff = diff;
      best = snap;
    }
  }

  return {
    exactMatch: exact,
    snapshot: best,
    distanceHours: bestDiff === Infinity ? null : Math.round((bestDiff / (1000 * 60 * 60)) * 10) / 10,
  };
}
