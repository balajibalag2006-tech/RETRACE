'use client';

import React, { useState, useEffect, Suspense, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  Plus,
  Clock,
  ShieldCheck,
  Calendar,
  ArrowRight,
  BookOpen,
  Info,
  X,
  FileSearch,
  Share2,
  Search,
  History,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Scale,
  Layers,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ArrowLeftRight,
} from 'lucide-react';
import { DemoBadge } from '@/components/ui/DemoBadge';
import { Button } from '@/components/ui/Button';
import { DEMO_TIMELINE_EVENTS, DEMO_EVIDENCE_ITEMS } from '@/lib/constants';
import { formatObservedDate } from '@/lib/utils';
import { EventLifecycleType, TraceEvent, TraceObject, EvidenceItem, Observation, EpistemicState } from '@/types';
import { traceStore } from '@/lib/storage/traceStore';
import { AddTraceModal } from '@/components/modals/AddTraceModal';
import {
  HistoricalEvent,
  TimeDimension,
  SortDirection,
  TimeMachineState,
  ComparisonResult,
  HistoricalCoverageReport,
  normalizeHistoricalEvents,
  sortHistoricalEvents,
  inspectHistoricalState,
  compareHistoricalEvents,
  calculateHistoricalCoverage,
  sanitizeSourceText,
  HISTORICAL_STATE_UNAVAILABLE_MESSAGE,
} from '@/lib/timeline';

type ActiveTab = 'stream' | 'timemachine' | 'compare' | 'coverage';

