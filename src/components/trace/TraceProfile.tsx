'use client';

import React from 'react';
import {
  ShieldCheck,
  Fingerprint,
  Clock,
  Database,
  Layers,
} from 'lucide-react';
import { TraceObject, EvidenceItem, TraceEvent, Observation, ConflictRecord } from '@/types';
import { calculateEvidenceCoverage, calculateHistorySummary } from '@/lib/intelligence/identity';
import { formatObservedDate } from '@/lib/utils';
import { DemoBadge } from '@/components/ui/DemoBadge';

interface TraceProfileProps {
  trace: TraceObject;
  evidence?: EvidenceItem[];
  events?: TraceEvent[];
  observations?: Observation[];
  conflicts?: ConflictRecord[];
}

export function TraceProfile({
  trace,
  evidence = [],
  events = [],
  observations = [],
  conflicts = [],
}: TraceProfileProps) {
  const coverage = calculateEvidenceCoverage(trace, evidence);
  const history = calculateHistorySummary(trace, events, observations);

  const displayTitle = trace.displayName || trace.name;
  const canonicalId = trace.canonicalIdentity || trace.canonicalUrl || trace.sha256 || 'UNKNOWN_IDENTITY';
  const identityStatus = trace.identityStatus || (trace.canonicalIdentity ? 'CONFIRMED' : 'UNRESOLVED');
  const fingerprint = trace.identityFingerprint || 'fingerprint-not-calculated';

  return (
    <div className="space-y-6">
      {/* 1. Header Card: Identity & Status */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 backdrop-blur-sm relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                {trace.objectType.toUpperCase()}
              </span>
              <span className={`text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded border ${
                identityStatus === 'CONFIRMED'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
              }`}>
                {identityStatus}
              </span>
              {conflicts.length > 0 && (
                <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-mono">
                  {conflicts.length} CONFLICT{conflicts.length > 1 ? 'S' : ''}
                </span>
              )}
              {trace.isDemo && <DemoBadge />}
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight break-all">
              {displayTitle}
            </h1>
            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono break-all">
              <Fingerprint size={14} className="text-cyan-400 shrink-0" />
              <span>OBJECT IDENTITY:</span>
              <span className="text-slate-200 select-all">{canonicalId}</span>
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0 bg-slate-950/40 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              IDENTITY FINGERPRINT
            </span>
            <span className="font-mono text-xs text-cyan-300 font-semibold select-all">
              {fingerprint}
            </span>
            {trace.sha256 && (
              <span className="text-[11px] text-slate-400 font-mono">
                SHA-256: {trace.sha256.slice(0, 16)}...
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Grid of Core Intelligence Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Observations Metric */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium flex items-center gap-1.5">
              <Clock size={14} className="text-cyan-400" />
              OBSERVATIONS
            </span>
            <span className="font-mono font-bold text-white">{history.observationCount}</span>
          </div>
          <div className="text-xs space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-500">First Observed:</span>
              <span className="font-mono">{formatObservedDate(history.firstRetraceObservationTime)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Last Observed:</span>
              <span className="font-mono">{formatObservedDate(history.latestRetraceObservationTime)}</span>
            </div>
            {history.firstKnownSourceEventTime && (
              <div className="flex justify-between border-t border-slate-800/60 pt-1">
                <span className="text-slate-500">Source Event:</span>
                <span className="font-mono">{formatObservedDate(history.firstKnownSourceEventTime)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Evidence Metric */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium flex items-center gap-1.5">
              <Database size={14} className="text-emerald-400" />
              EVIDENCE VAULT
            </span>
            <span className="font-mono font-bold text-white">{evidence.length}</span>
          </div>
          <div className="text-xs space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-500">Observed Records:</span>
              <span className="font-mono text-emerald-400">{coverage.observedCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Verified Records:</span>
              <span className="font-mono text-indigo-400">{coverage.verifiedCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Integrity Digest:</span>
              <span className="font-mono text-slate-400 truncate max-w-[120px]">
                {trace.integrityHash ? trace.integrityHash.slice(0, 10) + '...' : 'UNKNOWN'}
              </span>
            </div>
          </div>
        </div>

        {/* Timeline & History Metric */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium flex items-center gap-1.5">
              <Layers size={14} className="text-amber-400" />
              HISTORY SUMMARY
            </span>
            <span className="font-mono font-bold text-white">{events.length}</span>
          </div>
          <div className="text-xs space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-500">Timeline Events:</span>
              <span className="font-mono text-white">{events.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Revisions:</span>
              <span className="font-mono text-slate-400">{trace.revisionCount || events.length}</span>
            </div>
            <div className="text-[11px] text-amber-300/80 italic pt-1 truncate">
              {history.provenanceNotice}
            </div>
          </div>
        </div>

        {/* Epistemic Status & Coverage */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-indigo-400" />
              EVIDENCE COVERAGE
            </span>
            <span className="font-mono font-bold text-indigo-300">
              {trace.epistemicState || 'OBSERVED'}
            </span>
          </div>
          <div className="text-xs space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-500">Observed Facts:</span>
              <span className="font-mono text-emerald-400">{coverage.observedCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Inferred:</span>
              <span className="font-mono text-amber-400">{coverage.inferredCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Unknown Facts:</span>
              <span className="font-mono text-slate-400">{coverage.unknownCount}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
