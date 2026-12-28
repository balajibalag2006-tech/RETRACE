'use client';

import React, { useState, useEffect, Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Shield,
  Search,
  Copy,
  Check,
  Sparkles,
  Plus,
  ShieldCheck,
  Briefcase,
  Info,
  Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DemoBadge } from '@/components/ui/DemoBadge';
import { Modal } from '@/components/ui/Modal';
import { DEMO_EVIDENCE_ITEMS } from '@/lib/constants';
import { formatHash, formatObservedDate } from '@/lib/utils';
import { EvidenceItem, TraceObject } from '@/types';
import { traceStore } from '@/lib/storage/traceStore';
import { AddTraceModal } from '@/components/modals/AddTraceModal';
import {
  EvidenceClassification,
  ContentStorageState,
  InvestigationCase,
  classifyEvidenceRecord,
  determineContentStorageState,
  filterAndSortEvidence,
  addEvidenceToCase,
  SHA256_INTEGRITY_DISCLAIMER,
} from '@/lib/investigation';

function EvidenceVaultContent() {
  const searchParams = useSearchParams();
  const filterTraceId = searchParams.get('traceId');

  const [realEvidence, setRealEvidence] = useState<EvidenceItem[]>([]);
  const [realTraces, setRealTraces] = useState<Map<string, TraceObject>>(new Map());
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [dataMode, setDataMode] = useState<'real' | 'demo'>('real');

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClassification, setSelectedClassification] = useState<EvidenceClassification | 'ALL'>('ALL');
  const [selectedStorageState, setSelectedStorageState] = useState<ContentStorageState | 'ALL'>('ALL');
  const [selectedEpistemic, setSelectedEpistemic] = useState<string>('all');
  const [selectedSortBy, setSelectedSortBy] = useState<'capturedAt' | 'eventTime' | 'evidenceType' | 'id'>('capturedAt');
  const [selectedSortDir, setSelectedSortDir] = useState<'desc' | 'asc'>('desc');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inspectItem, setInspectItem] = useState<EvidenceItem | null>(null);
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);

  // Add to Investigation Case modal
  const [caseSelectEvidence, setCaseSelectEvidence] = useState<EvidenceItem | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [caseAddSuccess, setCaseAddSuccess] = useState<string | null>(null);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  useEffect(() => {
    let isMounted = true;
    const fetchFreshData = async () => {
      try {
        const [evidence, traces, caseList] = await Promise.all([
          traceStore.getAllEvidence(),
          traceStore.getAllTraces(),
          traceStore.getAllCases(),
        ]);
        if (!isMounted) return;

        const traceMap = new Map<string, TraceObject>();
        traces.forEach((t) => traceMap.set(t.id, t));

        setRealEvidence(evidence);
        setRealTraces(traceMap);
        setCases(caseList);

        if (evidence.length === 0) {
          setDataMode('demo');
        } else {
          setDataMode('real');
        }
      } catch {
        if (isMounted) setDataMode('demo');
      } finally {
        if (isMounted) setHasLoaded(true);
      }
    };

    void fetchFreshData();
    const unsubscribe = traceStore.subscribe(() => {
      void fetchFreshData();
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const isRealMode = dataMode === 'real';

  // Active pool filtered & sorted
  const displayedItems = useMemo(() => {
    const rawItems = isRealMode
      ? realEvidence.filter((item) => (filterTraceId ? item.traceObjectId === filterTraceId : true))
      : DEMO_EVIDENCE_ITEMS;

    return filterAndSortEvidence(rawItems, {
      searchQuery,
      classification: selectedClassification,
      storageState: selectedStorageState,
      epistemicState: selectedEpistemic,
      sortBy: selectedSortBy,
      sortDirection: selectedSortDir,
    });
  }, [
    isRealMode,
    realEvidence,
    filterTraceId,
    searchQuery,
    selectedClassification,
    selectedStorageState,
    selectedEpistemic,
    selectedSortBy,
    selectedSortDir,
  ]);

  // Handler: Add to Case
  const handleAddToCase = async () => {
    if (!caseSelectEvidence || !selectedCaseId) return;
    const targetCase = cases.find((c) => c.id === selectedCaseId);
    if (!targetCase) return;

    const updated = addEvidenceToCase(targetCase, caseSelectEvidence.id);
    await traceStore.saveCase(updated);
    setCaseAddSuccess(`Evidence ${caseSelectEvidence.id} attached to case "${targetCase.title}".`);
    setTimeout(() => {
      setCaseAddSuccess(null);
      setCaseSelectEvidence(null);
    }, 1500);
  };

  if (!hasLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="text-center font-mono text-xs text-zinc-500">
          Decrypting local evidence vault records...
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <Shield className="text-emerald-400" size={24} />
              <span>Evidence Vault</span>
            </h1>
            {isRealMode ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                REAL USER EVIDENCE • LOCAL VAULT
              </span>
            ) : (
              <DemoBadge label="Demo Evidence Catalog" />
            )}
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Tamper-evident repository storing cryptographic integrity digests, local file observations, and provenance proofs.
          </p>
        </div>

        {/* Partition Switcher & Add Button */}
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
              Real Vault ({realEvidence.length})
            </button>
            <button
              onClick={() => setDataMode('demo')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                !isRealMode
                  ? 'bg-amber-500/10 text-amber-300 font-semibold border border-amber-500/30'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Demo Catalog ({DEMO_EVIDENCE_ITEMS.length})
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

      {/* Prominent Demo / Real Notice */}
      {!isRealMode ? (
        <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-xs text-amber-300/90 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Sparkles size={16} className="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold text-amber-300">Demo Reference Records:</span> Synthetic cryptographic records and payload summaries for evaluation.
            </div>
          </div>
          {realEvidence.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDataMode('real')}
              className="text-xs shrink-0 text-amber-300 border-amber-500/30"
            >
              View Real Evidence
            </Button>
          )}
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-300/90 flex items-start gap-3">
          <ShieldCheck size={16} className="text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold text-emerald-300">Evidence Integrity:</span> Every record is stored locally in client-side IndexedDB. Cryptographic SHA-256 digests provide byte-level tamper evidence without claiming external authenticity.
          </div>
        </div>
      )}

      {/* Search & Granular Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3 font-mono text-xs">
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder="Search by Evidence ID, SHA-256 fingerprint, source, or payload summary..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 font-mono"
          />
        </div>

        {/* Filter Controls Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
          {/* Classification */}
          <div>
            <label className="text-[10px] text-zinc-500 block mb-1">Classification</label>
            <select
              value={selectedClassification}
              onChange={(e) => setSelectedClassification(e.target.value as EvidenceClassification | 'ALL')}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1.5 text-zinc-200 text-xs"
            >
              <option value="ALL">All Classifications</option>
              <option value="ORIGINAL_RECORD">Original Record</option>
              <option value="DERIVED_SUMMARY">Derived Summary</option>
              <option value="USER_ANNOTATION">User Annotation</option>
            </select>
          </div>

          {/* Content Storage State */}
          <div>
            <label className="text-[10px] text-zinc-500 block mb-1">Content Storage</label>
            <select
              value={selectedStorageState}
              onChange={(e) => setSelectedStorageState(e.target.value as ContentStorageState | 'ALL')}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1.5 text-zinc-200 text-xs"
            >
              <option value="ALL">All Storage States</option>
              <option value="LOCALLY_STORED">Locally Stored</option>
              <option value="METADATA_ONLY">Metadata Only</option>
              <option value="UNAVAILABLE">Unavailable</option>
            </select>
          </div>

          {/* Epistemic State */}
          <div>
            <label className="text-[10px] text-zinc-500 block mb-1">Epistemic State</label>
            <select
              value={selectedEpistemic}
              onChange={(e) => setSelectedEpistemic(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1.5 text-zinc-200 text-xs"
            >
              <option value="all">All States</option>
              <option value="OBSERVED">OBSERVED</option>
              <option value="VERIFIED">VERIFIED</option>
              <option value="INFERRED">INFERRED</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
          </div>

          {/* Sort Field */}
          <div>
            <label className="text-[10px] text-zinc-500 block mb-1">Sort By</label>
            <select
              value={selectedSortBy}
              onChange={(e) => setSelectedSortBy(e.target.value as 'capturedAt' | 'eventTime' | 'evidenceType' | 'id')}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1.5 text-zinc-200 text-xs"
            >
              <option value="capturedAt">Observed Time</option>
              <option value="eventTime">Source Time</option>
              <option value="evidenceType">Evidence Type</option>
              <option value="id">Evidence ID</option>
            </select>
          </div>

          {/* Sort Direction */}
          <div>
            <label className="text-[10px] text-zinc-500 block mb-1">Direction</label>
            <select
              value={selectedSortDir}
              onChange={(e) => setSelectedSortDir(e.target.value as 'asc' | 'desc')}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1.5 text-zinc-200 text-xs"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Evidence Grid */}
      <div className="space-y-4">
        {displayedItems.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-zinc-950/40 border border-white/5 space-y-3 font-mono">
            <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center mx-auto text-zinc-500">
              <Shield size={22} className="text-zinc-400" />
            </div>
            <h3 className="text-sm font-semibold text-white">No evidence captured.</h3>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto">
              No evidence records matching the active filter criteria were found in your local vault.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedItems.map((item) => {
              const linkedTrace = realTraces.get(item.traceObjectId || '');
              const objectName = linkedTrace ? linkedTrace.displayName || linkedTrace.name : 'Digital Artifact';
              const digest = item.sha256 || item.hash || '';
              const classification = classifyEvidenceRecord(item);
              const storageState = determineContentStorageState(item);

              return (
                <div
                  key={item.id}
                  className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 hover:border-emerald-500/30 transition-all flex flex-col justify-between space-y-4 group"
                >
                  {/* Top Bar: ID + Badges */}
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <span className="font-mono text-xs text-emerald-400 font-bold">{item.id}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {classification}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                        {item.epistemicState || 'OBSERVED'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-white font-mono truncate" title={objectName}>
                      {objectName}
                    </div>

                    <div className="text-xs font-mono text-zinc-300 line-clamp-2">
                      {item.rawPayloadSummary}
                    </div>

                    {/* SHA-256 Integrity Fingerprint */}
                    <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
                        <span>SHA-256 INTEGRITY FINGERPRINT</span>
                        <button
                          onClick={() => copyToClipboard(digest, item.id)}
                          className="text-zinc-400 hover:text-white transition-colors"
                          title="Copy fingerprint"
                        >
                          {copiedId === item.id ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        </button>
                      </div>
                      <div className="font-mono text-[11px] text-emerald-400 truncate select-all">
                        {formatHash(digest, 8, 8)}
                      </div>
                    </div>

                    {/* Timestamps & Storage */}
                    <div className="space-y-1 text-[11px] font-mono text-zinc-400 pt-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Source:</span>
                        <span className="text-zinc-300">{item.sourceName || item.sourceId}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Content Storage:</span>
                        <span className="text-sky-300">{storageState}</span>
                      </div>
                      {item.eventTime && (
                        <div className="flex justify-between">
                          <span className="text-zinc-500">Source Time:</span>
                          <span className="text-amber-300">{formatObservedDate(item.eventTime)}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Observed By RETRACE:</span>
                        <span className="text-zinc-300">{formatObservedDate(item.capturedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="pt-3 border-t border-white/5 flex items-center justify-between flex-wrap gap-2 text-xs font-mono">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setInspectItem(item)}
                        className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                      >
                        <Info size={12} />
                        <span>Provenance</span>
                      </button>

                      <button
                        onClick={() => setCaseSelectEvidence(item)}
                        className="text-purple-400 hover:text-purple-300 flex items-center gap-1"
                      >
                        <Briefcase size={12} />
                        <span>Add to Case</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {item.traceObjectId && (
                        <Link href={`/app/trace?id=${item.traceObjectId}`}>
                          <span className="text-[10px] text-zinc-400 hover:text-white">Trace</span>
                        </Link>
                      )}
                      {item.traceObjectId && (
                        <Link href={`/app/timeline?traceId=${item.traceObjectId}`}>
                          <span className="text-[10px] text-zinc-400 hover:text-white">Timeline</span>
                        </Link>
                      )}
                      <Link href={`/app/graph?nodeId=node-evidence-${item.id}`}>
                        <span className="text-[10px] text-zinc-400 hover:text-white">Graph</span>
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =========================================================================
         MODALS
         ========================================================================= */}

      {/* Modal: Full Provenance Details */}
      <Modal
        isOpen={Boolean(inspectItem)}
        onClose={() => setInspectItem(null)}
        title="Evidence Provenance Dossier"
      >
        {inspectItem && (
          <div className="space-y-4 font-mono text-xs">
            {/* Epistemic Axiom Alert */}
            <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-[11px] text-amber-300 flex items-start gap-2.5">
              <Lock size={14} className="text-amber-400 mt-0.5 shrink-0" />
              <div>
                <span className="font-bold">Axiom:</span> {SHA256_INTEGRITY_DISCLAIMER}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-zinc-300">
              <div><span className="text-zinc-500">Evidence ID:</span> {inspectItem.id}</div>
              <div><span className="text-zinc-500">Source:</span> {inspectItem.sourceName || inspectItem.sourceId}</div>
              <div><span className="text-zinc-500">Type:</span> {inspectItem.evidenceType}</div>
              <div><span className="text-zinc-500">Classification:</span> {classifyEvidenceRecord(inspectItem)}</div>
              <div><span className="text-zinc-500">Storage State:</span> {determineContentStorageState(inspectItem)}</div>
              <div><span className="text-zinc-500">Observed At:</span> {formatObservedDate(inspectItem.capturedAt)}</div>
              <div><span className="text-zinc-500">Historical Time:</span> {inspectItem.eventTime ? formatObservedDate(inspectItem.eventTime) : 'Unavailable'}</div>
              <div><span className="text-zinc-500">Epistemic State:</span> {inspectItem.epistemicState || 'OBSERVED'}</div>
            </div>

            {inspectItem.sha256 && (
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500">SHA-256 DIGEST:</span>
                <div className="text-emerald-400 text-[11px] truncate select-all">{inspectItem.sha256}</div>
              </div>
            )}

            {inspectItem.provenanceChain && inspectItem.provenanceChain.length > 0 && (
              <div className="space-y-1">
                <span className="text-[10px] text-zinc-500">PROVENANCE WITNESS CHAIN:</span>
                <ul className="list-disc list-inside space-y-0.5 text-zinc-300 text-[11px]">
                  {inspectItem.provenanceChain.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setInspectItem(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Add to Case */}
      <Modal
        isOpen={Boolean(caseSelectEvidence)}
        onClose={() => {
          setCaseSelectEvidence(null);
          setCaseAddSuccess(null);
        }}
        title="Attach Evidence to Case"
      >
        {caseSelectEvidence && (
          <div className="space-y-4 font-mono text-xs">
            <p className="text-zinc-400">
              Attach evidence record <code className="text-emerald-400">{caseSelectEvidence.id}</code> to an existing investigation case:
            </p>

            {cases.length === 0 ? (
              <div className="p-3 rounded-xl bg-zinc-900 border border-white/5 text-center text-zinc-400">
                No active investigation cases found.{' '}
                <Link href="/app/investigations" className="text-purple-400 hover:underline">
                  Create a case first.
                </Link>
              </div>
            ) : (
              <select
                value={selectedCaseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
              >
                <option value="">Select an investigation case...</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.status})
                  </option>
                ))}
              </select>
            )}

            {caseAddSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                {caseAddSuccess}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCaseSelectEvidence(null);
                  setCaseAddSuccess(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleAddToCase}
                disabled={!selectedCaseId || cases.length === 0}
              >
                Attach Evidence
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Trace Modal */}
      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
      />
    </div>
  );
}

export default function EvidencePage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="text-center font-mono text-xs text-zinc-500">
            Loading evidence vault...
          </div>
        </div>
      }
    >
      <EvidenceVaultContent />
    </Suspense>
  );
}
