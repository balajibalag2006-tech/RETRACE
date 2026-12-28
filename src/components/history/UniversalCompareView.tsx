'use client';

import React, { useState, useMemo } from 'react';
import { GitCompare, Upload, AlertTriangle } from 'lucide-react';
import { TraceEvent } from '@/types';
import {
  compareCsvContent,
  compareJsonObjects,
  compareMetadataRecords,
  compareTextContent,
} from '@/lib/history/comparisonEngine';
import { UniversalDiffResult } from '@/lib/history/universalHistoryTypes';

type ViewMode = 'SIDE_BY_SIDE' | 'UNIFIED' | 'CHANGES_ONLY' | 'FULL_CONTENT' | 'CHANGE_SUMMARY';

interface UniversalCompareViewProps {
  events: TraceEvent[];
}

export function UniversalCompareView({ events }: UniversalCompareViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('UNIFIED');
  const [selectedA, setSelectedA] = useState<string>(events[1]?.id || events[0]?.id || '');
  const [selectedB, setSelectedB] = useState<string>(events[0]?.id || '');
  const [customDiff, setCustomDiff] = useState<UniversalDiffResult | null>(null);
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);

  const eventDiff = useMemo<UniversalDiffResult | null>(() => {
    const a = events.find((e) => e.id === selectedA);
    const b = events.find((e) => e.id === selectedB);
    if (!a || !b) return null;
    return compareMetadataRecords(
      {
        title: a.title,
        timestamp: a.historicalTimestamp || a.timestamp,
        observedAt: a.observedAt,
        author: a.author || a.actorOrOrigin || 'UNKNOWN',
        source: a.sourceId,
        revisionId: a.revisionId || 'UNKNOWN',
        sizeDiff: a.sizeDiff ?? 'UNKNOWN',
        comment: a.comment || a.description,
        epistemicState: a.epistemicState || 'OBSERVED',
      },
      {
        title: b.title,
        timestamp: b.historicalTimestamp || b.timestamp,
        observedAt: b.observedAt,
        author: b.author || b.actorOrOrigin || 'UNKNOWN',
        source: b.sourceId,
        revisionId: b.revisionId || 'UNKNOWN',
        sizeDiff: b.sizeDiff ?? 'UNKNOWN',
        comment: b.comment || b.description,
        epistemicState: b.epistemicState || 'OBSERVED',
      },
      {
        labelA: a.revisionId ? `Rev ${a.revisionId}` : a.title,
        labelB: b.revisionId ? `Rev ${b.revisionId}` : b.title,
        timestampA: a.historicalTimestamp || a.timestamp,
        timestampB: b.historicalTimestamp || b.timestamp,
        mode: 'METADATA_ONLY',
      }
    );
  }, [events, selectedA, selectedB]);

  const activeDiff = customDiff || eventDiff;

  const handleCompareLocalFiles = async () => {
    if (!fileA || !fileB) return;
    setCompareError(null);
    try {
      const [textA, textB] = await Promise.all([fileA.text(), fileB.text()]);
      const lowerA = fileA.name.toLowerCase();
      if (lowerA.endsWith('.json') && fileB.name.toLowerCase().endsWith('.json')) {
        setCustomDiff(
          compareJsonObjects(JSON.parse(textA), JSON.parse(textB), {
            labelA: fileA.name,
            labelB: fileB.name,
          })
        );
      } else if (lowerA.endsWith('.csv') && fileB.name.toLowerCase().endsWith('.csv')) {
        setCustomDiff(
          compareCsvContent(textA, textB, {
            labelA: fileA.name,
            labelB: fileB.name,
          })
        );
      } else {
        setCustomDiff(
          compareTextContent(textA, textB, {
            labelA: fileA.name,
            labelB: fileB.name,
          })
        );
      }
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : String(err));
    }
  };

  const visibleLines = useMemo(() => {
    if (!activeDiff) return [];
    if (viewMode === 'CHANGES_ONLY') {
      return activeDiff.lines.filter((l) => l.kind !== 'unchanged');
    }
    return activeDiff.lines;
  }, [activeDiff, viewMode]);

  const badgeClass = (kind: string) => {
    if (kind === 'added') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (kind === 'removed') return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (kind === 'modified') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    return 'bg-zinc-800 text-zinc-400 border-white/10';
  };

  return (
    <div className="space-y-4">
      {/* Event / Revision Metadata Comparison Picker */}
      {events.length >= 2 && (
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <GitCompare size={14} />
            <span>COMPARE TWO RECORDED EVENTS / REVISIONS</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              value={selectedA}
              onChange={(e) => {
                setCustomDiff(null);
                setSelectedA(e.target.value);
              }}
              className="rounded-lg bg-zinc-950 border border-white/10 px-2.5 py-2 text-xs text-white"
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  Before: {e.title} ({(e.historicalTimestamp || e.timestamp).slice(0, 19)})
                </option>
              ))}
            </select>
            <select
              value={selectedB}
              onChange={(e) => {
                setCustomDiff(null);
                setSelectedB(e.target.value);
              }}
              className="rounded-lg bg-zinc-950 border border-white/10 px-2.5 py-2 text-xs text-white"
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  After: {e.title} ({(e.historicalTimestamp || e.timestamp).slice(0, 19)})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Local Two-File Upload Comparison */}
      <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono text-sky-400">
          <Upload size={14} />
          <span>LOCAL BEFORE-AND-AFTER FILE COMPARISON (TXT, CSV, JSON, MD)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="file"
            onChange={(e) => setFileA(e.target.files?.[0] || null)}
            className="text-zinc-300 file:mr-2 file:rounded file:border-0 file:bg-zinc-800 file:px-2.5 file:py-1 file:text-xs file:text-white"
          />
          <input
            type="file"
            onChange={(e) => setFileB(e.target.files?.[0] || null)}
            className="text-zinc-300 file:mr-2 file:rounded file:border-0 file:bg-zinc-800 file:px-2.5 file:py-1 file:text-xs file:text-white"
          />
          <button
            type="button"
            disabled={!fileA || !fileB}
            onClick={handleCompareLocalFiles}
            className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 disabled:opacity-40"
          >
            Compare Locally
          </button>
          {customDiff && (
            <button
              type="button"
              onClick={() => setCustomDiff(null)}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Clear File Diff
            </button>
          )}
        </div>
        {compareError && (
          <div className="text-xs text-rose-300 flex items-center gap-1.5">
            <AlertTriangle size={13} /> {compareError}
          </div>
        )}
      </div>

      {/* View Mode Tabs */}
      {activeDiff && (
        <div className="space-y-3">
          {activeDiff.warningNotice && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{activeDiff.warningNotice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {(['SIDE_BY_SIDE', 'UNIFIED', 'CHANGES_ONLY', 'FULL_CONTENT', 'CHANGE_SUMMARY'] as ViewMode[]).map(
                (m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-colors ${
                      viewMode === m
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {m.replace(/_/g, ' ')}
                  </button>
                )
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">+{activeDiff.summary.added} ADDED</span>
              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">-{activeDiff.summary.removed} REMOVED</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">~{activeDiff.summary.modified} MODIFIED</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">={activeDiff.summary.unchanged} UNCHANGED</span>
            </div>
          </div>

          {viewMode === 'CHANGE_SUMMARY' ? (
            <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4 text-xs text-zinc-300 space-y-1">
              <div><strong>Comparison Type:</strong> {activeDiff.comparisonType.replace('_', ' ')}</div>
              <div><strong>Before:</strong> {activeDiff.labelA}</div>
              <div><strong>After:</strong> {activeDiff.labelB}</div>
              <div><strong>Changes:</strong> {activeDiff.summary.added} added, {activeDiff.summary.removed} removed, {activeDiff.summary.modified} modified, {activeDiff.summary.unchanged} unchanged.</div>
            </div>
          ) : viewMode === 'SIDE_BY_SIDE' ? (
            <div className="rounded-xl border border-white/10 overflow-x-auto bg-zinc-950">
              <table className="w-full text-[11px] font-mono">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="p-2 text-left">STATUS</th>
                    <th className="p-2 text-left">KEY / LINE</th>
                    <th className="p-2 text-left">BEFORE ({activeDiff.labelA})</th>
                    <th className="p-2 text-left">AFTER ({activeDiff.labelB})</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLines.slice(0, 300).map((l, idx) => (
                    <tr key={idx} className="border-t border-white/5">
                      <td className="p-2 whitespace-nowrap">
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] ${badgeClass(l.kind)}`}>
                          {l.label}
                        </span>
                      </td>
                      <td className="p-2 text-zinc-500">{l.key ?? l.leftLineNumber ?? l.rightLineNumber ?? '-'}</td>
                      <td className="p-2 text-rose-200/80 break-all">{l.before ?? ''}</td>
                      <td className="p-2 text-emerald-200/80 break-all">{l.after ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-zinc-950 divide-y divide-white/5 max-h-[420px] overflow-y-auto font-mono text-[11px]">
              {visibleLines.length === 0 ? (
                <div className="p-4 text-zinc-500">No differences detected for this view.</div>
              ) : (
                visibleLines.slice(0, 400).map((l, idx) => (
                  <div key={idx} className="px-3 py-1.5 flex items-start gap-2">
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] shrink-0 ${badgeClass(l.kind)}`}>
                      {l.label}
                    </span>
                    {l.key && <span className="text-zinc-500 shrink-0">{l.key}:</span>}
                    <div className="min-w-0 break-all space-y-0.5">
                      {l.kind === 'removed' && <div className="text-rose-300">- {l.before}</div>}
                      {l.kind === 'added' && <div className="text-emerald-300">+ {l.after}</div>}
                      {l.kind === 'modified' && (
                        <>
                          <div className="text-rose-300">- {l.before}</div>
                          <div className="text-emerald-300">+ {l.after}</div>
                        </>
                      )}
                      {l.kind === 'unchanged' && <div className="text-zinc-500">= {l.before ?? l.after}</div>}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
