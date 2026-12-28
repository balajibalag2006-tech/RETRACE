'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Copy,
  Check,
  ShieldCheck,
  Clock,
  HardDrive,
  FileCheck2,
  ExternalLink,
  Info,
  Globe,
  BookOpen,
  Share2,
} from 'lucide-react';
import { TraceObject } from '@/types';
import { formatBytes, formatHash, formatObservedDate } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { graphQueries } from '@/lib/graph/graphQueries';
import { GraphStats } from '@/lib/graph/graphTypes';

interface TraceCapsuleProps {
  trace: TraceObject;
  eventsCount?: number;
  evidenceCount?: number;
  onViewTimeline?: () => void;
  onViewEvidence?: () => void;
  className?: string;
}

export function TraceCapsule({
  trace,
  eventsCount = 1,
  evidenceCount = 1,
  onViewTimeline,
  onViewEvidence,
  className = '',
}: TraceCapsuleProps) {
  const [copiedHash, setCopiedHash] = useState(false);
  const [graphStats, setGraphStats] = useState<GraphStats | null>(null);

  React.useEffect(() => {
    let isMounted = true;
    graphQueries.getGraphStats(trace.id).then((stats) => {
      if (isMounted) {
        setGraphStats(stats);
      }
    }).catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [trace.id]);

  const isWikipedia =
    trace.objectType === 'WIKIPEDIA_PAGE' ||
    trace.sourceId === 'WIKIPEDIA_PUBLIC' ||
    trace.originSourceId === 'WIKIPEDIA_PUBLIC';

  const handleCopyHash = () => {
    const hashToCopy = trace.sha256 || trace.integrityHash || trace.canonicalUrl || '';
    if (hashToCopy) {
      navigator.clipboard.writeText(hashToCopy);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2500);
    }
  };

  const objectTypeDisplay = (trace.objectType || trace.type || 'FILE').toUpperCase();
  const observedTimeDisplay = formatObservedDate(trace.capturedAt || trace.firstObservedAt);
  const sizeDisplay = typeof trace.size === 'number' ? formatBytes(trace.size) : 'UNKNOWN';

  if (isWikipedia) {
    const revisionCountDisplay =
      trace.revisionCount || trace.evidenceCount || evidenceCount || eventsCount;
    const earliestRev =
      trace.earliestRevisionDate ||
      (trace.metadata?.earliestRevisionFound as string) ||
      'UNKNOWN';
    const latestRev =
      trace.latestRevisionDate ||
      (trace.metadata?.latestRevisionRetrieved as string) ||
      'UNKNOWN';

    return (
      <div
        className={`rounded-2xl border border-white/10 bg-gradient-to-b from-[#121622] to-[#0c0e17] shadow-2xl p-6 sm:p-7 space-y-6 text-white ${className}`}
      >
        {/* Header bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <BookOpen size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono uppercase tracking-widest text-sky-400 font-semibold">
                  TRACE CAPSULE — WIKIPEDIA PAGE
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono bg-sky-500/10 text-sky-300 border border-sky-500/20">
                  PUBLIC REVISION HISTORY
                </span>
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">
                Public MediaWiki chronological revision archive
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 bg-black/40 px-3 py-1.5 rounded-xl border border-white/5">
            <Globe size={14} className="text-sky-400 shrink-0" />
            <span>Public MediaWiki API</span>
          </div>
        </div>

        {/* Wikipedia Capsule Data Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-black/30 border border-white/5">
          {/* Title */}
          <div className="col-span-2 space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Title</div>
            <div className="text-sm font-semibold text-white font-mono truncate" title={trace.name}>
              {trace.name}
            </div>
          </div>

          {/* Canonical URL */}
          <div className="col-span-2 space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Canonical URL</div>
            <a
              href={trace.canonicalUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono text-sky-400 hover:text-sky-300 truncate flex items-center gap-1"
            >
              <span className="truncate">{trace.canonicalUrl || 'UNKNOWN'}</span>
              <ExternalLink size={11} className="shrink-0" />
            </a>
          </div>

          {/* Page ID */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Page ID</div>
            <div className="text-xs font-mono text-zinc-200">{trace.externalId || 'UNKNOWN'}</div>
          </div>

          {/* Language */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Language</div>
            <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium bg-zinc-800 text-zinc-200 border border-white/10">
              {trace.language ? trace.language.toUpperCase() : 'UNKNOWN'}
            </div>
          </div>

          {/* Epistemic State */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Epistemic State</div>
            <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-bold bg-sky-500/10 text-sky-400 border border-sky-500/30">
              {trace.epistemicState || 'OBSERVED'}
            </div>
          </div>

          {/* Source */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Source</div>
            <div className="text-xs font-mono text-sky-400 font-medium">
              {trace.sourceId || 'WIKIPEDIA_PUBLIC'}
            </div>
          </div>

          {/* Earliest revision found in retrieved history */}
          <div className="col-span-2 space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">
              Earliest revision found in retrieved history
            </div>
            <div className="text-xs font-mono text-zinc-300">
              {earliestRev !== 'UNKNOWN' ? formatObservedDate(earliestRev) : 'UNKNOWN'}
            </div>
          </div>

          {/* Latest revision retrieved */}
          <div className="col-span-2 space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">
              Latest revision retrieved
            </div>
            <div className="text-xs font-mono text-zinc-300">
              {latestRev !== 'UNKNOWN' ? formatObservedDate(latestRev) : 'UNKNOWN'}
            </div>
          </div>

          {/* Number of revisions retrieved */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Revisions Retrieved</div>
            <div className="text-xs font-mono font-semibold text-emerald-400">
              {revisionCountDisplay}
            </div>
          </div>

          {/* Graph Nodes */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Graph Nodes</div>
            <div className="text-xs font-mono font-semibold text-sky-400">
              {graphStats ? graphStats.nodeCount : (typeof revisionCountDisplay === 'number' ? revisionCountDisplay + 2 : '...')}
            </div>
          </div>

          {/* Graph Relationships & Evidence-Backed */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Relationships</div>
            <div className="text-xs font-mono font-semibold text-emerald-400">
              {graphStats ? graphStats.relationshipCount : '...'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500">Evidence-Backed</div>
            <div className="text-xs font-mono font-semibold text-emerald-300">
              {graphStats ? graphStats.evidenceBackedRelationshipCount : '...'}
            </div>
          </div>

          {/* Observation Time */}
          <div className="col-span-2 space-y-1">
            <div className="text-[10px] font-mono uppercase text-zinc-500 flex items-center gap-1">
              <Clock size={11} className="text-zinc-500" />
              <span>Last RETRACE Observation Time</span>
            </div>
            <div className="text-xs font-mono text-zinc-200">{observedTimeDisplay}</div>
          </div>
        </div>

        {/* Epistemic Notice */}
        <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1.5 text-xs text-zinc-400">
          <div className="flex items-start gap-2">
            <Info size={14} className="text-sky-400 mt-0.5 shrink-0" />
            <div className="leading-relaxed text-[11px]">
              <span className="text-zinc-200 font-medium">Public Wikipedia Data:</span> RETRACE observed this information from the authorized public MediaWiki API. Epistemic state is <span className="text-sky-300 font-semibold">OBSERVED</span>. Earliest revision found reflects the retrieved history window, not guaranteed original creation.
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
          <div className="flex items-center gap-2 flex-wrap">
            {onViewTimeline ? (
              <Button variant="primary" size="sm" onClick={onViewTimeline}>
                <span>Inspect Timeline</span>
                <ExternalLink size={13} />
              </Button>
            ) : (
              <Link href={`/app/timeline?traceId=${trace.id}`}>
                <Button variant="primary" size="sm">
                  <span>Inspect Timeline</span>
                  <ExternalLink size={13} />
                </Button>
              </Link>
            )}

            {onViewEvidence ? (
              <Button variant="outline" size="sm" onClick={onViewEvidence}>
                <span>View Evidence ({revisionCountDisplay})</span>
              </Button>
            ) : (
              <Link href={`/app/evidence?traceId=${trace.id}`}>
                <Button variant="outline" size="sm">
                  <span>View Evidence ({revisionCountDisplay})</span>
                </Button>
              </Link>
            )}

            <Link href={`/app/graph?traceId=${trace.id}`}>
              <Button
                variant="outline"
                size="sm"
                className="text-xs flex items-center gap-1.5 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
              >
                <Share2 size={13} />
                <span>Open Trace Graph</span>
              </Button>
            </Link>
          </div>

          {trace.canonicalUrl && (
            <a
              href={trace.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-white transition-colors"
            >
              <span>Original Article</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-white/10 bg-gradient-to-b from-[#121622] to-[#0c0e17] shadow-2xl p-6 sm:p-7 space-y-6 text-white ${className}`}
    >
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <FileCheck2 size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-widest text-emerald-400 font-semibold">
                TRACE CAPSULE
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono bg-sky-500/10 text-sky-300 border border-sky-500/20">
                PROCESSED LOCALLY
              </span>
            </div>
            <div className="text-xs text-zinc-400 mt-0.5">
              Cryptographically sealed local artifact record
            </div>
          </div>
        </div>

        {/* Local Processing Guarantee Pill */}
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 bg-black/40 px-3 py-1.5 rounded-xl border border-white/5">
          <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
          <span>No third-party upload</span>
        </div>
      </div>

      {/* Capsule Data Grid (Exact Fields) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-black/30 border border-white/5">
        {/* Field 1: Object */}
        <div className="col-span-2 space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Object</div>
          <div className="text-sm font-semibold text-white font-mono truncate" title={trace.name}>
            {trace.name}
          </div>
        </div>

        {/* Field 2: Type */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Type</div>
          <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium bg-zinc-800 text-zinc-200 border border-white/10">
            {objectTypeDisplay}
          </div>
        </div>

        {/* Field 3: Size */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Size</div>
          <div className="text-xs font-mono text-zinc-200">{sizeDisplay}</div>
        </div>

        {/* Field 4: Observed */}
        <div className="col-span-2 space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500 flex items-center gap-1">
            <Clock size={11} className="text-zinc-500" />
            <span>Observed</span>
          </div>
          <div className="text-xs font-mono text-zinc-200">{observedTimeDisplay}</div>
        </div>

        {/* Field 5: State */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">State</div>
          <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-bold bg-sky-500/10 text-sky-400 border border-sky-500/30">
            {trace.epistemicState || 'OBSERVED'}
          </div>
        </div>

        {/* Field 6: Source */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500 flex items-center gap-1">
            <HardDrive size={11} className="text-zinc-500" />
            <span>Source</span>
          </div>
          <div className="text-xs font-mono text-emerald-400 font-medium">
            {trace.sourceId === 'USER_PROVIDED' ? 'USER PROVIDED' : trace.sourceId || 'USER PROVIDED'}
          </div>
        </div>

        {/* Field 7: SHA-256 Digest */}
        <div className="col-span-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
            <span>SHA-256 (INTEGRITY FINGERPRINT)</span>
            <button
              onClick={handleCopyHash}
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1"
              title="Copy integrity fingerprint"
            >
              {copiedHash ? (
                <span className="text-emerald-400 flex items-center gap-1 text-[10px]">
                  <Check size={11} /> Copied
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px]">
                  <Copy size={11} /> Copy
                </span>
              )}
            </button>
          </div>
          <div
            className="font-mono text-xs text-emerald-300 bg-black/60 px-2.5 py-1.5 rounded border border-white/5 truncate select-all cursor-pointer hover:border-emerald-500/30 transition-all"
            onClick={handleCopyHash}
            title={trace.sha256}
          >
            {formatHash(trace.sha256 || '', 8, 8)}
          </div>
        </div>

        {/* Field 8 & 9: Events & Evidence Counts */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Events</div>
          <div className="text-xs font-mono font-semibold text-zinc-200">
            {eventsCount}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Evidence</div>
          <div className="text-xs font-mono font-semibold text-zinc-200">
            {evidenceCount}
          </div>
        </div>

        {/* Graph Nodes */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Graph Nodes</div>
          <div className="text-xs font-mono font-semibold text-sky-400">
            {graphStats ? graphStats.nodeCount : eventsCount + evidenceCount + 2}
          </div>
        </div>

        {/* Graph Relationships & Evidence-Backed */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Relationships</div>
          <div className="text-xs font-mono font-semibold text-emerald-400">
            {graphStats ? graphStats.relationshipCount : '...'}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase text-zinc-500">Evidence-Backed</div>
          <div className="text-xs font-mono font-semibold text-emerald-300">
            {graphStats ? graphStats.evidenceBackedRelationshipCount : '...'}
          </div>
        </div>
      </div>

      {/* Explanatory Epistemic & Privacy Footnotes */}
      <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1.5 text-xs text-zinc-400">
        <div className="flex items-start gap-2">
          <Info size={14} className="text-sky-400 mt-0.5 shrink-0" />
          <div className="leading-relaxed text-[11px]">
            <span className="text-zinc-200 font-medium">Processed locally:</span> Your original file was not uploaded to a third-party service. The SHA-256 digest is an{' '}
            <span className="text-emerald-300 font-semibold">integrity fingerprint</span> establishing that file bytes were observed at capture time, not an authenticity proof.
          </div>
        </div>
      </div>

      {/* Action Buttons: [ View Timeline ] [ View Evidence ] [ Open Trace Graph ] [ Copy Hash ] */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
        <div className="flex items-center gap-2 flex-wrap">
          {onViewTimeline ? (
            <Button variant="primary" size="sm" onClick={onViewTimeline}>
              <span>View Timeline</span>
              <ExternalLink size={13} />
            </Button>
          ) : (
            <Link href={`/app/timeline?traceId=${trace.id}`}>
              <Button variant="primary" size="sm">
                <span>View Timeline</span>
                <ExternalLink size={13} />
              </Button>
            </Link>
          )}

          {onViewEvidence ? (
            <Button variant="outline" size="sm" onClick={onViewEvidence}>
              <span>View Evidence</span>
            </Button>
          ) : (
            <Link href={`/app/evidence?traceId=${trace.id}`}>
              <Button variant="outline" size="sm">
                <span>View Evidence</span>
              </Button>
            </Link>
          )}

          <Link href={`/app/graph?traceId=${trace.id}`}>
            <Button
              variant="outline"
              size="sm"
              className="text-xs flex items-center gap-1.5 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
            >
              <Share2 size={13} />
              <span>Open Trace Graph</span>
            </Button>
          </Link>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={handleCopyHash}
          className="font-mono text-xs"
        >
          {copiedHash ? (
            <>
              <Check size={13} className="text-emerald-400" />
              <span>Fingerprint Copied</span>
            </>
          ) : (
            <>
              <Copy size={13} />
              <span>Copy Hash</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
