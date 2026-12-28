'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Play, Pause, SkipBack, SkipForward, ChevronsLeft, ChevronsRight, Clock } from 'lucide-react';
import { TraceEvent } from '@/types';
import { formatObservedDate } from '@/lib/utils';

interface UniversalTimeMachineProps {
  events: TraceEvent[];
  onCompareWithCurrent?: (eventId: string) => void;
}

export function UniversalTimeMachine({ events, onCompareWithCurrent }: UniversalTimeMachineProps) {
  const chronological = useMemo(
    () =>
      [...events].sort(
        (a, b) =>
          new Date(a.historicalTimestamp || a.timestamp).getTime() -
          new Date(b.historicalTimestamp || b.timestamp).getTime()
      ),
    [events]
  );

  const [index, setIndex] = useState(() => Math.max(0, chronological.length - 1));
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(1200);
  const [jumpDate, setJumpDate] = useState('');

  const safeIndex = Math.min(Math.max(0, index), Math.max(0, chronological.length - 1));
  const active = chronological[safeIndex];

  useEffect(() => {
    if (!isPlaying || chronological.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => {
        if (prev + 1 >= chronological.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, speedMs);
    return () => clearInterval(timer);
  }, [isPlaying, speedMs, chronological.length]);

  const handleJumpToDate = (isoDate: string) => {
    setJumpDate(isoDate);
    if (!isoDate || !chronological.length) return;
    const targetMs = new Date(isoDate).getTime();
    if (isNaN(targetMs)) return;
    let bestIdx = 0;
    let bestDiff = Infinity;
    chronological.forEach((e, i) => {
      const ms = new Date(e.historicalTimestamp || e.timestamp).getTime();
      const diff = Math.abs(ms - targetMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    });
    setIsPlaying(false);
    setIndex(bestIdx);
  };

  if (!chronological.length) {
    return (
      <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-6 text-center text-xs text-zinc-400">
        No historical records stored yet for Time Machine playback.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <Clock size={14} />
            <span>UNIVERSAL TIME MACHINE</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-400">
            Record <strong className="text-white">{safeIndex + 1}</strong> of{' '}
            <strong className="text-white">{chronological.length}</strong>
          </div>
        </div>

        {/* Timeline Scrubber */}
        <input
          type="range"
          min={0}
          max={Math.max(0, chronological.length - 1)}
          value={safeIndex}
          onChange={(e) => {
            setIsPlaying(false);
            setIndex(Number(e.target.value));
          }}
          className="w-full accent-emerald-400"
          aria-label="Timeline position"
        />

        {/* Transport Controls + Date Jump */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { setIsPlaying(false); setIndex(0); }}
              className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
              title="Earliest record"
            >
              <ChevronsLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => { setIsPlaying(false); setIndex(Math.max(0, safeIndex - 1)); }}
              className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
              title="Previous record"
            >
              <SkipBack size={14} />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              disabled={chronological.length <= 1}
              className="px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-1.5 disabled:opacity-40"
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => { setIsPlaying(false); setIndex(Math.min(chronological.length - 1, safeIndex + 1)); }}
              className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
              title="Next record"
            >
              <SkipForward size={14} />
            </button>
            <button
              type="button"
              onClick={() => { setIsPlaying(false); setIndex(chronological.length - 1); }}
              className="p-2 rounded-lg bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
              title="Latest record"
            >
              <ChevronsRight size={14} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={speedMs}
              onChange={(e) => setSpeedMs(Number(e.target.value))}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2 py-1.5 text-[11px] font-mono text-white"
              aria-label="Playback speed"
            >
              <option value={2000}>0.5x</option>
              <option value={1200}>1x</option>
              <option value={600}>2x</option>
              <option value={300}>4x</option>
            </select>
            <input
              type="date"
              value={jumpDate}
              onChange={(e) => handleJumpToDate(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-white/10 px-2 py-1 text-[11px] text-white"
              aria-label="Jump to nearest record by date"
            />
          </div>
        </div>
      </div>

      {/* Active Snapshot Detail Card */}
      {active && (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono text-zinc-500 uppercase">
                {active.sourceId} • {active.epistemicState || 'OBSERVED'}
              </div>
              <h3 className="text-sm font-semibold text-white">{active.title}</h3>
            </div>
            {onCompareWithCurrent && safeIndex < chronological.length - 1 && (
              <button
                type="button"
                onClick={() => onCompareWithCurrent(active.id)}
                className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium"
              >
                Compare with Latest
              </button>
            )}
          </div>

          <p className="text-xs text-zinc-300 leading-relaxed">{active.description}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-white/5 text-[11px] font-mono">
            <div>
              <span className="text-zinc-500">Source Event Time:</span>{' '}
              <span className="text-zinc-200">{formatObservedDate(active.historicalTimestamp || active.timestamp)}</span>
            </div>
            <div>
              <span className="text-zinc-500">RETRACE Observed:</span>{' '}
              <span className="text-zinc-200">{formatObservedDate(active.observedAt)}</span>
            </div>
            <div>
              <span className="text-zinc-500">Contributor:</span>{' '}
              <span className="text-zinc-200">{active.author || active.actorOrOrigin || 'UNKNOWN'}</span>
            </div>
            {active.revisionId && (
              <div>
                <span className="text-zinc-500">Revision ID:</span>{' '}
                <span className="text-cyan-300">{active.revisionId}</span>
              </div>
            )}
            {active.sizeDiff !== undefined && (
              <div>
                <span className="text-zinc-500">Byte Delta:</span>{' '}
                <span className={active.sizeDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {active.sizeDiff >= 0 ? `+${active.sizeDiff}` : active.sizeDiff} B
                </span>
              </div>
            )}
            <div>
              <span className="text-zinc-500">Supporting Evidence:</span>{' '}
              <span className="text-zinc-200">{active.evidenceIds.join(', ') || 'None'}</span>
            </div>
          </div>

          <div className="text-[10px] font-mono text-zinc-500">
            Note: Time Machine displays actual stored records only and never fabricates missing intermediate states.
          </div>
        </div>
      )}
    </div>
  );
}
