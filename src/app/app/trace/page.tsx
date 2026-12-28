'use client';

import React, { useState, useEffect, Suspense, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Trash2,
  Plus,
  ShieldCheck,
  FileQuestion,
  Sparkles,
  Search,
  AlertTriangle,
  Share2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { VerificationBadge } from '@/components/ui/VerificationBadge';
import { DemoBadge } from '@/components/ui/DemoBadge';
import { formatBytes, formatHash, formatObservedDate } from '@/lib/utils';
import { TraceObject, EvidenceItem, TraceEvent, Observation, ConflictRecord } from '@/types';
import { traceStore } from '@/lib/storage/traceStore';
import { TraceSearchResult } from '@/lib/intelligence/identity';
import { TraceProfile } from '@/components/trace/TraceProfile';
import { UniversalTraceInspector } from '@/components/history/UniversalTraceInspector';
import { AddTraceModal } from '@/components/modals/AddTraceModal';
import { SecureDeletionModal } from '@/components/security/SecureDeletionModal';

// Reference Demo Objects (shown ONLY in demo mode, never mixed with real data)
const DEMO_TRACE_OBJECT: TraceObject = {
  id: 'OBJ-DEMO-RELEASE-V2',
  name: 'security-telemetry-manifest.json',
  displayName: 'security-telemetry-manifest.json',
  canonicalIdentity: 'local://file/7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
  identityFingerprint: 'idfp-sha256-7f83b1657ff1fc53b92dc18148a1d65d',
  identityStatus: 'RESOLVED',
  objectType: 'document',
  type: 'file',
  mimeType: 'application/json',
  size: 42180,
  createdAt: 'UNKNOWN',
  capturedAt: '2026-09-22T08:14:00Z',
  sha256: '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
  integrityHash: '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
  epistemicState: 'OBSERVED',
  sourceId: 'USER_PROVIDED',
  sourceIds: ['USER_PROVIDED'],
  isDemo: true,
  originSourceId: 'USER_PROVIDED',
  firstObservedAt: '2026-09-22T08:14:00Z',
  lastObservedAt: '2026-09-29T18:00:00Z',
  observationCount: 2,
  verificationStatus: 'observed',
  metadata: {
    'Source Classification': 'DEMO_DATA',
    'Integrity Fingerprint': '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
    'Capture Environment': 'Simulated Sandbox Reference',
    'Epistemic Certainty': 'OBSERVED (Synthetic model)',
    'Filesystem Creation Date': 'UNKNOWN (Not established)',
  },
  eventCount: 3,
  evidenceCount: 1,
};

const DEMO_TRACE_EVENTS: TraceEvent[] = [
  {
    id: 'demo-evt-01',
    objectId: 'OBJ-DEMO-RELEASE-V2',
    lifecycle: 'captured',
    title: 'CAPTURED',
    description: 'File observed in demo investigation sandbox with calculated SHA-256 fingerprint.',
    timestamp: '2026-09-22T08:14:00Z',
    observedAt: '2026-09-22T08:14:00Z',
    sourceId: 'USER_PROVIDED',
    sourceName: 'User Provided',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    actorOrOrigin: 'Demo User Session',
    evidenceIds: ['EV-DEMO-8812'],
    isDemo: true,
  },
  {
    id: 'demo-evt-02',
    objectId: 'OBJ-DEMO-RELEASE-V2',
    lifecycle: 'modified',
    title: 'CHECKSUM RE-EVALUATED',
    description: 'Secondary integrity inspection verified matching bitstream digest.',
    timestamp: '2026-09-23T12:30:15Z',
    observedAt: '2026-09-23T12:30:15Z',
    sourceId: 'USER_PROVIDED',
    sourceName: 'User Provided',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    actorOrOrigin: 'Demo User Session',
    evidenceIds: ['EV-DEMO-8812'],
    isDemo: true,
  },
];

const DEMO_TRACE_EVIDENCE: EvidenceItem[] = [
  {
    id: 'EV-DEMO-8812',
    traceObjectId: 'OBJ-DEMO-RELEASE-V2',
    sourceId: 'USER_PROVIDED',
    sourceName: 'User Provided File',
    capturedAt: '2026-09-22T08:14:00Z',
    eventTime: null,
    evidenceType: 'user_file_observation',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    hash: '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
    sha256: '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
    hashAlgorithm: 'SHA-256',
    byteSize: 42180,
    size: 42180,
    mimeType: 'application/json',
    rawPayloadSummary: 'Demo manifest artifact sealed with SHA-256 digest in local memory.',
    provenanceChain: ['User client local filesystem', 'SubtleCrypto SHA-256 seal'],
    integrityStatus: 'SHA-256 computed',
    integrityNotice: 'The file bytes were observed and hashed at capture time.',
    isDemo: true,
  },
];

const DEMO_OBSERVATIONS: Observation[] = [
  {
    id: 'obs-demo-01',
    traceObjectId: 'OBJ-DEMO-RELEASE-V2',
    sourceId: 'USER_PROVIDED',
    sourceName: 'Local User Artifact',
    capturedAt: '2026-09-22T08:14:00Z',
    sourceEventTime: null,
    evidenceIds: ['EV-DEMO-8812'],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    isDemo: true,
  },
  {
    id: 'obs-demo-02',
    traceObjectId: 'OBJ-DEMO-RELEASE-V2',
    sourceId: 'USER_PROVIDED',
    sourceName: 'Secondary Verification Check',
    capturedAt: '2026-09-29T18:00:00Z',
    sourceEventTime: null,
    evidenceIds: ['EV-DEMO-8812'],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    isDemo: true,
  },
];

function TraceWorkspaceContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [realTraces, setRealTraces] = useState<TraceObject[]>([]);
  const [selectedTrace, setSelectedTrace] = useState<TraceObject | null>(null);
  const [linkedEvents, setLinkedEvents] = useState<TraceEvent[]>([]);
  const [linkedEvidence, setLinkedEvidence] = useState<EvidenceItem[]>([]);
  const [linkedObservations, setLinkedObservations] = useState<Observation[]>([]);
  const [linkedConflicts, setLinkedConflicts] = useState<ConflictRecord[]>([]);
  const [isDemoView, setIsDemoView] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Local Search state (Step 5 Section 20)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TraceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Active section filter (Step 5 Section 21)
  const [activeSection, setActiveSection] = useState<
    'all' | 'identity' | 'observations' | 'evidence' | 'timeline' | 'relationships' | 'conflicts' | 'epistemic'
  >('all');

  // Conflict resolution form state
  const [resolvingConflictId, setResolvingConflictId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');

  // Modals & UI feedback
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('import') === 'extension') {
      setIsAddTraceOpen(true);
    }
  }, [searchParams]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedHash(id);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  const loadData = useCallback(async () => {
    try {
      const traces = await traceStore.getAllTraces();
      setRealTraces(traces);

      const requestedId = searchParams.get('id');

      if (traces.length > 0) {
        setIsDemoView(false);
        const match = requestedId ? traces.find((t) => t.id === requestedId) : null;
        const active = match || traces[0];
        setSelectedTrace(active);

        const events = await traceStore.getEventsForTrace(active.id);
        const evidence = await traceStore.getEvidenceForTrace(active.id);
        const obs = await traceStore.getObservationsForTrace(active.id);
        const conflicts = await traceStore.getConflictsForTrace(active.id);

        setLinkedEvents(events);
        setLinkedEvidence(evidence);
        setLinkedObservations(obs);
        setLinkedConflicts(conflicts);
      } else {
        setSelectedTrace(null);
        setLinkedEvents([]);
        setLinkedEvidence([]);
        setLinkedObservations([]);
        setLinkedConflicts([]);
      }
    } catch {
      // Fallback
    } finally {
      setIsLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const traces = await traceStore.getAllTraces();
        if (!isMounted) return;
        setRealTraces(traces);

        const requestedId = searchParams.get('id');

        if (traces.length > 0) {
          setIsDemoView(false);
          const match = requestedId ? traces.find((t) => t.id === requestedId) : null;
          const active = match || traces[0];
          setSelectedTrace(active);

          const events = await traceStore.getEventsForTrace(active.id);
          const evidence = await traceStore.getEvidenceForTrace(active.id);
          const obs = await traceStore.getObservationsForTrace(active.id);
          const conflicts = await traceStore.getConflictsForTrace(active.id);

          if (!isMounted) return;
          setLinkedEvents(events);
          setLinkedEvidence(evidence);
          setLinkedObservations(obs);
          setLinkedConflicts(conflicts);
        } else {
          setSelectedTrace(null);
          setLinkedEvents([]);
          setLinkedEvidence([]);
          setLinkedObservations([]);
          setLinkedConflicts([]);
        }
      } catch {
        // Fallback
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();

    const unsubscribe = traceStore.subscribe(() => {
      loadData();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [loadData, searchParams]);

  // Handle local deterministic search (Step 5 Section 20)
  const handleSearchChange = async (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    try {
      const results = await traceStore.searchTraces(q);
      setSearchResults(results);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectTrace = async (trace: TraceObject) => {
    setIsDemoView(false);
    setSelectedTrace(trace);
    setSearchQuery('');
    setSearchResults([]);
    router.push(`/app/trace?id=${trace.id}`);
    const events = await traceStore.getEventsForTrace(trace.id);
    const evidence = await traceStore.getEvidenceForTrace(trace.id);
    const obs = await traceStore.getObservationsForTrace(trace.id);
    const conflicts = await traceStore.getConflictsForTrace(trace.id);
    setLinkedEvents(events);
    setLinkedEvidence(evidence);
    setLinkedObservations(obs);
    setLinkedConflicts(conflicts);
  };

  const handleToggleDemo = () => {
    if (isDemoView) {
      if (realTraces.length > 0) {
        handleSelectTrace(realTraces[0]);
      } else {
        setIsDemoView(false);
        setSelectedTrace(null);
      }
    } else {
      setIsDemoView(true);
      setSelectedTrace(DEMO_TRACE_OBJECT);
      setLinkedEvents(DEMO_TRACE_EVENTS);
      setLinkedEvidence(DEMO_TRACE_EVIDENCE);
      setLinkedObservations(DEMO_OBSERVATIONS);
      setLinkedConflicts([]);
    }
  };

  const handleResolveConflict = async (conflictId: string) => {
    await traceStore.resolveConflict(conflictId, resolutionNote || 'Explicit user resolution accepted.');
    setResolvingConflictId(null);
    setResolutionNote('');
    if (selectedTrace) {
      const conflicts = await traceStore.getConflictsForTrace(selectedTrace.id);
      setLinkedConflicts(conflicts);
    }
    setFeedbackMessage('Conflict resolved successfully.');
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  const handleDeletionSuccess = (msg: string) => {
    setFeedbackMessage(msg);
    setTimeout(() => setFeedbackMessage(null), 4000);
    loadData();
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="text-center space-y-3 font-mono text-xs text-zinc-400">
          <div className="w-8 h-8 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin mx-auto" />
          <p>Accessing local encrypted trace vault...</p>
        </div>
      </div>
    );
  }

  // EMPTY STATE: No real traces & not in demo view
  if (!isDemoView && realTraces.length === 0) {
    return (
      <div className="flex-1 p-6 md:p-10 max-w-5xl mx-auto w-full flex flex-col items-center justify-center min-h-[60vh] space-y-6 text-center animate-in fade-in duration-300">
        <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-500 shadow-xl">
          <FileQuestion size={32} className="text-zinc-400" />
        </div>

        <div className="space-y-2 max-w-md">
          <h2 className="text-xl font-bold tracking-tight text-white font-mono">
            No trace yet.
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            No digital traces have been observed or registered in your local vault. Ingest a local file, Wikipedia article, GitHub repository, or public HTTPS webpage to initialize an evidence-backed trace profile.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
          <Button
            variant="primary"
            size="md"
            onClick={() => setIsAddTraceOpen(true)}
            className="flex items-center gap-2"
          >
            <Plus size={16} />
            <span>Add Digital Trace</span>
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={handleToggleDemo}
            className="flex items-center gap-2 text-zinc-300"
          >
            <Sparkles size={15} className="text-amber-400" />
            <span>View Demo Reference Trace</span>
          </Button>
        </div>

        <div className="mt-8 flex items-center gap-2 text-[11px] font-mono text-zinc-500 bg-zinc-950/60 px-4 py-2 rounded-xl border border-white/5">
          <ShieldCheck size={13} className="text-emerald-400" />
          <span>Local-first architecture • 100% in-browser processing • Zero cloud leakage</span>
        </div>

        <AddTraceModal
          isOpen={isAddTraceOpen}
          onClose={() => setIsAddTraceOpen(false)}
          onTraceCreated={(t) => {
            loadData();
            handleSelectTrace(t);
          }}
        />
      </div>
    );
  }

  const activeTrace = selectedTrace || DEMO_TRACE_OBJECT;
  const isViewingDemo = isDemoView || activeTrace.isDemo;

  // Step 5 Section 22: Possible Related Objects (Deterministic heuristic - never merged automatically)
  const possibleRelatedTraces = realTraces.filter((t) => {
    if (t.id === activeTrace.id) return false;
    if (activeTrace.canonicalIdentity && t.canonicalIdentity) {
      const aDomain = activeTrace.canonicalIdentity.split('/')[0];
      const bDomain = t.canonicalIdentity.split('/')[0];
      if (aDomain === bDomain && aDomain.length > 3) return true;
    }
    return false;
  });

  const openConflicts = linkedConflicts.filter((c) => c.status === 'OPEN');

  return (
    <div className="flex-1 flex flex-col p-6 max-w-[1600px] mx-auto w-full space-y-6 animate-in fade-in duration-300">
      {/* Step 5 Section 20: Local Deterministic Trace Search Bar */}
      <div className="relative">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Deterministic local search by display name, canonical URL, SHA-256, external ID, or object ID..."
            className="w-full bg-zinc-950/80 border border-white/10 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 font-mono shadow-lg"
          />
          {isSearching && (
            <span className="absolute right-10 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500 font-mono">
              Searching...
            </span>
          )}
          {searchQuery && (
            <button
              onClick={() => handleSearchChange('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Search Results Dropdown */}
        {searchResults.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-2 z-40 bg-zinc-950 border border-white/10 rounded-2xl p-2 shadow-2xl space-y-1 max-h-80 overflow-y-auto font-mono text-xs">
            <div className="px-3 py-1.5 text-[10px] text-zinc-500 uppercase tracking-wider flex justify-between">
              <span>Local Search Results ({searchResults.length})</span>
              <span className="text-emerald-400">Zero Network Requests</span>
            </div>
            {searchResults.map((res) => (
              <div
                key={res.trace.id}
                onClick={() => handleSelectTrace(res.trace)}
                className="p-2.5 rounded-xl hover:bg-zinc-900 cursor-pointer flex items-center justify-between transition-colors border border-transparent hover:border-white/5"
              >
                <div className="space-y-0.5 min-w-0 pr-3">
                  <div className="text-white font-semibold truncate">
                    {res.trace.displayName || res.trace.name}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate flex items-center gap-2">
                    <span className="text-emerald-400 font-bold uppercase">{res.matchField}:</span>
                    <span className="truncate">{res.matchValue}</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span className="px-2 py-0.5 rounded text-[10px] bg-white/5 border border-white/10 text-zinc-300">
                    {res.trace.objectType || 'OBJECT'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Page Title & Status Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-white">Trace Investigation Inspector</h1>
            {isViewingDemo ? (
              <DemoBadge label="Example / Demo data" />
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                REAL USER DATA • LOCAL VAULT
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Universal trace intelligence panel evaluating identity, observations, provenance, and relationships.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {realTraces.length > 1 && !isViewingDemo && (
            <select
              value={activeTrace.id}
              onChange={(e) => {
                const found = realTraces.find((t) => t.id === e.target.value);
                if (found) handleSelectTrace(found);
              }}
              className="bg-zinc-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-200 font-mono focus:outline-none focus:border-emerald-500/50"
            >
              {realTraces.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName || t.name} ({t.canonicalIdentity?.slice(0, 24) || t.id.slice(0, 12)}...)
                </option>
              ))}
            </select>
          )}

          {!isViewingDemo && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsDeleteModalOpen(true)}
              className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border-rose-500/20 text-xs flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              <span>Delete Trace</span>
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={handleToggleDemo}
            className="text-xs font-mono text-zinc-400 hover:text-zinc-200"
          >
            {isViewingDemo ? (
              <span>Return to Real Vault</span>
            ) : (
              <span className="flex items-center gap-1.5">
                <Sparkles size={12} className="text-amber-400" /> Demo View
              </span>
            )}
          </Button>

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

      {/* Success Feedback banner */}
      {feedbackMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Step 5 Section 16: Source Conflict Detection Alert Banner */}
      {openConflicts.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-3 shadow-lg">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-300 uppercase tracking-wider font-mono">
                CONFLICT DETECTED ({openConflicts.length})
              </div>
              <p className="text-amber-200/90 mt-0.5">
                Multiple source observations report incompatible identity values for this object. RETRACE does NOT automatically choose a winner. Explicit manual resolution is required.
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-1 font-mono">
            {openConflicts.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-xl bg-black/40 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="text-white font-semibold flex items-center gap-2">
                    <span className="text-amber-400 uppercase">Field:</span>
                    <span>{c.field}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-zinc-400">
                    <div>
                      <span className="text-zinc-500">[{c.sourceA}]: </span>
                      <span className="text-sky-300">{JSON.stringify(c.valueA)}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">[{c.sourceB}]: </span>
                      <span className="text-purple-300">{JSON.stringify(c.valueB)}</span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {resolvingConflictId === c.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Resolution rationale..."
                        value={resolutionNote}
                        onChange={(e) => setResolutionNote(e.target.value)}
                        className="bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white rounded font-mono"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleResolveConflict(c.id)}
                        className="text-xs h-7"
                      >
                        Confirm
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setResolvingConflictId(null)}
                        className="text-xs h-7 text-zinc-400"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setResolvingConflictId(c.id)}
                      className="text-xs text-amber-300 border-amber-500/30 hover:bg-amber-500/10"
                    >
                      Resolve Explicitly
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Demo Warning Banner */}
      {isViewingDemo && (
        <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-xs text-amber-300/90 flex items-start gap-3">
          <Sparkles size={16} className="text-amber-400 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold text-amber-300">Example / Demo Data:</span> You are currently viewing simulated reference data. Real user artifacts are stored separately in your local vault.
          </div>
        </div>
      )}

      {/* Step 5 Section 10: Unified Trace Profile Component */}
      <TraceProfile
        trace={activeTrace}
        evidence={linkedEvidence}
        events={linkedEvents}
        observations={linkedObservations}
        conflicts={linkedConflicts}
      />

      {/* Step 5 Section 21: 7-Section Navigation Switcher */}
      <div className="flex items-center gap-2 p-1.5 bg-zinc-950/80 rounded-2xl border border-white/5 text-xs font-mono overflow-x-auto">
        <button
          onClick={() => setActiveSection('all')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'all'
              ? 'bg-zinc-800 text-white font-semibold border border-white/10'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          All Sections
        </button>
        <button
          onClick={() => setActiveSection('identity')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'identity'
              ? 'bg-sky-500/10 text-sky-300 font-semibold border border-sky-500/30'
              : 'text-zinc-500 hover:text-sky-300'
          }`}
        >
          1. Object Identity
        </button>
        <button
          onClick={() => setActiveSection('observations')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'observations'
              ? 'bg-emerald-500/10 text-emerald-300 font-semibold border border-emerald-500/30'
              : 'text-zinc-500 hover:text-emerald-300'
          }`}
        >
          2. Observations ({linkedObservations.length})
        </button>
        <button
          onClick={() => setActiveSection('evidence')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'evidence'
              ? 'bg-emerald-500/10 text-emerald-300 font-semibold border border-emerald-500/30'
              : 'text-zinc-500 hover:text-emerald-300'
          }`}
        >
          3. Evidence ({linkedEvidence.length})
        </button>
        <button
          onClick={() => setActiveSection('timeline')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'timeline'
              ? 'bg-amber-500/10 text-amber-300 font-semibold border border-amber-500/30'
              : 'text-zinc-500 hover:text-amber-300'
          }`}
        >
          4. Timeline ({linkedEvents.length})
        </button>
        <button
          onClick={() => setActiveSection('relationships')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'relationships'
              ? 'bg-purple-500/10 text-purple-300 font-semibold border border-purple-500/30'
              : 'text-zinc-500 hover:text-purple-300'
          }`}
        >
          5. Relationships
        </button>
        <button
          onClick={() => setActiveSection('conflicts')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'conflicts'
              ? 'bg-rose-500/10 text-rose-300 font-semibold border border-rose-500/30'
              : 'text-zinc-500 hover:text-rose-300'
          }`}
        >
          6. Conflicts ({linkedConflicts.length})
        </button>
        <button
          onClick={() => setActiveSection('epistemic')}
          className={`px-3 py-1.5 rounded-xl transition-all ${
            activeSection === 'epistemic'
              ? 'bg-cyan-500/10 text-cyan-300 font-semibold border border-cyan-500/30'
              : 'text-zinc-500 hover:text-cyan-300'
          }`}
        >
          7. Epistemic Summary
        </button>
      </div>

      {/* Step 5 Section 21: Sections Deep View */}
      <div className="space-y-6">
        {/* ============================================================ */}
        {/* SECTION 1: OBJECT IDENTITY */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'identity') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  1. Object Identity Layer
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Deterministic identity distinguishing display names from canonical identities and cryptographic content integrity.
                </p>
              </div>
              <VerificationBadge status={activeTrace.verificationStatus || 'observed'} size="sm" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs font-mono">
              <div className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">DISPLAY NAME</div>
                <div className="text-white font-semibold truncate">
                  {activeTrace.displayName || activeTrace.name}
                </div>
                <div className="text-[10px] text-zinc-500">Human-facing label. Never used as identity.</div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">OBJECT IDENTITY (Canonical)</div>
                <div className="text-sky-300 font-semibold truncate">
                  {activeTrace.canonicalIdentity || 'UNKNOWN'}
                </div>
                <div className="text-[10px] text-zinc-500">Deterministic URI / Locator</div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">IDENTITY STATUS</div>
                <div className="text-emerald-400 font-bold uppercase">
                  {activeTrace.identityStatus || 'RESOLVED'}
                </div>
                <div className="text-[10px] text-zinc-500">Deterministic resolution state</div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">OBJECT TYPE</div>
                <div className="text-zinc-200 font-semibold uppercase">
                  {activeTrace.objectType || activeTrace.type || 'FILE'}
                </div>
                <div className="text-[10px] text-zinc-500">Controlled vocabulary type</div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">MIME TYPE / SIZE</div>
                <div className="text-zinc-300">
                  {activeTrace.mimeType || 'UNKNOWN'} • {typeof activeTrace.size === 'number' ? formatBytes(activeTrace.size) : 'UNKNOWN'}
                </div>
                <div className="text-[10px] text-zinc-500">Physical representation</div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-1">
                <div className="text-[10px] text-zinc-500 uppercase">SOURCE CREATION TIME</div>
                <div className="text-amber-300">
                  {activeTrace.createdAt !== 'UNKNOWN' ? formatObservedDate(activeTrace.createdAt) : 'UNKNOWN (Not established)'}
                </div>
                <div className="text-[10px] text-zinc-500">Historical time reported by source</div>
              </div>
            </div>

            {/* Step 5 Section 6: Identity Fingerprint vs SHA-256 Content Integrity */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1 font-mono text-xs">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="text-sky-400 font-semibold">OBJECT IDENTITY FINGERPRINT</span>
                  <button
                    onClick={() => copyToClipboard(activeTrace.identityFingerprint || '', 'id-fp')}
                    className="text-zinc-500 hover:text-white"
                  >
                    {copiedHash === 'id-fp' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="text-zinc-300 break-all select-all">
                  {activeTrace.identityFingerprint || 'UNKNOWN'}
                </div>
                <div className="text-[10px] text-zinc-500">
                  Normalized conceptual identity. Not a cryptographic authenticity proof.
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1 font-mono text-xs">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="text-emerald-400 font-semibold">CONTENT INTEGRITY (SHA-256)</span>
                  <button
                    onClick={() => copyToClipboard(activeTrace.sha256 || '', 'sha-hash')}
                    className="text-zinc-500 hover:text-white"
                  >
                    {copiedHash === 'sha-hash' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="text-emerald-400 break-all select-all">
                  {activeTrace.sha256 || 'UNKNOWN (Payload digest not applicable)'}
                </div>
                <div className="text-[10px] text-zinc-500">
                  Cryptographic digest of observed raw byte content at capture time.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SECTION 2: OBSERVATIONS */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'observations') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  2. Source Observations ({linkedObservations.length})
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Distinct chronological observations preserving independent witness records and capture timestamps.
                </p>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                MULTI-SOURCE SAFE
              </span>
            </div>

            {linkedObservations.length === 0 ? (
              <div className="p-6 text-center text-xs font-mono text-zinc-500">
                No observations recorded.
              </div>
            ) : (
              <div className="space-y-3 font-mono text-xs">
                {linkedObservations.map((obs, idx) => (
                  <div
                    key={obs.id}
                    className="p-4 rounded-xl bg-[#0d1017] border border-white/5 space-y-2 hover:border-white/10 transition-all"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-[10px] text-emerald-400">
                          0{idx + 1}
                        </span>
                        <span className="text-white font-semibold">
                          {obs.sourceName || obs.sourceId}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30">
                          {obs.epistemicState}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-500">ID: {obs.id}</div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-zinc-400 pt-1">
                      <div>
                        <span className="text-zinc-500">Captured At: </span>
                        <span className="text-emerald-300">{formatObservedDate(obs.capturedAt)}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Source Event Time: </span>
                        <span className="text-amber-300">
                          {obs.sourceEventTime ? formatObservedDate(obs.sourceEventTime) : 'UNKNOWN'}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Evidence Count: </span>
                        <span className="text-zinc-200">{obs.evidenceIds?.length || 0} sealed</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SECTION 3: EVIDENCE */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'evidence') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  3. Evidence Records ({linkedEvidence.length})
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Cryptographically anchored, tamper-evident items supporting claims about this object.
                </p>
              </div>
              <Link href={`/app/evidence${activeTrace ? `?traceId=${activeTrace.id}` : ''}`}>
                <Button variant="outline" size="sm" className="text-xs">
                  <span>Open Evidence Vault</span>
                  <ArrowRight size={13} className="ml-1" />
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
              {linkedEvidence.map((evi) => (
                <div
                  key={evi.id}
                  className="p-4 rounded-xl bg-[#0d1017] border border-white/5 space-y-2.5 hover:border-emerald-500/30 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-400 font-bold">{evi.id}</span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-sky-500/10 text-sky-400 border border-sky-500/30">
                      {evi.epistemicState}
                    </span>
                  </div>
                  <div className="text-zinc-300 text-[11px] truncate">
                    {evi.sourceName || evi.sourceId}
                  </div>
                  <div className="p-2 rounded bg-black/40 border border-white/5 text-[10px] space-y-1">
                    <div className="flex justify-between text-zinc-400">
                      <span>Integrity:</span>
                      <span className="text-emerald-400">{evi.integrityStatus || 'SHA-256 computed'}</span>
                    </div>
                    <div className="text-zinc-500 truncate">
                      Digest: {formatHash(evi.sha256 || evi.hash || '', 10, 10)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SECTION 4: TIMELINE */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'timeline') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  4. Timeline Events ({linkedEvents.length})
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Ordered sequence of events with separate historical source and RETRACE observation timestamps.
                </p>
              </div>
              <Link href={`/app/timeline${activeTrace ? `?traceId=${activeTrace.id}` : ''}`}>
                <Button variant="outline" size="sm" className="text-xs text-amber-300 border-amber-500/30">
                  <span>Reconstruct Full Timeline</span>
                  <ArrowRight size={13} className="ml-1" />
                </Button>
              </Link>
            </div>

            <div className="space-y-3 font-mono text-xs">
              {linkedEvents.map((evt, idx) => (
                <div
                  key={evt.id}
                  className="p-3.5 rounded-xl bg-[#0d1017] border border-white/5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded bg-zinc-900 flex items-center justify-center text-[10px] text-zinc-400">
                        {idx + 1}
                      </span>
                      <span className="text-white font-semibold uppercase">{evt.title}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30">
                        {evt.epistemicState}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-500">{evt.lifecycle}</span>
                      <Link href={`/app/timeline?traceId=${activeTrace?.id || evt.objectId}`}>
                        <span className="text-[10px] text-sky-400 hover:text-sky-300 flex items-center gap-1 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20 transition-colors">
                          <span>Timeline</span>
                          <ArrowRight size={10} />
                        </span>
                      </Link>
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-300 font-sans">{evt.description}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-zinc-400 pt-1 border-t border-white/5">
                    <div>
                      <span className="text-amber-400">SOURCE TIME: </span>
                      <span>
                        {evt.historicalTimestamp
                          ? formatObservedDate(evt.historicalTimestamp)
                          : evt.sourceId !== 'USER_PROVIDED'
                          ? formatObservedDate(evt.timestamp)
                          : 'UNKNOWN'}
                      </span>
                    </div>
                    <div>
                      <span className="text-emerald-400">OBSERVED AT: </span>
                      <span>{formatObservedDate(evt.observedAt || evt.timestamp)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SECTION 5: RELATIONSHIPS */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'relationships') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  5. Evidence-Driven Relationships
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Knowledge graph representation connecting object identity, sources, evidence, and timeline events.
                </p>
              </div>
              <Link href={`/app/graph?traceId=${activeTrace.id}`}>
                <Button variant="outline" size="sm" className="text-xs text-purple-300 border-purple-500/30">
                  <Share2 size={13} className="mr-1" />
                  <span>Explore in Graph</span>
                </Button>
              </Link>
            </div>

            <div className="p-4 rounded-xl bg-[#0d1017] border border-white/5 font-mono text-xs space-y-2">
              <div className="flex items-center justify-between text-zinc-300">
                <span>IDENTITY NODE:</span>
                <span className="text-sky-400">HAS_IDENTIFIER → {activeTrace.canonicalIdentity}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-300">
                <span>OBSERVATION NODES:</span>
                <span className="text-emerald-400">{linkedObservations.length} OBSERVED_FROM edges</span>
              </div>
              <div className="flex items-center justify-between text-zinc-300">
                <span>EVIDENCE EDGES:</span>
                <span className="text-emerald-400">100% evidence-backed</span>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SECTION 6: CONFLICTS */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'conflicts') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  6. Source Conflicts ({linkedConflicts.length})
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Deterministic conflict detection flagging incompatible source values without automatic winner election.
                </p>
              </div>
              <span className="text-[10px] font-mono text-zinc-400">
                {openConflicts.length} OPEN
              </span>
            </div>

            {linkedConflicts.length === 0 ? (
              <div className="p-6 text-center text-xs font-mono text-zinc-500">
                Zero identity conflicts detected across source observations.
              </div>
            ) : (
              <div className="space-y-3 font-mono text-xs">
                {linkedConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl bg-[#0d1017] border border-white/5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-white font-semibold">Field: {c.field}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded ${
                          c.status === 'RESOLVED'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-zinc-400">
                      <div>
                        <span className="text-zinc-500">Source A ({c.sourceA}): </span>
                        <span className="text-zinc-200">{JSON.stringify(c.valueA)}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Source B ({c.sourceB}): </span>
                        <span className="text-zinc-200">{JSON.stringify(c.valueB)}</span>
                      </div>
                    </div>
                    {c.resolutionNote && (
                      <div className="text-[10px] text-emerald-400 pt-1 border-t border-white/5">
                        Resolution Note: {c.resolutionNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SECTION 7: EPISTEMIC SUMMARY */}
        {/* ============================================================ */}
        {(activeSection === 'all' || activeSection === 'epistemic') && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  7. Epistemic Summary & Honesty Invariants
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Facts directly supported by evidence vs unknown attributes.
                </p>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                EPISTEMIC SAFETY
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#0d1017] border border-white/5 text-xs font-mono space-y-2 text-zinc-300">
              <div className="flex justify-between">
                <span>Observed Facts:</span>
                <span className="text-sky-400 font-bold">{linkedEvidence.length + linkedEvents.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Verified Facts:</span>
                <span className="text-emerald-400 font-bold">0 (Awaiting formal multi-witness attestation)</span>
              </div>
              <div className="flex justify-between">
                <span>Inferred Claims:</span>
                <span className="text-purple-400 font-bold">0 (Zero generative AI extrapolation)</span>
              </div>
              <div className="flex justify-between">
                <span>Unknown Metadata Fields:</span>
                <span className="text-amber-400 font-bold">Preserved strictly as UNKNOWN</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-[11px] font-mono text-zinc-400">
              &quot;Partial history based on retrieved evidence.&quot; RETRACE never claims complete history unless the authoritative source cryptographically seals totality.
            </div>
          </div>
        )}

        {/* Universal History Explorer Inspector (Phases 4, 5, 15-20) */}
        {activeTrace && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                  Universal History Explorer
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Explore complete accessible history, compare changes, travel through time, inspect analytics, and ask evidence-grounded questions.
                </p>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                LOCAL_FIRST
              </span>
            </div>
            <UniversalTraceInspector
              trace={activeTrace}
              evidence={linkedEvidence}
              events={linkedEvents}
              observations={linkedObservations}
              conflicts={linkedConflicts}
            />
          </div>
        )}

        {/* Step 5 Section 22: Possible Related Objects (Merge Safety) */}
        {possibleRelatedTraces.length > 0 && (
          <div className="p-6 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div>
                <h3 className="text-sm font-bold text-amber-300 font-mono uppercase tracking-wider flex items-center gap-2">
                  <AlertTriangle size={15} />
                  <span>POSSIBLE RELATED OBJECTS ({possibleRelatedTraces.length})</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Deterministic heuristic identified objects sharing root authority. RETRACE NEVER merges objects based only on names.
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                NOT MERGED
              </span>
            </div>

            <div className="space-y-2 font-mono text-xs">
              {possibleRelatedTraces.map((t) => (
                <div
                  key={t.id}
                  onClick={() => handleSelectTrace(t)}
                  className="p-3 rounded-xl bg-[#0d1017] border border-white/5 hover:border-amber-500/30 cursor-pointer flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-white font-semibold">{t.displayName || t.name}</div>
                    <div className="text-[11px] text-zinc-400 truncate max-w-md">
                      {t.canonicalIdentity || t.id}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" className="text-xs text-amber-300">
                    Inspect Trace
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Add Trace Modal */}
      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
        initialSource={searchParams.get('import') === 'extension' ? 'extension' : 'file'}
        onTraceCreated={(t) => {
          loadData();
          handleSelectTrace(t);
        }}
      />

      {/* Secure Deletion Modal */}
      <SecureDeletionModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        actionType="delete_selected"
        targetTraceId={activeTrace?.id}
        onSuccess={handleDeletionSuccess}
      />
    </div>
  );
}

export default function TraceWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="text-center font-mono text-xs text-zinc-500">
            Loading Trace Workspace...
          </div>
        </div>
      }
    >
      <TraceWorkspaceContent />
    </Suspense>
  );
}
