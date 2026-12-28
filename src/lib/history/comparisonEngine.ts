/**
 * RETRACE Universal Before & After Comparison Engine (Phase 15)
 *
 * Computes deterministic, evidence-honest diffs for:
 * - Text / Wikipedia revisions / GitHub patches / Website snapshots / PDF & DOCX text
 * - JSON objects (structural key-level comparison)
 * - CSV datasets (row/header comparison)
 * - Metadata-only records (explicitly labeled METADATA_ONLY)
 * - Metrics (prices, social engagement snapshots)
 *
 * Never infers actual content changes from timestamps or file sizes alone.
 */

import { UniversalDiffLine, UniversalDiffResult } from './universalHistoryTypes';

function summarize(lines: UniversalDiffLine[]) {
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;
  for (const l of lines) {
    if (l.kind === 'added') added++;
    else if (l.kind === 'removed') removed++;
    else if (l.kind === 'modified') modified++;
    else unchanged++;
  }
  return { added, removed, modified, unchanged };
}

/**
 * Computes a line-based LCS diff between two text documents.
 * Uses bounded DP fallback for very large files (>800 lines) to guarantee responsive performance.
 */
export function compareTextContent(
  textA: string,
  textB: string,
  meta: {
    labelA: string;
    labelB: string;
    timestampA?: string | null;
    timestampB?: string | null;
  }
): UniversalDiffResult {
  const linesA = textA.replace(/\r\n/g, '\n').split('\n');
  const linesB = textB.replace(/\r\n/g, '\n').split('\n');

  const diffLines: UniversalDiffLine[] = [];

  if (linesA.length <= 600 && linesB.length <= 600) {
    const m = linesA.length;
    const n = linesB.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (linesA[i] === linesB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (linesA[i] === linesB[j]) {
        diffLines.push({
          kind: 'unchanged',
          label: 'UNCHANGED',
          leftLineNumber: i + 1,
          rightLineNumber: j + 1,
          before: linesA[i],
          after: linesB[j],
        });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        diffLines.push({
          kind: 'removed',
          label: 'REMOVED',
          leftLineNumber: i + 1,
          before: linesA[i],
        });
        i++;
      } else {
        diffLines.push({
          kind: 'added',
          label: 'ADDED',
          rightLineNumber: j + 1,
          after: linesB[j],
        });
        j++;
      }
    }
    while (i < m) {
      diffLines.push({
        kind: 'removed',
        label: 'REMOVED',
        leftLineNumber: i + 1,
        before: linesA[i],
      });
      i++;
    }
    while (j < n) {
      diffLines.push({
        kind: 'added',
        label: 'ADDED',
        rightLineNumber: j + 1,
        after: linesB[j],
      });
      j++;
    }
  } else {
    // Bounded line-by-line index comparison for very large texts
    const maxLen = Math.max(linesA.length, linesB.length);
    for (let idx = 0; idx < maxLen; idx++) {
      const a = linesA[idx];
      const b = linesB[idx];
      if (a === b) {
        diffLines.push({
          kind: 'unchanged',
          label: 'UNCHANGED',
          leftLineNumber: idx + 1,
          rightLineNumber: idx + 1,
          before: a,
          after: b,
        });
      } else if (a !== undefined && b !== undefined) {
        diffLines.push({
          kind: 'modified',
          label: 'MODIFIED',
          leftLineNumber: idx + 1,
          rightLineNumber: idx + 1,
          before: a,
          after: b,
        });
      } else if (a !== undefined) {
        diffLines.push({
          kind: 'removed',
          label: 'REMOVED',
          leftLineNumber: idx + 1,
          before: a,
        });
      } else {
        diffLines.push({
          kind: 'added',
          label: 'ADDED',
          rightLineNumber: idx + 1,
          after: b,
        });
      }
    }
  }

  return {
    comparisonType: 'CONTENT',
    labelA: meta.labelA,
    labelB: meta.labelB,
    timestampA: meta.timestampA,
    timestampB: meta.timestampB,
    summary: summarize(diffLines),
    lines: diffLines,
    warningNotice:
      linesA.length > 600 || linesB.length > 600
        ? 'Large document compared line-by-line (LCS capped at 600 lines for responsiveness).'
        : undefined,
  };
}

/**
 * Compares two JSON values recursively at flattened dotted-key granularity.
 */
