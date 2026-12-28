'use client';

import React, { useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  History,
  Pause,
  Play,
  XCircle,
  Loader2,
  Database,
  Share2,
  Archive,
} from 'lucide-react';
import { TraceObject, EvidenceItem, TraceEvent, Observation, ConflictRecord } from '@/types';
import {
  DEFAULT_HISTORY_FILTER_STATE,
  HistoryRetrievalProgress,
  TraceInspectorTab,
  UniversalHistoryFilterState,
} from '@/lib/history/universalHistoryTypes';
import { applyUniversalHistoryFilters } from '@/lib/history/historyRetrievalEngine';
import { UniversalHistorySelector } from './UniversalHistorySelector';
import { UniversalContentExplorer } from './UniversalContentExplorer';
import { UniversalCompareView } from './UniversalCompareView';
import { UniversalTimeMachine } from './UniversalTimeMachine';
import { UniversalAnalyticsPanel } from './UniversalAnalyticsPanel';
import { UniversalAiInsightsPanel } from './UniversalAiInsightsPanel';
import {
  buildOfficialWikipediaEditUrl,
  parseCanonicalWikipediaRef,
} from '@/lib/connectors/wikipedia/explorer';
import { fetchWikipediaRevisionHistory } from '@/lib/connectors/wikipedia/client';
import { fetchGitHubRepoData } from '@/lib/connectors/github/client';
import {
  discoverWebArchiveSnapshots,
  findClosestArchiveSnapshot,
  WebArchiveSnapshot,
} from '@/lib/connectors/web/archiveClient';
import { formatObservedDate } from '@/lib/utils';

interface UniversalTraceInspectorProps {
  trace: TraceObject;
  evidence: EvidenceItem[];
  events: TraceEvent[];
  observations: Observation[];
  conflicts: ConflictRecord[];
}

