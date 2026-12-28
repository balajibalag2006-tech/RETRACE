'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info, AlertTriangle, HelpCircle, Users, Clock, Layers } from 'lucide-react';
import { TraceObject, EvidenceItem, TraceEvent, Observation, ConflictRecord } from '@/types';
import { classifyDigitalContent } from '@/lib/intelligence/classification/contentClassifier';
import { formatObservedDate } from '@/lib/utils';

interface UniversalContentExplorerProps {
  trace: TraceObject;
  evidence: EvidenceItem[];
  events: TraceEvent[];
  observations: Observation[];
  conflicts: ConflictRecord[];
}

export function UniversalContentExplorer({
  trace,
  evidence,
  events,
  observations,
  conflicts,
}: UniversalContentExplorerProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const classification = classifyDigitalContent({
    url: trace.canonicalUrl,
    filename: trace.name,
    mimeType: trace.mimeType,
    sourceId: trace.sourceId,
    objectType: String(trace.objectType),
  });

  const sortedEvents = [...events].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const earliest = sortedEvents[0];
  const latest = sortedEvents[sortedEvents.length - 1];
  const contributors = Array.from(
    new Set(
      events
        .map((e) => e.author || e.actorOrOrigin)
        .filter((v): v is string => Boolean(v && v !== 'UNKNOWN'))
    )
  );
  const sources = Array.from(
    new Set([trace.sourceId || trace.originSourceId || 'UNKNOWN', ...observations.map((o) => o.sourceId)].filter(Boolean))
  );

  const addedCount = events.filter((e) => (e.sizeDiff ?? 0) > 0).length;
  const removedCount = events.filter((e) => (e.sizeDiff ?? 0) < 0).length;

  const unknowns: string[] = [];
  if (!trace.createdAt || trace.createdAt === 'UNKNOWN') {
    unknowns.push('Original filesystem or real-world creation timestamp is not established.');
  }
  if (sources.length < 2) {
    unknowns.push('No independent second-source corroboration is currently attached.');
  }
  if (classification.capabilityStatus !== 'IMPLEMENTED') {
    unknowns.push(`Source capability status: ${classification.capabilityStatus} — ${classification.statusReason}`);
  }
  unknowns.push('Retrieved records do not guarantee complete historical totality outside accessible observations.');

  const sections = [
    {
      num: '01',
      title: 'What is this content?',
      body: `"${trace.displayName || trace.name}" is classified as a ${classification.label}${classification.platform ? ` (${classification.platform})` : ''}. Capability status: ${classification.capabilityStatus.replace(/_/g, ' ')}.`,
      icon: Info,
    },
    {
      num: '02',
      title: 'Where was it observed?',
      body: `Observed from ${sources.join(', ')}${trace.canonicalUrl ? ` (${trace.canonicalUrl})` : ' inside your local browser sandbox'}.`,
      icon: Layers,
    },
    {
      num: '03',
      title: 'When was it first publicly observable?',
      body: earliest
        ? `${formatObservedDate(earliest.historicalTimestamp || earliest.timestamp)} (${earliest.title}).`
        : trace.firstObservedAt
        ? `${formatObservedDate(trace.firstObservedAt)} (first RETRACE observation).`
        : 'UNKNOWN — not established from current evidence.',
      icon: Clock,
    },
    {
      num: '04',
      title: 'When was it last updated?',
      body: latest
        ? `${formatObservedDate(latest.historicalTimestamp || latest.timestamp)} (${latest.title}).`
        : trace.lastObservedAt
        ? formatObservedDate(trace.lastObservedAt)
        : 'UNKNOWN.',
      icon: Clock,
    },
    {
      num: '05',
      title: 'How many historical records are available?',
      body: `${events.length} timeline event(s), ${evidence.length} sealed evidence record(s), and ${observations.length || trace.observationCount || 1} observation(s) stored locally.`,
      icon: Layers,
    },
    {
      num: '06',
      title: 'What changes have occurred?',
      body:
        events.length <= 1
          ? 'Only a single initial capture/observation record is currently stored. Refresh source history or compare two versions to track changes.'
          : `${events.length} recorded lifecycle/history events span the observed period${conflicts.length ? ` with ${conflicts.length} detected conflict(s)` : ''}.`,
      icon: Info,
    },
    {
      num: '07–08',
      title: 'What was added / removed?',
      body:
        addedCount > 0 || removedCount > 0
          ? `${addedCount} event(s) increased byte size and ${removedCount} event(s) decreased byte size. Open Compare for exact content diffs.`
          : 'No line-level additions or removals recorded yet. Open Compare to diff revisions, commits, or two uploaded document versions.',
      icon: Info,
    },
    {
      num: '09',
      title: 'Who contributed (when publicly available)?',
      body:
        contributors.length > 0
          ? `${contributors.slice(0, 8).join(', ')}${contributors.length > 8 ? ` (+${contributors.length - 8} more)` : ''}. Public pseudonyms only — real identities are never inferred.`
          : 'UNKNOWN — no public author or contributor identifier was established.',
      icon: Users,
    },
    {
      num: '10',
      title: 'What other evidence is connected?',
      body: `${evidence.length} linked evidence record(s) and ${observations.length} observation(s) are connected. View the Connections/Graph workspace for relational edges.`,
      icon: Layers,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <div key={sec.num} className="rounded-xl border border-white/10 bg-zinc-900/50 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-400">
                <Icon size={13} />
                <span>{sec.num}</span>
                <span className="text-zinc-200 font-sans font-semibold text-xs">{sec.title}</span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{sec.body}</p>
            </div>
          );
        })}

        {/* 11. What remains unknown */}
        <div className="md:col-span-2 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <HelpCircle size={14} />
            <span>11. What information remains unknown?</span>
          </div>
          <ul className="space-y-1 text-xs text-amber-100/85 list-disc list-inside">
            {unknowns.map((u, idx) => (
              <li key={idx}>{u}</li>
            ))}
          </ul>
          {conflicts.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs text-rose-300 pt-1">
              <AlertTriangle size={13} />
              <span>{conflicts.length} active source conflict(s) require manual review.</span>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Advanced Details (raw hashes, internal IDs, database fields) */}
      <div className="rounded-xl border border-white/10 bg-zinc-950/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-mono text-zinc-300 hover:bg-white/5 transition-colors"
        >
          <span>ADVANCED DETAILS (Hashes, Internal IDs &amp; Raw Metadata)</span>
          {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        {showAdvanced && (
          <div className="px-4 pb-4 pt-2 border-t border-white/5 space-y-2 text-[11px] font-mono text-zinc-400">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div><span className="text-zinc-500">Trace ID:</span> <span className="text-zinc-200 select-all">{trace.id}</span></div>
              <div><span className="text-zinc-500">Object Type:</span> <span className="text-zinc-200">{String(trace.objectType)}</span></div>
              <div className="sm:col-span-2 break-all"><span className="text-zinc-500">Canonical Identity:</span> <span className="text-cyan-300 select-all">{trace.canonicalIdentity || 'UNKNOWN'}</span></div>
              <div className="sm:col-span-2 break-all"><span className="text-zinc-500">Identity Fingerprint:</span> <span className="text-cyan-300 select-all">{trace.identityFingerprint || 'UNKNOWN'}</span></div>
              {trace.sha256 && (
                <div className="sm:col-span-2 break-all"><span className="text-zinc-500">SHA-256 Integrity Digest:</span> <span className="text-emerald-400 select-all">{trace.sha256}</span></div>
              )}
              <div><span className="text-zinc-500">Epistemic State:</span> <span className="text-zinc-200">{trace.epistemicState || 'OBSERVED'}</span></div>
              <div><span className="text-zinc-500">MIME Type:</span> <span className="text-zinc-200">{trace.mimeType || 'UNKNOWN'}</span></div>
            </div>
            {trace.metadata && Object.keys(trace.metadata).length > 0 && (
              <div className="pt-2 border-t border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">Raw Source Metadata</div>
                {Object.entries(trace.metadata).map(([k, v]) => (
                  <div key={k} className="break-all">
                    <span className="text-zinc-500">{k}:</span>{' '}
                    <span className="text-zinc-300">{String(v)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