export function compareJsonObjects(
  objA: unknown,
  objB: unknown,
  meta: { labelA: string; labelB: string; timestampA?: string | null; timestampB?: string | null }
): UniversalDiffResult {
  const flatten = (val: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> => {
    if (val === null || val === undefined || typeof val !== 'object') {
      out[prefix || '(root)'] = String(val);
      return out;
    }
    if (Array.isArray(val)) {
      if (val.length === 0) {
        out[prefix || '(root)'] = '[]';
      } else {
        val.forEach((item, idx) => flatten(item, `${prefix}[${idx}]`, out));
      }
      return out;
    }
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 0) {
      out[prefix || '(root)'] = '{}';
    } else {
      for (const [k, v] of entries) {
        flatten(v, prefix ? `${prefix}.${k}` : k, out);
      }
    }
    return out;
  };

  const flatA = flatten(objA);
  const flatB = flatten(objB);
  const allKeys = Array.from(new Set([...Object.keys(flatA), ...Object.keys(flatB)])).sort();

  const lines: UniversalDiffLine[] = allKeys.map((key) => {
    const inA = key in flatA;
    const inB = key in flatB;
    if (inA && !inB) {
      return { kind: 'removed', label: 'REMOVED', key, before: flatA[key] };
    }
    if (!inA && inB) {
      return { kind: 'added', label: 'ADDED', key, after: flatB[key] };
    }
    if (flatA[key] !== flatB[key]) {
      return { kind: 'modified', label: 'MODIFIED', key, before: flatA[key], after: flatB[key] };
    }
    return { kind: 'unchanged', label: 'UNCHANGED', key, before: flatA[key], after: flatB[key] };
  });

  return {
    comparisonType: 'STRUCTURAL',
    labelA: meta.labelA,
    labelB: meta.labelB,
    timestampA: meta.timestampA,
    timestampB: meta.timestampB,
    summary: summarize(lines),
    lines,
  };
}

/**
 * Compares two CSV strings row-by-row.
 */
export function compareCsvContent(
  csvA: string,
  csvB: string,
  meta: { labelA: string; labelB: string; timestampA?: string | null; timestampB?: string | null }
): UniversalDiffResult {
  const result = compareTextContent(csvA, csvB, meta);
  return {
    ...result,
    comparisonType: 'STRUCTURAL',
  };
}

/**
 * Explicitly compares metadata or numeric metrics ONLY (never claims semantic content diff).
 */
export function compareMetadataRecords(
  metaA: Record<string, string | number | boolean | null | undefined>,
  metaB: Record<string, string | number | boolean | null | undefined>,
  opts: {
    labelA: string;
    labelB: string;
    timestampA?: string | null;
    timestampB?: string | null;
    mode?: 'METADATA_ONLY' | 'METRIC';
  }
): UniversalDiffResult {
  const keys = Array.from(new Set([...Object.keys(metaA), ...Object.keys(metaB)])).sort();
  const lines: UniversalDiffLine[] = keys.map((key) => {
    const rawA = metaA[key];
    const rawB = metaB[key];
    const hasA = rawA !== undefined && rawA !== null && rawA !== '';
    const hasB = rawB !== undefined && rawB !== null && rawB !== '';
    const strA = hasA ? String(rawA) : '';
    const strB = hasB ? String(rawB) : '';

    if (hasA && !hasB) {
      return { kind: 'removed', label: 'REMOVED', key, before: strA };
    }
    if (!hasA && hasB) {
      return { kind: 'added', label: 'ADDED', key, after: strB };
    }
    if (strA !== strB) {
      return { kind: 'modified', label: 'MODIFIED', key, before: strA, after: strB };
    }
    return { kind: 'unchanged', label: 'UNCHANGED', key, before: strA, after: strB };
  });

  const mode = opts.mode || 'METADATA_ONLY';
  return {
    comparisonType: mode,
    labelA: opts.labelA,
    labelB: opts.labelB,
    timestampA: opts.timestampA,
    timestampB: opts.timestampB,
    summary: summarize(lines),
    lines,
    warningNotice:
      mode === 'METADATA_ONLY'
        ? 'Metadata Comparison: Raw content bodies were not both available. Do not infer semantic content changes from timestamps or file sizes alone.'
        : 'Metric Comparison: Compares recorded numeric/categorical observations only.',
  };
}