export function UniversalTraceInspector({
  trace,
  evidence,
  events,
  observations,
  conflicts,
}: UniversalTraceInspectorProps) {
  const isWikipedia =
    String(trace.objectType).toUpperCase() === 'WIKIPEDIA_PAGE' ||
    String(trace.sourceId || '').toUpperCase().includes('WIKIPEDIA') ||
    Boolean(trace.canonicalUrl?.includes('wikipedia.org'));
  const isGitHub =
    String(trace.objectType).toUpperCase() === 'GITHUB_REPOSITORY' ||
    String(trace.sourceId || '').toUpperCase().includes('GITHUB') ||
    Boolean(trace.canonicalUrl?.includes('github.com'));
  const isWeb =
    String(trace.objectType).toUpperCase() === 'WEB_PAGE' ||
    String(trace.sourceId || '').toUpperCase().includes('WEB');

  const tabs: { id: TraceInspectorTab; label: string }[] = [
    { id: 'overview', label: 'OVERVIEW' },
    { id: 'full_history', label: 'FULL HISTORY' },
    ...(isWikipedia || isGitHub ? [{ id: 'edit_explorer' as const, label: 'EDIT EXPLORER' }] : []),
    { id: 'time_machine', label: 'TIME MACHINE' },
    { id: 'compare', label: 'COMPARE' },
    { id: 'connections', label: 'CONNECTIONS' },
    { id: 'analytics', label: 'ANALYTICS' },
    { id: 'ai_insights', label: 'AI INSIGHTS' },
    { id: 'evidence', label: 'EVIDENCE' },
    { id: 'advanced', label: 'ADVANCED DETAILS' },
  ];

  const [activeTab, setActiveTab] = useState<TraceInspectorTab>('overview');
  const [filters, setFilters] = useState<UniversalHistoryFilterState>(DEFAULT_HISTORY_FILTER_STATE);

  // Live full-history retrieval state (Phase 20: pause/resume/cancel/progress)
  const [retrievalProgress, setRetrievalProgress] = useState<HistoryRetrievalProgress | null>(null);
  const [extraEvents, setExtraEvents] = useState<TraceEvent[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const pausedRef = useRef(false);
  const resumeCursorRef = useRef<string | null>(null);

  // Web Archive discovery state (Phase 8)
  const [archiveSnapshots, setArchiveSnapshots] = useState<WebArchiveSnapshot[]>([]);
  const [archiveStatus, setArchiveStatus] = useState<string | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveDateQuery, setArchiveDateQuery] = useState('');

  const allEvents = useMemo(() => {
    const map = new Map<string, TraceEvent>();
    for (const e of events) map.set(e.id, e);
    for (const e of extraEvents) if (!map.has(e.id)) map.set(e.id, e);
    return Array.from(map.values());
  }, [events, extraEvents]);

  const filterableRecords = useMemo(
    () =>
      allEvents.map((e) => ({
        id: e.id,
        timestamp: e.historicalTimestamp || e.timestamp,
        sourceId: e.sourceId,
        eventType: e.lifecycle,
        contributor: e.author || e.actorOrOrigin,
        revisionId: e.revisionId,
        evidenceStatus: e.epistemicState || e.verificationStatus?.toUpperCase(),
        text: `${e.title} ${e.description} ${e.comment || ''}`,
        raw: e,
      })),
    [allEvents]
  );

  const filteredResult = useMemo(
    () => applyUniversalHistoryFilters(filterableRecords, filters),
    [filterableRecords, filters]
  );

  const availableSources = useMemo(
    () => Array.from(new Set(allEvents.map((e) => e.sourceId))),
    [allEvents]
  );
  const availableEventTypes = useMemo(
    () => Array.from(new Set(allEvents.map((e) => e.lifecycle))),
    [allEvents]
  );

  const officialWikiEditUrl = isWikipedia && trace.canonicalUrl
    ? buildOfficialWikipediaEditUrl(trace.canonicalUrl)
    : null;

  const startWikipediaFullHistory = async (resume = false) => {
    if (!trace.canonicalUrl) return;
    const ref = parseCanonicalWikipediaRef(trace.canonicalUrl);
    if (!ref) return;

    pausedRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;
    const started = Date.now();

    setRetrievalProgress({
      sourceId: 'src-wikipedia',
      stage: 'fetching',
      recordsCollected: resume ? extraEvents.length : 0,
      batchesCompleted: 0,
      earliestTimestamp: null,
      latestTimestamp: null,
      elapsedMs: 0,
      hasMore: true,
    });

    const result = await fetchWikipediaRevisionHistory(
      {
        rawUrl: trace.canonicalUrl,
        canonicalUrl: trace.canonicalUrl,
        hostname: new URL(trace.canonicalUrl).hostname,
        language: ref.language,
        title: ref.title,
        apiEndpoint: ref.apiEndpoint,
      },
      {
        fetchAll: true,
        resumeToken: resume ? resumeCursorRef.current || undefined : undefined,
        signal: controller.signal,
        isPaused: () => pausedRef.current,
        onBatch: ({ batchNumber, batchRevisions, totalCollected, resumeToken, hasMore }) => {
          resumeCursorRef.current = resumeToken;
          const mapped: TraceEvent[] = batchRevisions.map((rev) => ({
            id: `wiki-rev-${rev.revid}`,
            objectId: trace.id,
            lifecycle: 'revision',
            title: `Revision #${rev.revid}`,
            description: rev.comment || 'No edit summary provided.',
            timestamp: rev.timestamp,
            historicalTimestamp: rev.timestamp,
            observedAt: new Date().toISOString(),
            revisionId: String(rev.revid),
            author: rev.user || 'UNKNOWN',
            comment: rev.comment || 'UNKNOWN',
            sourceId: 'WIKIPEDIA_PUBLIC',
            sourceName: 'Wikipedia Revisions',
            verificationStatus: 'observed',
            epistemicState: 'OBSERVED',
            evidenceIds: [],
            isDemo: trace.isDemo,
          }));
          setExtraEvents((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...mapped.filter((m) => !seen.has(m.id))];
          });
          setRetrievalProgress({
            sourceId: 'src-wikipedia',
            stage: hasMore ? 'fetching' : 'completed',
            recordsCollected: totalCollected,
            batchesCompleted: batchNumber,
            earliestTimestamp: batchRevisions[batchRevisions.length - 1]?.timestamp || null,
            latestTimestamp: batchRevisions[0]?.timestamp || null,
            elapsedMs: Date.now() - started,
            hasMore,
            resumeCursor: resumeToken,
          });
        },
      }
    );

    resumeCursorRef.current = result.resumeToken || null;
    setRetrievalProgress((prev) => ({
      sourceId: 'src-wikipedia',
      stage:
        result.stopReason === 'USER_PAUSED'
          ? 'paused'
          : result.stopReason === 'USER_CANCELLED'
          ? 'cancelled'
          : result.success
          ? 'completed'
          : 'error',
      recordsCollected: prev?.recordsCollected || 0,
      batchesCompleted: result.batchesCompleted || prev?.batchesCompleted || 0,
      earliestTimestamp: prev?.earliestTimestamp || null,
      latestTimestamp: prev?.latestTimestamp || null,
      elapsedMs: Date.now() - started,
      hasMore: Boolean(result.hasMore),
      stopReason: result.stopReason,
      error: result.error,
      resumeCursor: result.resumeToken || null,
    }));
  };

  const startGitHubFullHistory = async (resume = false) => {
    const owner = trace.externalIdentifiers?.owner || trace.canonicalUrl?.match(/github\.com\/([^/]+)\/([^/]+)/)?.[1];
    const repo = trace.externalIdentifiers?.repo || trace.canonicalUrl?.match(/github\.com\/([^/]+)\/([^/]+)/)?.[2]?.replace(/\.git$/, '');
    if (!owner || !repo || !trace.canonicalUrl) return;

    pausedRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;
    const started = Date.now();

    setRetrievalProgress({
      sourceId: 'src-github',
      stage: 'fetching',
      recordsCollected: resume ? extraEvents.length : 0,
      batchesCompleted: 0,
      earliestTimestamp: null,
      latestTimestamp: null,
      elapsedMs: 0,
      hasMore: true,
    });

    const result = await fetchGitHubRepoData(
      { owner, repo, canonicalUrl: trace.canonicalUrl },
      {
        fetchAll: true,
        resumeUrl: resume ? resumeCursorRef.current || undefined : undefined,
        signal: controller.signal,
        isPaused: () => pausedRef.current,
        onBatch: ({ batchNumber, batchCommits, totalCollected, nextPageUrl, hasMore }) => {
          resumeCursorRef.current = nextPageUrl;
          const mapped: TraceEvent[] = batchCommits.map((c) => ({
            id: `gh-commit-${c.sha.slice(0, 12)}`,
            objectId: trace.id,
            lifecycle: 'committed',
            title: `Commit ${c.sha.slice(0, 7)}`,
            description: c.commit.message,
            timestamp: c.commit.author?.date || new Date().toISOString(),
            historicalTimestamp: c.commit.author?.date || undefined,
            observedAt: new Date().toISOString(),
            revisionId: c.sha,
            author: c.commit.author?.name || 'UNKNOWN',
            comment: c.commit.message,
            sourceId: 'GITHUB_PUBLIC',
            sourceName: 'GitHub Public API',
            verificationStatus: 'observed',
            epistemicState: 'OBSERVED',
            evidenceIds: [],
            isDemo: trace.isDemo,
          }));
          setExtraEvents((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...mapped.filter((m) => !seen.has(m.id))];
          });
          setRetrievalProgress({
            sourceId: 'src-github',
            stage: hasMore ? 'fetching' : 'completed',
            recordsCollected: totalCollected,
            batchesCompleted: batchNumber,
            earliestTimestamp: batchCommits[batchCommits.length - 1]?.commit.author?.date || null,
            latestTimestamp: batchCommits[0]?.commit.author?.date || null,
            elapsedMs: Date.now() - started,
            hasMore,
            resumeCursor: nextPageUrl,
          });
        },
      }
    );

    resumeCursorRef.current = result.nextPageUrl || null;
    setRetrievalProgress((prev) => ({
      sourceId: 'src-github',
      stage:
        result.stopReason === 'USER_PAUSED'
          ? 'paused'
          : result.stopReason === 'USER_CANCELLED'
          ? 'cancelled'
          : result.success
          ? 'completed'
          : 'error',
      recordsCollected: prev?.recordsCollected || 0,
      batchesCompleted: result.batchesCompleted || prev?.batchesCompleted || 0,
      earliestTimestamp: prev?.earliestTimestamp || null,
      latestTimestamp: prev?.latestTimestamp || null,
      elapsedMs: Date.now() - started,
      hasMore: Boolean(result.hasMore),
      stopReason: result.stopReason,
      error: result.error,
      resumeCursor: result.nextPageUrl || null,
    }));
  };

  const handleDiscoverArchive = async () => {
    if (!trace.canonicalUrl) return;
    setArchiveLoading(true);
    setArchiveStatus(null);
    const res = await discoverWebArchiveSnapshots(trace.canonicalUrl, { limit: 100 });
    setArchiveLoading(false);
    if (!res.success) {
      setArchiveStatus(res.error || 'Archive discovery failed.');
      return;
    }
    setArchiveSnapshots(res.snapshots);
    setArchiveStatus(res.notice || `Found ${res.snapshots.length} publicly indexed snapshot(s).`);
  };

  const closestArchive = useMemo(
    () => (archiveDateQuery ? findClosestArchiveSnapshot(archiveSnapshots, archiveDateQuery) : null),
    [archiveSnapshots, archiveDateQuery]
  );

  return (
    <div className="space-y-4">
      {/* Navigation Bar (Phase 19) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex flex-wrap gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-mono tracking-wider border transition-colors ${
                activeTab === tab.id
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-zinc-900/70 text-zinc-400 border-white/5 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Source-Specific Explicit Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {isWikipedia && !trace.isDemo && (
            <button
              type="button"
              onClick={() => startWikipediaFullHistory(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-medium hover:bg-sky-500/25"
            >
              <History size={13} /> Fetch Full Accessible History
            </button>
          )}
          {officialWikiEditUrl && (
            <a
              href={officialWikiEditUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 border border-white/10 text-zinc-200 text-[11px] font-medium hover:text-white"
            >
              Edit on Wikipedia <ExternalLink size={12} />
            </a>
          )}
          {isGitHub && !trace.isDemo && (
            <button
              type="button"
              onClick={() => startGitHubFullHistory(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[11px] font-medium hover:bg-purple-500/25"
            >
              <History size={13} /> Fetch Full Commit History
            </button>
          )}
          {isWeb && trace.canonicalUrl && !trace.isDemo && (
            <button
              type="button"
              onClick={handleDiscoverArchive}
              disabled={archiveLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-medium hover:bg-amber-500/25 disabled:opacity-50"
            >
              <Archive size={13} /> {archiveLoading ? 'Checking Archive…' : 'Discover Archive Snapshots'}
            </button>
          )}
        </div>
      </div>

      {/* Live Retrieval Progress Panel (Phase 20 — Pause / Resume / Cancel / Retry) */}
      {retrievalProgress && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          <div className="space-y-0.5 text-zinc-200">
            <div className="flex items-center gap-2">
              {retrievalProgress.stage === 'fetching' && <Loader2 size={13} className="animate-spin text-sky-400" />}
              <span className="uppercase text-sky-300">{retrievalProgress.stage}</span>
              <span>• {retrievalProgress.recordsCollected} records</span>
              <span>• {retrievalProgress.batchesCompleted} batch(es)</span>
              <span>• {Math.round(retrievalProgress.elapsedMs)}ms</span>
            </div>
            {retrievalProgress.error && <div className="text-rose-300 text-[11px]">{retrievalProgress.error}</div>}
          </div>
          <div className="flex items-center gap-2">
            {retrievalProgress.stage === 'fetching' && (
              <>
                <button
                  type="button"
                  onClick={() => { pausedRef.current = true; }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 text-amber-300 border border-amber-500/30 text-[11px]"
                >
                  <Pause size={11} /> Pause
                </button>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 text-rose-300 border border-rose-500/30 text-[11px]"
                >
                  <XCircle size={11} /> Cancel
                </button>
              </>
            )}
            {retrievalProgress.stage === 'paused' && retrievalProgress.resumeCursor && (
              <button
                type="button"
                onClick={() => (isWikipedia ? startWikipediaFullHistory(true) : startGitHubFullHistory(true))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px]"
              >
                <Play size={11} /> Resume
              </button>
            )}
          </div>
        </div>
      )}

      {/* Web Archive Discovery Panel */}
      {(archiveStatus || archiveSnapshots.length > 0) && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-amber-300">INTERNET ARCHIVE SNAPSHOTS ({archiveSnapshots.length})</span>
            <input
              type="date"
              value={archiveDateQuery}
              onChange={(e) => setArchiveDateQuery(e.target.value)}
              className="rounded-lg bg-zinc-950 border border-white/10 px-2 py-1 text-[11px] text-white"
              aria-label="Find closest archive snapshot date"
            />
          </div>
          {archiveStatus && <p className="text-amber-100/80">{archiveStatus}</p>}
          {closestArchive?.snapshot && (
            <div className="p-2.5 rounded-lg bg-zinc-950/70 border border-white/10 text-[11px] font-mono">
              {closestArchive.exactMatch ? 'Exact date match: ' : 'Closest available snapshot: '}
              <a href={closestArchive.snapshot.archiveUrl} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">
                {formatObservedDate(closestArchive.snapshot.capturedAt)}
              </a>
              {closestArchive.distanceHours !== null && !closestArchive.exactMatch && (
                <span className="text-zinc-500"> ({closestArchive.distanceHours}h offset)</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <UniversalContentExplorer
          trace={trace}
          evidence={evidence}
          events={allEvents}
          observations={observations}
          conflicts={conflicts}
        />
      )}

      {(activeTab === 'full_history' || activeTab === 'edit_explorer') && (
        <div className="space-y-4">
          <UniversalHistorySelector
            filters={filters}
            onChange={setFilters}
            totalStoredCount={filteredResult.totalStoredCount}
            totalMatchingCount={filteredResult.totalMatchingCount}
            displayedCount={filteredResult.displayedRecords.length}
            availableSources={availableSources}
            availableEventTypes={availableEventTypes}
            showRevisionFilter={isWikipedia || isGitHub}
            showContributorFilter={isWikipedia || isGitHub}
          />

          <div className="rounded-2xl border border-white/10 bg-zinc-950/60 divide-y divide-white/5 max-h-[520px] overflow-y-auto">
            {filteredResult.displayedRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No historical records match the active filter criteria.
              </div>
            ) : (
              filteredResult.displayedRecords.map((item) => (
                <div key={item.id} className="p-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">{item.raw.title}</span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {formatObservedDate(item.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 break-words">{item.raw.description}</p>
                  <div className="flex flex-wrap gap-3 text-[10px] font-mono text-zinc-500">
                    <span>Source: {item.sourceId}</span>
                    <span>By: {item.contributor || 'UNKNOWN'}</span>
                    {item.revisionId && <span className="text-cyan-400">ID: {item.revisionId.slice(0, 12)}</span>}
                    <span>Status: {item.evidenceStatus || 'OBSERVED'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'time_machine' && (
        <UniversalTimeMachine
          events={allEvents}
          onCompareWithCurrent={() => setActiveTab('compare')}
        />
      )}

      {activeTab === 'compare' && <UniversalCompareView events={allEvents} />}

      {activeTab === 'connections' && (
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-mono text-emerald-400">
            <Share2 size={14} /> CONNECTED EVIDENCE &amp; GRAPH
          </div>
          <p className="text-zinc-300">
            {evidence.length} evidence item(s), {allEvents.length} timeline event(s), and {observations.length} observation(s) are linked to this trace.
          </p>
          <Link
            href={`/app/graph?traceId=${trace.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-medium"
          >
            Open Relational Trace Graph <ExternalLink size={12} />
          </Link>
        </div>
      )}

      {activeTab === 'analytics' && (
        <UniversalAnalyticsPanel
          events={allEvents}
          evidence={evidence}
          conflicts={conflicts}
          onSelectYear={(year) => {
            setFilters({ ...DEFAULT_HISTORY_FILTER_STATE, datePreset: 'specific_year', specificYear: year, recordWindow: 'all' });
            setActiveTab('full_history');
          }}
          onSelectContributor={(contributor) => {
            setFilters({ ...DEFAULT_HISTORY_FILTER_STATE, contributor, recordWindow: 'all' });
            setActiveTab('full_history');
          }}
        />
      )}

      {activeTab === 'ai_insights' && (
        <UniversalAiInsightsPanel
          trace={trace}
          evidence={evidence}
          events={allEvents}
          conflicts={conflicts}
        />
      )}

      {activeTab === 'evidence' && (
        <div className="rounded-xl border border-white/10 bg-zinc-950/60 divide-y divide-white/5">
          {evidence.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">No evidence records linked yet.</div>
          ) : (
            evidence.map((ev) => (
              <div key={ev.id} className="p-3.5 space-y-1 text-xs">
                <div className="flex flex-wrap justify-between gap-2 font-mono">
                  <span className="text-emerald-400 flex items-center gap-1.5">
                    <Database size={12} /> {ev.id}
                  </span>
                  <span className="text-zinc-500">{ev.epistemicState || 'OBSERVED'}</span>
                </div>
                <div className="text-zinc-300">{ev.rawPayloadSummary}</div>
                {(ev.sha256 || ev.hash) && (
                  <div className="font-mono text-[10px] text-zinc-500 break-all">
                    SHA-256: {ev.sha256 || ev.hash}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'advanced' && (
        <div className="rounded-xl border border-white/10 bg-zinc-950/80 p-4 font-mono text-[11px] text-zinc-400 space-y-1.5 overflow-x-auto">
          <div><span className="text-zinc-500">trace.id:</span> <span className="text-zinc-200 select-all">{trace.id}</span></div>
          <div><span className="text-zinc-500">canonicalIdentity:</span> <span className="text-cyan-300 select-all">{trace.canonicalIdentity || 'UNKNOWN'}</span></div>
          <div><span className="text-zinc-500">identityFingerprint:</span> <span className="text-cyan-300 select-all">{trace.identityFingerprint || 'UNKNOWN'}</span></div>
          <div><span className="text-zinc-500">sha256:</span> <span className="text-emerald-400 select-all">{trace.sha256 || 'N/A'}</span></div>
          <div><span className="text-zinc-500">sourceId:</span> <span className="text-zinc-200">{trace.sourceId || 'UNKNOWN'}</span></div>
          <div><span className="text-zinc-500">objectType:</span> <span className="text-zinc-200">{String(trace.objectType)}</span></div>
          <div><span className="text-zinc-500">createdAt:</span> <span className="text-zinc-200">{trace.createdAt || 'UNKNOWN'}</span></div>
          <div><span className="text-zinc-500">capturedAt:</span> <span className="text-zinc-200">{trace.capturedAt || 'UNKNOWN'}</span></div>
        </div>
      )}
    </div>
  );
}
