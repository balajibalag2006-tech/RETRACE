'use client';

import React, { useMemo } from 'react';
import { BarChart3, Users, AlertTriangle, Calendar } from 'lucide-react';
import { TraceEvent, EvidenceItem, ConflictRecord } from '@/types';

interface UniversalAnalyticsPanelProps {
  events: TraceEvent[];
  evidence: EvidenceItem[];
  conflicts: ConflictRecord[];
  onSelectYear?: (year: string) => void;
  onSelectContributor?: (contributor: string) => void;
}

export function UniversalAnalyticsPanel({
  events,
  evidence,
  conflicts,
  onSelectYear,
  onSelectContributor,
}: UniversalAnalyticsPanelProps) {
  const stats = useMemo(() => {
    const byYear = new Map<string, number>();
    const byMonth = new Map<string, number>();
    const byContributor = new Map<string, number>();
    const bySource = new Map<string, number>();
    let totalPositiveBytes = 0;
    let totalNegativeBytes = 0;

    for (const e of events) {
      const ts = e.historicalTimestamp || e.timestamp;
      if (ts && ts !== 'UNKNOWN' && /^\d{4}-\d{2}/.test(ts)) {
        const y = ts.slice(0, 4);
        const m = ts.slice(0, 7);
        byYear.set(y, (byYear.get(y) || 0) + 1);
        byMonth.set(m, (byMonth.get(m) || 0) + 1);
      }
      const author = e.author || e.actorOrOrigin || 'UNKNOWN';
      byContributor.set(author, (byContributor.get(author) || 0) + 1);
      bySource.set(e.sourceId, (bySource.get(e.sourceId) || 0) + 1);
      if ((e.sizeDiff ?? 0) > 0) totalPositiveBytes += e.sizeDiff!;
      if ((e.sizeDiff ?? 0) < 0) totalNegativeBytes += Math.abs(e.sizeDiff!);
    }

    const years = Array.from(byYear.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const months = Array.from(byMonth.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-18);
    const contributors = Array.from(byContributor.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const sources = Array.from(bySource.entries()).sort((a, b) => b[1] - a[1]);
    const hashedEvidence = evidence.filter((ev) => Boolean(ev.sha256 || ev.hash)).length;

    return {
      years,
      months,
      contributors,
      sources,
      maxYearCount: Math.max(1, ...years.map((y) => y[1])),
      maxMonthCount: Math.max(1, ...months.map((m) => m[1])),
      totalPositiveBytes,
      totalNegativeBytes,
      hashedEvidence,
    };
  }, [events, evidence]);

  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-6 text-center text-xs text-zinc-400">
        No recorded events available yet for evidence-backed analytics.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Row — strictly real counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4">
          <div className="text-[10px] font-mono text-zinc-500">TOTAL EVENTS</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">{events.length}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4">
          <div className="text-[10px] font-mono text-zinc-500">HASHED EVIDENCE</div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
            {stats.hashedEvidence}/{evidence.length}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4">
          <div className="text-[10px] font-mono text-zinc-500">SOURCES OBSERVED</div>
          <div className="text-2xl font-bold font-mono text-sky-400 mt-1">{stats.sources.length}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4">
          <div className="text-[10px] font-mono text-zinc-500 flex items-center gap-1">
            <AlertTriangle size={11} className={conflicts.length ? 'text-rose-400' : 'text-zinc-500'} />
            CONFLICTS
          </div>
          <div className={`text-2xl font-bold font-mono mt-1 ${conflicts.length ? 'text-rose-400' : 'text-zinc-300'}`}>
            {conflicts.length}
          </div>
        </div>
      </div>

      {/* Year-wise Activity Histogram (Clickable) */}
      {stats.years.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-emerald-400">
            <span className="flex items-center gap-1.5"><BarChart3 size={14} /> YEAR-WISE ACTIVITY</span>
            <span className="text-[10px] text-zinc-500">Click a bar to filter Full History</span>
          </div>
          <div className="flex items-end gap-2 h-32 overflow-x-auto pb-1">
            {stats.years.map(([year, count]) => {
              const pct = Math.max(8, Math.round((count / stats.maxYearCount) * 100));
              return (
                <button
                  key={year}
                  type="button"
                  onClick={() => onSelectYear?.(year)}
                  className="flex flex-col items-center gap-1 min-w-[38px] group"
                  title={`${year}: ${count} event(s)`}
                >
                  <span className="text-[9px] font-mono text-zinc-400 group-hover:text-white">{count}</span>
                  <div className="w-6 rounded-t bg-emerald-500/40 group-hover:bg-emerald-400 transition-colors" style={{ height: `${pct}%` }} />
                  <span className="text-[9px] font-mono text-zinc-500">{year}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Monthly Heatmap */}
      {stats.months.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
          <div className="text-xs font-mono text-sky-400 flex items-center gap-1.5">
            <Calendar size={14} /> MONTHLY ACTIVITY HEATMAP (Recent {stats.months.length} Active Months)
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {stats.months.map(([month, count]) => {
              const intensity = count / stats.maxMonthCount;
              const bg =
                intensity > 0.75
                  ? 'bg-emerald-500/50 border-emerald-400/60'
                  : intensity > 0.4
                  ? 'bg-emerald-500/25 border-emerald-500/30'
                  : 'bg-zinc-900 border-white/10';
              return (
                <div key={month} className={`rounded-lg border p-2 text-center font-mono ${bg}`}>
                  <div className="text-[10px] text-zinc-300">{month}</div>
                  <div className="text-xs font-bold text-white">{count}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Contributor Activity */}
      <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 space-y-2.5">
        <div className="text-xs font-mono text-zinc-200 flex items-center gap-1.5">
          <Users size={14} className="text-cyan-400" /> CONTRIBUTOR ACTIVITY (Public Identifiers Only)
        </div>
        <div className="space-y-1.5">
          {stats.contributors.map(([name, count]) => {
            const widthPct = Math.max(4, Math.round((count / events.length) * 100));
            return (
              <button
                key={name}
                type="button"
                onClick={() => onSelectContributor?.(name)}
                className="w-full text-left group space-y-1"
              >
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-zinc-300 group-hover:text-emerald-300 truncate max-w-[75%]">{name}</span>
                  <span className="text-zinc-400">{count}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                  <div className="h-full bg-cyan-500/60 group-hover:bg-cyan-400" style={{ width: `${widthPct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {(stats.totalPositiveBytes > 0 || stats.totalNegativeBytes > 0) && (
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4 text-xs font-mono flex flex-wrap gap-4">
          <span className="text-emerald-400">Net Additions Recorded: +{stats.totalPositiveBytes} B</span>
          <span className="text-rose-400">Net Removals Recorded: -{stats.totalNegativeBytes} B</span>
        </div>
      )}
    </div>
  );
}