function TimelineWorkspaceContent() {
  const searchParams = useSearchParams();
  const filterTraceId = searchParams.get('traceId');

  // Real store state
  const [realEvents, setRealEvents] = useState<TraceEvent[]>([]);
  const [realTraces, setRealTraces] = useState<TraceObject[]>([]);
  const [realEvidence, setRealEvidence] = useState<EvidenceItem[]>([]);
  const [realObservations, setRealObservations] = useState<Observation[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Partition toggle (Strictly separated; never mixed)
  const [dataMode, setDataMode] = useState<'real' | 'demo'>('real');

  // Active view workspace tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('stream');

  // Filters state with URL parameter sync without effect
  const [overrideTraceId, setOverrideTraceId] = useState<string | null>(null);
  const [prevFilterTraceId, setPrevFilterTraceId] = useState<string | null>(filterTraceId);

  if (filterTraceId !== prevFilterTraceId) {
    setPrevFilterTraceId(filterTraceId);
    setOverrideTraceId(null);
  }

  const selectedTraceId = overrideTraceId ?? (filterTraceId || 'all');
  const setSelectedTraceId = (id: string) => setOverrideTraceId(id);
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [selectedLifecycle, setSelectedLifecycle] = useState<'all' | EventLifecycleType>('all');
  const [selectedEpistemic, setSelectedEpistemic] = useState<'all' | EpistemicState>('all');
  const [temporalDimension, setTemporalDimension] = useState<TimeDimension>('source_time');
  const [sortDirection, setSortDirection] = useState<SortDirection>('newest_first');
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Expandable card details set
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(new Set());

  // Time Machine selection
  const [tmTargetIndex, setTmTargetIndex] = useState<number>(0);
  const [tmDateInput, setTmDateInput] = useState<string>('');

  // Comparison selection
  const [compareIdA, setCompareIdA] = useState<string>('');
  const [compareIdB, setCompareIdB] = useState<string>('');

  // Modals & inspection
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);
  const [inspectingEvent, setInspectingEvent] = useState<HistoricalEvent | null>(null);

  const isRealMode = dataMode === 'real';

  // Load real store data
  const loadData = useCallback(async () => {
    try {
      const [events, traces, evidence, obs] = await Promise.all([
        traceStore.getAllEvents(),
        traceStore.getAllTraces(),
        traceStore.getAllEvidence(),
        traceStore.getAllObservations(),
      ]);

      setRealEvents(events);
      setRealTraces(traces);
      setRealEvidence(evidence);
      setRealObservations(obs);

      if (events.length === 0) {
        setDataMode('demo');
      } else {
        setDataMode('real');
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
      setDataMode('demo');
    } finally {
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [events, traces, evidence, obs] = await Promise.all([
          traceStore.getAllEvents(),
          traceStore.getAllTraces(),
          traceStore.getAllEvidence(),
          traceStore.getAllObservations(),
        ]);
        if (!isMounted) return;
        setRealEvents(events);
        setRealTraces(traces);
        setRealEvidence(evidence);
        setRealObservations(obs);
        setDataMode(events.length === 0 ? 'demo' : 'real');
      } catch (err) {
        if (!isMounted) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setDataMode('demo');
      } finally {
        if (isMounted) setHasLoaded(true);
      }
    })();

    const unsubscribe = traceStore.subscribe(() => {
      loadData();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [loadData]);


  // Normalize events based on active partition (never mixed)
  const normalizedEvents: HistoricalEvent[] = useMemo(() => {
    if (isRealMode) {
      const traceMap = new Map(realTraces.map((t) => [t.id, t]));
      return realEvents.map((e) => {
        const tr = traceMap.get(e.objectId) || null;
        return normalizeHistoricalEvents([e], tr)[0];
      });
    } else {
      return normalizeHistoricalEvents(DEMO_TIMELINE_EVENTS);
    }
  }, [isRealMode, realEvents, realTraces]);

  const activeEvidence: EvidenceItem[] = useMemo(() => {
    return isRealMode ? realEvidence : DEMO_EVIDENCE_ITEMS;
  }, [isRealMode, realEvidence]);

  const activeObservations: Observation[] = useMemo(() => {
    return isRealMode ? realObservations : [];
  }, [isRealMode, realObservations]);

  // Filter events according to all active criteria
  const filteredEvents: HistoricalEvent[] = useMemo(() => {
    let result = normalizedEvents;

    // Filter by Trace Object
    if (selectedTraceId !== 'all') {
      result = result.filter((e) => e.objectId === selectedTraceId);
    }

    // Filter by Source
    if (selectedSource !== 'all') {
      result = result.filter((e) => e.sourceId === selectedSource);
    }

    // Filter by Lifecycle / Event Type
    if (selectedLifecycle !== 'all') {
      result = result.filter((e) => e.lifecycle === selectedLifecycle);
    }

    // Filter by Epistemic State
    if (selectedEpistemic !== 'all') {
      result = result.filter((e) => e.epistemicState === selectedEpistemic);
    }

    // Date Range Filtering
    if (startDate) {
      const startMs = new Date(startDate).getTime();
      if (!isNaN(startMs)) {
        result = result.filter((e) => {
          const t = new Date(e.sourceTime || e.observationTime).getTime();
          return !isNaN(t) && t >= startMs;
        });
      }
    }
    if (endDate) {
      // Include whole day
      const endMs = new Date(endDate).getTime() + 86400000;
      if (!isNaN(endMs)) {
        result = result.filter((e) => {
          const t = new Date(e.sourceTime || e.observationTime).getTime();
          return !isNaN(t) && t <= endMs;
        });
      }
    }

    // Search query: locally search description, title, author, comment, metadata
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((e) => {
        const text = [
          e.title,
          e.description,
          e.author,
          e.comment,
          e.sourceName,
          e.sourceEventId,
          e.sourceId,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return text.includes(q);
      });
    }

    // Deterministic sorting
    return sortHistoricalEvents(result, {
      timeDimension: temporalDimension,
      direction: sortDirection,
    });
  }, [
    normalizedEvents,
    selectedTraceId,
    selectedSource,
    selectedLifecycle,
    selectedEpistemic,
    startDate,
    endDate,
    searchQuery,
    temporalDimension,
    sortDirection,
  ]);

  // Chronologically ascending events for Time Machine
  const tmEvents: HistoricalEvent[] = useMemo(() => {
    let pool = normalizedEvents;
    if (selectedTraceId !== 'all') {
      pool = pool.filter((e) => e.objectId === selectedTraceId);
    }
    return sortHistoricalEvents(pool, {
      timeDimension: 'source_time',
      direction: 'oldest_first',
    });
  }, [normalizedEvents, selectedTraceId]);

  // Time Machine Inspection State
  const timeMachineState: TimeMachineState = useMemo(() => {
    return inspectHistoricalState(
      tmEvents,
      activeEvidence,
      tmTargetIndex,
      selectedTraceId !== 'all' ? selectedTraceId : (tmEvents[0]?.objectId || 'unknown')
    );
  }, [tmEvents, activeEvidence, tmTargetIndex, selectedTraceId]);

  // Comparison State
  const comparisonResult: ComparisonResult | null = useMemo(() => {
    if (!compareIdA || !compareIdB || compareIdA === compareIdB) return null;
    const evA = normalizedEvents.find((e) => e.id === compareIdA);
    const evB = normalizedEvents.find((e) => e.id === compareIdB);
    if (!evA || !evB) return null;
    return compareHistoricalEvents(evA, evB);
  }, [compareIdA, compareIdB, normalizedEvents]);

  // Historical Coverage Report
  const coverageReport: HistoricalCoverageReport = useMemo(() => {
    let pool = normalizedEvents;
    let traceObj: TraceObject | null = null;
    if (selectedTraceId !== 'all') {
      pool = pool.filter((e) => e.objectId === selectedTraceId);
      traceObj = realTraces.find((t) => t.id === selectedTraceId) || null;
    }
    return calculateHistoricalCoverage(pool, activeObservations, traceObj);
  }, [normalizedEvents, activeObservations, selectedTraceId, realTraces]);

  // Toggle card details
  const toggleExpanded = (id: string) => {
    setExpandedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Jump Time Machine
  const handleJumpToTimeMachine = (event: HistoricalEvent) => {
    const idx = tmEvents.findIndex((e) => e.id === event.id);
    if (idx !== -1) {
      setTmTargetIndex(idx);
    }
    if (event.objectId) {
      setSelectedTraceId(event.objectId);
    }
    setActiveTab('timemachine');
  };

  // Set for comparison
  const handleSelectForCompare = (event: HistoricalEvent) => {
    if (!compareIdA) {
      setCompareIdA(event.id);
    } else if (!compareIdB && compareIdA !== event.id) {
      setCompareIdB(event.id);
      setActiveTab('compare');
    } else {
      setCompareIdA(event.id);
      setCompareIdB('');
    }
  };

  if (!hasLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="text-center font-mono text-xs text-zinc-500 space-y-2">
          <Clock className="w-5 h-5 text-zinc-400 animate-spin mx-auto" />
          <div>Loading historical timeline engine...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col space-y-6 animate-in fade-in duration-300">
      {/* Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
              <History className="w-6 h-6 text-emerald-400" />
              <span>Timeline & Time Machine</span>
            </h1>
            {isRealMode ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                REAL USER DATA
              </span>
            ) : (
              <DemoBadge label="Example / Demo data" />
            )}
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Universal Digital Trace & History Intelligence Platform — Reconstruct what happened.
          </p>
        </div>

        {/* Partition Switcher & Add Trace */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center p-1 bg-zinc-900 rounded-xl border border-white/5 text-xs font-mono">
            <button
              onClick={() => setDataMode('real')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                isRealMode
                  ? 'bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/30'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Real Data ({realEvents.length})
            </button>
            <button
              onClick={() => setDataMode('demo')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                !isRealMode
                  ? 'bg-amber-500/10 text-amber-300 font-semibold border border-amber-500/30'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Demo Data ({DEMO_TIMELINE_EVENTS.length})
            </button>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsAddTraceOpen(true)}
            className="text-xs flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>Add Trace</span>
          </Button>
        </div>
      </div>

      {/* Prominent Mode Banner */}
      {!isRealMode ? (
        <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-xs text-amber-300/90 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Sparkles size={16} className="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold text-amber-300">Example / Demo Data:</span> The events displayed below demonstrate chronological lifecycle reconstruction. They are strictly isolated and never mixed with real user data.
            </div>
          </div>
          {realEvents.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDataMode('real')}
              className="text-xs shrink-0 text-amber-300 border-amber-500/30"
            >
              Switch to Real Data
            </Button>
          )}
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-300/90 flex items-start gap-3">
          <ShieldCheck size={16} className="text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold text-emerald-300">Real User History:</span> Every event shown is derived from actual stored evidence captured in your local vault. Missing historical timestamps remain strictly UNKNOWN without fabrication.
          </div>
        </div>
      )}

      {/* Storage Error Banner if load fails */}
      {loadError && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold text-red-200">Storage Load Error:</span> {loadError}
          </div>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex items-center gap-2 border-b border-white/5 pb-2 text-xs font-mono overflow-x-auto">
        <button
          onClick={() => setActiveTab('stream')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
            activeTab === 'stream'
              ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
          }`}
        >
          <Clock size={14} className={activeTab === 'stream' ? 'text-emerald-400' : 'text-zinc-500'} />
          <span>Timeline Stream</span>
          <span className="px-1.5 py-0.2 rounded-full bg-zinc-900 text-[10px] text-zinc-400 border border-white/5">
            {filteredEvents.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('timemachine')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
            activeTab === 'timemachine'
              ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
          }`}
        >
          <History size={14} className={activeTab === 'timemachine' ? 'text-sky-400' : 'text-zinc-500'} />
          <span>Time Machine</span>
        </button>

        <button
          onClick={() => setActiveTab('compare')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
            activeTab === 'compare'
              ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
          }`}
        >
          <Scale size={14} className={activeTab === 'compare' ? 'text-amber-400' : 'text-zinc-500'} />
          <span>Before & After Compare</span>
          {(compareIdA || compareIdB) && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-[10px] text-amber-300 border border-amber-500/30">
              {compareIdA && compareIdB ? 'Ready' : '1 Selected'}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('coverage')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
            activeTab === 'coverage'
              ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
          }`}
        >
          <Layers size={14} className={activeTab === 'coverage' ? 'text-purple-400' : 'text-zinc-500'} />
          <span>Historical Coverage & Gaps</span>
        </button>
      </div>

      {/* TAB 1: CHRONOLOGICAL TIMELINE STREAM */}
      {activeTab === 'stream' && (
        <div className="space-y-4">
          {/* Filter & Search Toolbar */}
          <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3.5">
            {/* Search and Trace Selector */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6 relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  placeholder="Search events, authors, descriptions, commit shas..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 font-mono"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {/* Trace Object Selector */}
              <div className="md:col-span-6 flex items-center gap-2">
                <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">Trace Object:</span>
                <select
                  value={selectedTraceId}
                  onChange={(e) => setSelectedTraceId(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500/50 font-mono"
                >
                  <option value="all">All Trace Objects ({isRealMode ? realTraces.length : 1})</option>
                  {isRealMode ? (
                    realTraces.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.displayName || t.name} ({t.id})
                      </option>
                    ))
                  ) : (
                    <option value="obj-doc-v1">security-telemetry-manifest.json (Demo)</option>
                  )}
                </select>
              </div>
            </div>

            {/* Granular Filters Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2 text-xs font-mono">
              {/* Sort Dimension */}
              <div>
                <label className="text-[10px] text-zinc-500 block mb-1">Time Dimension</label>
                <select
                  value={temporalDimension}
                  onChange={(e) => setTemporalDimension(e.target.value as TimeDimension)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs"
                >
                  <option value="source_time">Source Time (Historical)</option>
                  <option value="observation_time">Observation Time (RETRACE)</option>
                </select>
              </div>

              {/* Sort Order */}
              <div>
                <label className="text-[10px] text-zinc-500 block mb-1">Sort Direction</label>
                <select
                  value={sortDirection}
                  onChange={(e) => setSortDirection(e.target.value as SortDirection)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs"
                >
                  <option value="newest_first">Newest First ↓</option>
                  <option value="oldest_first">Oldest First ↑</option>
                </select>
              </div>

              {/* Source Filter */}
              <div>
                <label className="text-[10px] text-zinc-500 block mb-1">Source Filter</label>
                <select
                  value={selectedSource}
                  onChange={(e) => setSelectedSource(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs"
                >
                  <option value="all">All Sources</option>
                  <option value="USER_PROVIDED">USER_PROVIDED</option>
                  <option value="WIKIPEDIA_PUBLIC">WIKIPEDIA_PUBLIC</option>
                  <option value="GITHUB_PUBLIC">GITHUB_PUBLIC</option>
                  <option value="PUBLIC_WEB">PUBLIC_WEB</option>
                </select>
              </div>

              {/* Lifecycle Filter */}
              <div>
                <label className="text-[10px] text-zinc-500 block mb-1">Event Type / Lifecycle</label>
                <select
                  value={selectedLifecycle}
                  onChange={(e) => setSelectedLifecycle(e.target.value as EventLifecycleType | 'all')}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs"
                >
                  <option value="all">All Lifecycles</option>
                  <option value="revision">revision</option>
                  <option value="committed">committed</option>
                  <option value="captured">captured</option>
                  <option value="created">created</option>
                  <option value="modified">modified</option>
                  <option value="published">published</option>
                  <option value="archived">archived</option>
                </select>
              </div>

              {/* Epistemic State Filter */}
              <div>
                <label className="text-[10px] text-zinc-500 block mb-1">Epistemic State</label>
                <select
                  value={selectedEpistemic}
                  onChange={(e) => setSelectedEpistemic(e.target.value as EpistemicState | 'all')}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs"
                >
                  <option value="all">All Epistemic States</option>
                  <option value="OBSERVED">OBSERVED</option>
                  <option value="VERIFIED">VERIFIED</option>
                  <option value="INFERRED">INFERRED</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                </select>
              </div>

              {/* Date Boundaries */}
              <div className="flex items-center gap-1">
                <div className="flex-1">
                  <label className="text-[10px] text-zinc-500 block mb-1">Date Range</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-1.5 py-1 text-zinc-300 text-[11px]"
                      title="Start Date"
                    />
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-1.5 py-1 text-zinc-300 text-[11px]"
                      title="End Date"
                    />
                  </div>
                </div>
                {(startDate || endDate) && (
                  <button
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                    className="text-[10px] text-zinc-400 hover:text-white mt-4 p-1"
                    title="Clear date range"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Timeline Events Feed */}
          {filteredEvents.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-zinc-950/40 border border-white/5 space-y-3">
              <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center mx-auto text-zinc-500">
                <Calendar size={22} className="text-zinc-400" />
              </div>
              <h3 className="text-sm font-semibold text-white font-mono">
                No historical events recorded.
              </h3>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                No events match the selected filters or search criteria.
              </p>
              {isRealMode && (
                <div className="pt-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsAddTraceOpen(true)}
                    className="text-xs"
                  >
                    <Plus size={14} />
                    <span>Upload File or Trace Wikipedia / GitHub / Web</span>
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredEvents.map((evt, idx) => {
                const isExpanded = expandedEventIds.has(evt.id);
                const hasSourceTime = evt.sourceTime !== null && evt.sourceTimeAvailability === 'available';

                return (
                  <div
                    key={evt.id}
                    className="p-5 rounded-2xl bg-zinc-950/80 border border-white/5 hover:border-white/15 transition-all space-y-3.5 shadow-md"
                  >
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center font-mono text-xs text-emerald-400 shrink-0">
                          {idx + 1}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-white font-mono uppercase tracking-wide">
                              {evt.title}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-500/10 text-sky-300 border border-sky-500/30">
                              {evt.epistemicState}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300 border border-white/5">
                              {evt.lifecycle}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                            Source: <span className="text-emerald-400 font-semibold">{evt.sourceName || evt.sourceId}</span>
                            {evt.sourceEventId && (
                              <span className="text-zinc-500 ml-2">
                                ID: <span className="text-zinc-300">#{evt.sourceEventId}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap text-xs font-mono">
                        <button
                          onClick={() => handleJumpToTimeMachine(evt)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20 hover:bg-sky-500/20 transition-colors flex items-center gap-1"
                          title="Inspect state at this point in time"
                        >
                          <History size={12} />
                          <span>Time Machine</span>
                        </button>

                        <button
                          onClick={() => handleSelectForCompare(evt)}
                          className={`px-2.5 py-1 rounded-lg border transition-colors flex items-center gap-1 ${
                            compareIdA === evt.id || compareIdB === evt.id
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                              : 'bg-zinc-900 text-zinc-300 border-white/5 hover:text-white hover:bg-zinc-800'
                          }`}
                          title="Select event for before/after comparison"
                        >
                          <Scale size={12} />
                          <span>{compareIdA === evt.id ? 'Selected (A)' : compareIdB === evt.id ? 'Selected (B)' : 'Compare'}</span>
                        </button>

                        <Link href={`/app/trace?id=${evt.objectId}`}>
                          <span className="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300 border border-white/5 hover:text-white hover:bg-zinc-800 transition-colors flex items-center gap-1">
                            <FileSearch size={12} />
                            <span>Inspector</span>
                          </span>
                        </Link>

                        <Link href={`/app/graph?nodeId=node-event-${evt.id}&traceId=${evt.objectId}`}>
                          <span className="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300 border border-white/5 hover:text-white hover:bg-zinc-800 transition-colors flex items-center gap-1">
                            <Share2 size={12} />
                            <span>Graph</span>
                          </span>
                        </Link>

                        {evt.evidenceIds && evt.evidenceIds.length > 0 && (
                          <Link href={`/app/evidence?traceId=${evt.objectId}`}>
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors flex items-center gap-1">
                              <span>Evidence ({evt.evidenceIds.length})</span>
                              <ArrowRight size={11} />
                            </span>
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* DUAL TIMESTAMPS: STRICT SEPARATION */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-black/40 border border-white/5 text-xs font-mono">
                      <div className="space-y-0.5">
                        <div className="text-[10px] uppercase text-zinc-500 flex items-center justify-between">
                          <span className="flex items-center gap-1 text-amber-300 font-semibold">
                            <Clock size={11} className="text-amber-400" />
                            SOURCE EVENT TIME (Historical)
                          </span>
                          <span
                            className={`text-[9px] px-1.5 py-0.2 rounded border ${
                              evt.sourceTimeAvailability === 'available'
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                : 'bg-zinc-800 text-zinc-400 border-white/5'
                            }`}
                          >
                            {evt.sourceTimeAvailability === 'available'
                              ? evt.sourceTimePrecision.toUpperCase()
                              : 'UNAVAILABLE'}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-200">
                          {hasSourceTime
                            ? formatObservedDate(evt.sourceTime!)
                            : 'UNKNOWN (Source did not record a historical timestamp)'}
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <div className="text-[10px] uppercase text-zinc-500 flex items-center justify-between">
                          <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                            <ShieldCheck size={11} className="text-emerald-400" />
                            RETRACE OBSERVATION TIME
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            EXACT
                          </span>
                        </div>
                        <div className="text-xs text-zinc-300">
                          {formatObservedDate(evt.observationTime)}
                        </div>
                      </div>
                    </div>

                    {/* Description & Author */}
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400 flex-wrap">
                        {evt.actorOrAuthor && (
                          <span>
                            Author / Committer: <strong className="text-zinc-200 bg-zinc-900 px-1.5 py-0.5 rounded border border-white/5">{evt.actorOrAuthor}</strong>
                          </span>
                        )}
                        {evt.sizeDiff !== undefined && (
                          <span>
                            • Size Diff: <span className="text-zinc-300">{evt.sizeDiff.toLocaleString()} bytes</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-300 font-sans leading-relaxed pt-1">
                        {sanitizeSourceText(evt.description)}
                      </p>
                    </div>

                    {/* Expandable Details Toggle */}
                    <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs font-mono">
                      <button
                        onClick={() => toggleExpanded(evt.id)}
                        className="text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        <span>{isExpanded ? 'Hide Event Metadata' : 'View Full Event Metadata & Provenance'}</span>
                      </button>

                      <span className="text-[10px] text-zinc-500">
                        {evt.hasContentSnapshot ? 'Snapshot Captured' : 'Metadata Only'}
                      </span>
                    </div>

                    {/* Expanded Details Panel */}
                    {isExpanded && (
                      <div className="p-4 rounded-xl bg-black/50 border border-white/5 space-y-3 text-xs font-mono animate-in fade-in duration-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <span className="text-zinc-500">Unique Event ID: </span>
                            <span className="text-zinc-300">{evt.id}</span>
                          </div>
                          <div>
                            <span className="text-zinc-500">Trace Object ID: </span>
                            <span className="text-zinc-300">{evt.objectId}</span>
                          </div>
                          <div>
                            <span className="text-zinc-500">Source ID: </span>
                            <span className="text-zinc-300">{evt.sourceId}</span>
                          </div>
                          <div>
                            <span className="text-zinc-500">Content Snapshot Status: </span>
                            <span className="text-sky-300">
                              {evt.hasContentSnapshot ? 'Verified snapshot stored' : 'No snapshot captured (metadata only)'}
                            </span>
                          </div>
                        </div>

                        {evt.provenanceChain && evt.provenanceChain.length > 0 && (
                          <div className="space-y-1 pt-2 border-t border-white/5">
                            <span className="text-[10px] uppercase text-zinc-500 font-semibold block">Provenance Witness Chain:</span>
                            <div className="space-y-0.5">
                              {evt.provenanceChain.map((p, pIdx) => (
                                <div key={pIdx} className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                                  <span className="text-zinc-600">↳</span>
                                  <span>{p}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TIME MACHINE HISTORICAL INSPECTION */}
      {activeTab === 'timemachine' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="p-5 rounded-2xl bg-zinc-950/80 border border-sky-500/20 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-3">
              <div>
                <h2 className="text-base font-bold text-white font-mono flex items-center gap-2">
                  <History className="text-sky-400 w-4 h-4" />
                  <span>Time Machine: Historical State Inspection</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Reconstruct and inspect evidence-backed historical states for the selected trace object.
                </p>
              </div>

              {/* Object selector */}
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-zinc-500">Target Object:</span>
                <select
                  value={selectedTraceId}
                  onChange={(e) => {
                    setSelectedTraceId(e.target.value);
                    setTmTargetIndex(0);
                  }}
                  className="bg-black/40 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="all">Select Object...</option>
                  {isRealMode ? (
                    realTraces.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.displayName || t.name}
                      </option>
                    ))
                  ) : (
                    <option value="obj-doc-v1">security-telemetry-manifest.json (Demo)</option>
                  )}
                </select>
              </div>
            </div>

            {/* Stepper & Navigation Controls */}
            {tmEvents.length > 0 ? (
              <div className="space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-3.5 rounded-xl bg-black/40 border border-white/5">
                  {/* Step Buttons */}
                  <div className="flex items-center gap-1.5 font-mono text-xs flex-wrap">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTmTargetIndex(0)}
                      disabled={tmTargetIndex === 0}
                      className="text-xs h-8"
                    >
                      <SkipBack size={12} className="mr-1" />
                      <span>Earliest</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTmTargetIndex((prev) => Math.max(0, prev - 1))}
                      disabled={tmTargetIndex === 0}
                      className="text-xs h-8"
                    >
                      <ChevronLeft size={14} className="mr-1" />
                      <span>Previous</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTmTargetIndex((prev) => Math.min(tmEvents.length - 1, prev + 1))}
                      disabled={tmTargetIndex === tmEvents.length - 1}
                      className="text-xs h-8"
                    >
                      <span>Next</span>
                      <ChevronRight size={14} className="ml-1" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTmTargetIndex(tmEvents.length - 1)}
                      disabled={tmTargetIndex === tmEvents.length - 1}
                      className="text-xs h-8"
                    >
                      <span>Latest</span>
                      <SkipForward size={12} className="ml-1" />
                    </Button>
                  </div>

                  {/* Scrubber Slider */}
                  <div className="flex-1 max-w-md flex items-center gap-3">
                    <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                      Event {tmTargetIndex + 1} of {tmEvents.length}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={tmEvents.length - 1}
                      value={tmTargetIndex}
                      onChange={(e) => setTmTargetIndex(Number(e.target.value))}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </div>

                  {/* Date Input Jump */}
                  <div className="flex items-center gap-2">
                    <input
                      type="datetime-local"
                      value={tmDateInput}
                      onChange={(e) => setTmDateInput(e.target.value)}
                      className="bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-zinc-300 font-mono"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        if (!tmDateInput) return;
                        const targetMs = new Date(tmDateInput).getTime();
                        let foundIdx = 0;
                        for (let i = 0; i < tmEvents.length; i++) {
                          const evTime = new Date(tmEvents[i].sourceTime || tmEvents[i].observationTime).getTime();
                          if (evTime <= targetMs) foundIdx = i;
                        }
                        setTmTargetIndex(foundIdx);
                      }}
                      className="text-xs h-8"
                    >
                      Jump
                    </Button>
                  </div>
                </div>

                {/* Historical State Display Card */}
                {timeMachineState.selectedEvent && (
                  <div className="p-5 rounded-xl bg-zinc-900/60 border border-white/5 space-y-4">
                    {/* Event summary header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white font-mono">
                            {timeMachineState.selectedEvent.title}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-500/10 text-sky-400 border border-sky-500/30">
                            {timeMachineState.selectedEvent.epistemicState}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-400">
                            Source: {timeMachineState.selectedEvent.sourceName}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-300 mt-1 font-sans">
                          {timeMachineState.selectedEvent.description}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-mono">
                        <Link href={`/app/trace?id=${timeMachineState.traceObjectId}`}>
                          <Button variant="outline" size="sm" className="text-xs h-7">
                            <FileSearch size={12} className="mr-1" />
                            <span>Trace Inspector</span>
                          </Button>
                        </Link>
                        <Link href={`/app/graph?nodeId=node-event-${timeMachineState.selectedEvent.id}&traceId=${timeMachineState.traceObjectId}`}>
                          <Button variant="outline" size="sm" className="text-xs h-7 text-sky-400 border-sky-500/30">
                            <Share2 size={12} className="mr-1" />
                            <span>Graph Node</span>
                          </Button>
                        </Link>
                      </div>
                    </div>

                    {/* CONTENT AVAILABILITY GUARD: Step 6 Section 5 invariant */}
                    {!timeMachineState.reconstructable && (
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
                        <AlertCircle size={16} className="text-amber-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="font-semibold text-amber-200">
                            {HISTORICAL_STATE_UNAVAILABLE_MESSAGE}
                          </div>
                          <div className="text-[11px] text-amber-300/80 mt-0.5">
                            RETRACE only captured metadata records for this revision. Historical file contents were not stored. Showing verified historical metadata fields below.
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Field Status Breakdown */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider">
                        Historical Field Values & Delta
                      </h3>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                        {/* Known / Changed Fields */}
                        <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2">
                          <span className="text-[10px] text-emerald-400 uppercase font-semibold block">
                            Known Fields & Recent Changes ({Object.keys(timeMachineState.knownFields).length})
                          </span>
                          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {Object.entries(timeMachineState.knownFields).map(([k, v]) => (
                              <div key={k} className="flex justify-between items-center text-[11px] border-b border-white/5 pb-1">
                                <span className="text-zinc-400">{k}:</span>
                                <span className="text-zinc-200 font-semibold truncate max-w-[200px]" title={String(v)}>
                                  {String(v)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Unknown Fields */}
                        <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2">
                          <span className="text-[10px] text-zinc-500 uppercase font-semibold block">
                            Unknown / Uncaptured Attributes ({timeMachineState.unknownFields.length})
                          </span>
                          <div className="space-y-1 max-h-56 overflow-y-auto">
                            {timeMachineState.unknownFields.map((uf) => (
                              <div key={uf} className="text-[11px] text-zinc-500 flex items-center gap-1.5">
                                <span>•</span>
                                <span>{uf}</span>
                                <span className="text-[10px] text-amber-500/70 font-mono">(UNKNOWN)</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Supporting Evidence for this State */}
                    {timeMachineState.supportingEvidence.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-white/5">
                        <span className="text-[10px] uppercase text-zinc-500 font-mono font-semibold block">
                          Supporting Evidence Records:
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          {timeMachineState.supportingEvidence.map((ev) => (
                            <Link key={ev.id} href={`/app/evidence?traceId=${timeMachineState.traceObjectId}`}>
                              <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors flex items-center gap-1">
                                <span>{ev.id}</span>
                                <span className="text-zinc-500">({ev.evidenceType})</span>
                                <ArrowRight size={11} />
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 text-center text-xs font-mono text-zinc-500">
                No events recorded for this trace object.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BEFORE-AND-AFTER COMPARISON */}
      {activeTab === 'compare' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="p-5 rounded-2xl bg-zinc-950/80 border border-amber-500/20 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-3">
              <div>
                <h2 className="text-base font-bold text-white font-mono flex items-center gap-2">
                  <Scale className="text-amber-400 w-4 h-4" />
                  <span>Before-and-After Historical State Comparison</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Compare metadata and supporting evidence between two chronological observations.
                </p>
              </div>

              {/* Quick swap button */}
              {compareIdA && compareIdB && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const temp = compareIdA;
                    setCompareIdA(compareIdB);
                    setCompareIdB(temp);
                  }}
                  className="text-xs font-mono flex items-center gap-1.5"
                >
                  <ArrowLeftRight size={12} />
                  <span>Swap A & B</span>
                </Button>
              )}
            </div>

            {/* Event Selectors */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <span className="text-[10px] uppercase text-zinc-400 font-semibold block">State A (Select Event):</span>
                <select
                  value={compareIdA}
                  onChange={(e) => setCompareIdA(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs font-mono"
                >
                  <option value="">Select First Event...</option>
                  {normalizedEvents.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title} ({e.sourceName}) - {e.sourceTime || e.observationTime}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <span className="text-[10px] uppercase text-zinc-400 font-semibold block">State B (Select Event):</span>
                <select
                  value={compareIdB}
                  onChange={(e) => setCompareIdB(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 text-xs font-mono"
                >
                  <option value="">Select Second Event...</option>
                  {normalizedEvents.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title} ({e.sourceName}) - {e.sourceTime || e.observationTime}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Comparison Display */}
            {comparisonResult ? (
              <div className="space-y-4 pt-2">
                {/* Time Difference Banner */}
                <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <Clock size={14} className="text-amber-400" />
                    <span className="text-zinc-400">Time Difference:</span>
                    <strong className="text-amber-300">
                      {comparisonResult.timeDifferenceFormatted || 'UNKNOWN (One or both events lack source timestamps)'}
                    </strong>
                  </div>

                  <div className="text-[11px] text-zinc-400">
                    Comparing <span className="text-white font-semibold">#{comparisonResult.earlierEvent.id}</span> (Earlier) →{' '}
                    <span className="text-white font-semibold">#{comparisonResult.laterEvent.id}</span> (Later)
                  </div>
                </div>

                {/* Content Comparison Guard Banner */}
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 text-xs text-zinc-300 flex items-start gap-2.5">
                  <Info size={16} className="text-sky-400 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-semibold text-white">Content Comparison Notice: </span>
                    <span>{comparisonResult.contentComparisonNotice}</span>
                  </div>
                </div>

                {/* Metadata Changes Table */}
                <div className="space-y-2">
                  <h3 className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider">
                    Metadata Attributes Comparison ({comparisonResult.metadataChanges.length})
                  </h3>

                  <div className="overflow-x-auto rounded-xl border border-white/5">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-black/60 text-zinc-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Attribute</th>
                          <th className="py-2.5 px-3">Earlier Value</th>
                          <th className="py-2.5 px-3">Later Value</th>
                          <th className="py-2.5 px-3">Change Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 bg-zinc-900/40">
                        {comparisonResult.metadataChanges.map((mc) => (
                          <tr key={mc.field} className="hover:bg-white/5 transition-colors">
                            <td className="py-2 px-3 text-zinc-300 font-semibold">{mc.field}</td>
                            <td className="py-2 px-3 text-zinc-400">{String(mc.earlierValue)}</td>
                            <td className="py-2 px-3 text-zinc-200">{String(mc.laterValue)}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  mc.changeType === 'modified'
                                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                                    : mc.changeType === 'added'
                                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                    : mc.changeType === 'removed'
                                    ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                                    : 'bg-zinc-800 text-zinc-400'
                                }`}
                              >
                                {mc.changeType.toUpperCase()}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Supporting Evidence for Both */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono pt-2">
                  <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1">
                    <span className="text-[10px] uppercase text-zinc-500 font-semibold">Supporting Evidence (Earlier):</span>
                    <div className="text-[11px] text-zinc-300">
                      {comparisonResult.supportingEvidenceEarlier.length > 0
                        ? comparisonResult.supportingEvidenceEarlier.join(', ')
                        : 'None recorded'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1">
                    <span className="text-[10px] uppercase text-zinc-500 font-semibold">Supporting Evidence (Later):</span>
                    <div className="text-[11px] text-zinc-300">
                      {comparisonResult.supportingEvidenceLater.length > 0
                        ? comparisonResult.supportingEvidenceLater.join(', ')
                        : 'None recorded'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs font-mono text-zinc-500">
                Select two events above to perform an evidence-backed comparison.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HISTORICAL COVERAGE & GAPS */}
      {activeTab === 'coverage' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="p-5 rounded-2xl bg-zinc-950/80 border border-purple-500/20 space-y-4">
            <div className="border-b border-white/5 pb-3">
              <h2 className="text-base font-bold text-white font-mono flex items-center gap-2">
                <Layers className="text-purple-400 w-4 h-4" />
                <span>Historical Coverage & Epistemic Boundaries</span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Understand the completeness and known gaps in the available historical record.
              </p>
            </div>

            {/* Epistemic Disclaimer (Step 6 Section 7 invariant) */}
            <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-purple-200 flex items-start gap-2.5">
              <Info size={16} className="text-purple-400 mt-0.5 shrink-0" />
              <div>
                <span className="font-semibold text-purple-300">Epistemic Truth Guard: </span>
                <span>{coverageReport.coverageDisclaimer}</span>
              </div>
            </div>

            {/* Coverage Summary Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Earliest Retrieved Event:</span>
                <div className="text-sm font-bold text-amber-300">
                  {coverageReport.earliestSourceEventTime
                    ? formatObservedDate(coverageReport.earliestSourceEventTime)
                    : 'UNAVAILABLE'}
                </div>
                <span className="text-[10px] text-zinc-600 block">Not proven to be origin event</span>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Latest Retrieved Event:</span>
                <div className="text-sm font-bold text-amber-300">
                  {coverageReport.latestSourceEventTime
                    ? formatObservedDate(coverageReport.latestSourceEventTime)
                    : 'UNAVAILABLE'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">First Observed by RETRACE:</span>
                <div className="text-sm font-bold text-emerald-400">
                  {coverageReport.firstObservedAt
                    ? formatObservedDate(coverageReport.firstObservedAt)
                    : 'NOT RECORDED'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Last Observed by RETRACE:</span>
                <div className="text-sm font-bold text-emerald-400">
                  {coverageReport.lastObservedAt
                    ? formatObservedDate(coverageReport.lastObservedAt)
                    : 'NOT RECORDED'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Stored Historical Events:</span>
                <div className="text-sm font-bold text-white">{coverageReport.totalEvents}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Source Observations:</span>
                <div className="text-sm font-bold text-white">{coverageReport.distinctObservations}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Missing Source Timestamps:</span>
                <div className="text-sm font-bold text-amber-400">{coverageReport.missingTimestampCount}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Unreliable Timestamps:</span>
                <div className="text-sm font-bold text-zinc-400">{coverageReport.unreliableTimestampCount}</div>
              </div>
            </div>

            {/* Evidential Gaps List */}
            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider">
                Identified Gaps & Unobserved Intervals ({coverageReport.knownGaps.length})
              </h3>

              {coverageReport.knownGaps.length === 0 ? (
                <div className="p-6 rounded-xl bg-zinc-900/40 border border-white/5 text-xs text-zinc-400 font-mono text-center">
                  No gaps exceeding detection threshold found in current record set.
                </div>
              ) : (
                <div className="space-y-2">
                  {coverageReport.knownGaps.map((gap) => (
                    <div
                      key={gap.id}
                      className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="space-y-0.5">
                        <div className="text-zinc-200 font-semibold">{gap.description}</div>
                        {gap.from && gap.to && (
                          <div className="text-[11px] text-zinc-500">
                            From: {formatObservedDate(gap.from)} → To: {formatObservedDate(gap.to)}
                          </div>
                        )}
                      </div>

                      <span
                        className={`self-start sm:self-auto px-2 py-0.5 rounded text-[10px] font-bold ${
                          gap.status === 'CONFIRMED_GAP'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                            : 'bg-zinc-800 text-zinc-400 border border-white/5'
                        }`}
                      >
                        {gap.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Inspect Revision / Event Modal */}
      {inspectingEvent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-white/10 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                  <BookOpen size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white font-mono">
                    Inspect Event #{inspectingEvent.id}
                  </h3>
                  <div className="text-[10px] font-mono text-sky-400">
                    {inspectingEvent.sourceName || inspectingEvent.sourceId}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setInspectingEvent(null)}
                className="text-zinc-500 hover:text-white p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Source Event Time:</span>
                  <span className="text-amber-300 font-semibold">
                    {inspectingEvent.sourceTime || 'UNKNOWN'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">RETRACE Observation Time:</span>
                  <span className="text-emerald-400">{inspectingEvent.observationTime}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Author / Editor:</span>
                  <span className="text-white">{inspectingEvent.actorOrAuthor || 'UNKNOWN'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Epistemic State:</span>
                  <span className="text-sky-400 font-bold">{inspectingEvent.epistemicState}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500 uppercase">Description / Edit Summary:</span>
                <p className="text-zinc-300 font-sans text-xs">
                  {inspectingEvent.description}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/40 border border-white/5 text-[11px] text-zinc-400 flex items-start gap-2">
                <Info size={14} className="text-sky-400 mt-0.5 shrink-0" />
                <span>
                  {inspectingEvent.contentSnapshotSummary}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-white/10 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Link
                  href={`/app/evidence${inspectingEvent.objectId ? `?traceId=${inspectingEvent.objectId}` : ''}`}
                  onClick={() => setInspectingEvent(null)}
                >
                  <Button variant="outline" size="sm" className="text-xs">
                    <span>View Evidence</span>
                    <ArrowRight size={12} className="ml-1" />
                  </Button>
                </Link>

                <Link
                  href={`/app/graph?nodeId=node-event-${inspectingEvent.id}${inspectingEvent.objectId ? `&traceId=${inspectingEvent.objectId}` : ''}`}
                  onClick={() => setInspectingEvent(null)}
                >
                  <Button variant="outline" size="sm" className="text-xs text-sky-400 border-sky-500/30">
                    <Share2 size={12} className="mr-1" />
                    <span>View in Graph</span>
                  </Button>
                </Link>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => setInspectingEvent(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Trace Modal */}
      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
        onTraceCreated={() => {
          loadData();
          setDataMode('real');
        }}
      />
    </div>
  );
}

export default function TimelineWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="text-center font-mono text-xs text-zinc-500">
            Loading timeline view...
          </div>
        </div>
      }
    >
      <TimelineWorkspaceContent />
    </Suspense>
  );
}
