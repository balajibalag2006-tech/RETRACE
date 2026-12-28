'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Brain,
  Shield,
  Layers,
  Share2,
  AlertTriangle,
  Compass,
  CheckCircle2,
  Clock,
  Sparkles,
  Info,
  Server,
  Lock,
  RotateCcw,
  Play,
  XCircle,
  BookmarkPlus,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Filter,
  CheckSquare,
  Square,
  FileText,
  AlertCircle,
  HelpCircle,
  Radio,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DemoBadge } from '@/components/ui/DemoBadge';
import { traceStore } from '@/lib/storage/traceStore';
import {
  TraceObject,
  EvidenceItem,
  TraceEvent,
  Observation,
  ConflictRecord,
  InvestigationClaim,
  InvestigationCase,
  Relationship,
} from '@/types';
import {
  InvestigationMode,
  ProviderMode,
  InvestigatorResultSchema,
  SavedInvestigationResult,
  InvestigatorContextItem,
  RemoteAiConsentPayload,
  InvestigatorFinding,
} from '@/lib/investigator/investigatorTypes';
import { assembleInvestigationContext } from '@/lib/investigator/contextAssembler';
import { providerRegistry } from '@/lib/investigator/providerRegistry';
import { RemoteConsentModal } from '@/components/investigator/RemoteConsentModal';
import { ProposeClaimModal } from '@/components/investigator/ProposeClaimModal';
import { CitationDetailModal } from '@/components/investigator/CitationDetailModal';

const MODE_DEFINITIONS: Record<
  InvestigationMode,
  {
    id: InvestigationMode;
    label: string;
    icon: any;
    description: string;
    defaultPrompt: string;
  }
> = {
  EXPLAIN: {
    id: 'EXPLAIN',
    label: 'Explain',
    icon: Info,
    description: 'Explain a trace object or event using selected evidence.',
    defaultPrompt: 'Explain what the available evidence establishes about this artifact.',
  },
  RECONSTRUCT: {
    id: 'RECONSTRUCT',
    label: 'Reconstruct',
    icon: Clock,
    description: 'Produce an evidence-backed chronological narrative from actual timeline events.',
    defaultPrompt: 'Reconstruct the chronological timeline of events and identify unobserved intervals.',
  },
  COMPARE: {
    id: 'COMPARE',
    label: 'Compare',
    icon: Layers,
    description: 'Compare two selected observations, revisions or metadata states.',
    defaultPrompt: 'Compare the selected records, highlighting content diffs and timestamp divergence.',
  },
  CONNECTIONS: {
    id: 'CONNECTIONS',
    label: 'Connections',
    icon: Share2,
    description: 'Explain existing graph relationships and their supporting records.',
    defaultPrompt: 'Analyze existing relationship edges and identify which assertions lack direct evidence.',
  },
  CONTRADICTIONS: {
    id: 'CONTRADICTIONS',
    label: 'Contradictions',
    icon: AlertTriangle,
    description: 'Explain conflicting records, differences in timestamps or scope, and unresolved disputes.',
    defaultPrompt: 'Identify and explain active factual contradictions between overlapping sources.',
  },
  EVIDENCE_GAPS: {
    id: 'EVIDENCE_GAPS',
    label: 'Evidence Gaps',
    icon: Compass,
    description: 'Identify unanswered questions and missing records that limit the investigation.',
    defaultPrompt: 'Identify missing evidence records, single-source dependencies, and unobserved intervals.',
  },
  CLAIM_REVIEW: {
    id: 'CLAIM_REVIEW',
    label: 'Claim Review',
    icon: CheckCircle2,
    description: 'Evaluate a user-selected claim against its linked supporting and contradicting evidence.',
    defaultPrompt: 'Evaluate the veracity of this claim based solely on attached supporting evidence.',
  },
};

export default function InvestigatorPage() {
  // Navigation / Filter State
  const [activeTab, setActiveTab] = useState<'workspace' | 'saved_results'>('workspace');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [selectedTraceId, setSelectedTraceId] = useState<string>('');
  const [mode, setMode] = useState<InvestigationMode>('EXPLAIN');
  const [userPrompt, setUserPrompt] = useState<string>(MODE_DEFINITIONS.EXPLAIN.defaultPrompt);

  // Raw Store Data
  const [traces, setTraces] = useState<TraceObject[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [conflicts, setConflicts] = useState<ConflictRecord[]>([]);
  const [claims, setClaims] = useState<InvestigationClaim[]>([]);
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [savedResults, setSavedResults] = useState<SavedInvestigationResult[]>([]);

  // Selection Set for Context Assembler
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(new Set());

  // Provider State
  const [providerMode, setProviderMode] = useState<ProviderMode>('DETERMINISTIC');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active Result State
  const [currentResult, setCurrentResult] = useState<InvestigatorResultSchema | null>(null);
  const [lastExecutionDuration, setLastExecutionDuration] = useState<number | null>(null);
  const [lastProviderUsed, setLastProviderUsed] = useState<string | null>(null);

  // Modals State
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [pendingConsentPayload, setPendingConsentPayload] = useState<RemoteAiConsentPayload | null>(null);
  const [proposeClaimFinding, setProposeClaimFinding] = useState<InvestigatorFinding | null>(null);
  const [selectedCitationItem, setSelectedCitationItem] = useState<InvestigatorContextItem | null>(null);

  // Load store data on mount
  const refreshStoreData = async () => {
    await traceStore.initDb();
    const [t, ev, evts, obs, confs, cls, cs, saved] = await Promise.all([
      traceStore.getAllTraces(),
      traceStore.getAllEvidence(),
      traceStore.getAllEvents(),
      traceStore.getAllObservations(),
      traceStore.getAllConflicts(),
      traceStore.getAllClaims(),
      traceStore.getAllCases(),
      traceStore.getAllAiInvestigationResults(),
    ]);

    setTraces(t);
    setEvidence(ev);
    setEvents(evts);
    setObservations(obs);
    setConflicts(confs);
    setClaims(cls);
    setCases(cs);
    setSavedResults(saved);

    // Default select first trace if available and none selected
    if (!selectedTraceId && t.length > 0) {
      setSelectedTraceId(t[0].id);
      // Auto select records for this trace
      const initialIds = new Set<string>();
      initialIds.add(t[0].id);
      ev.filter((e) => e.traceObjectId === t[0].id).forEach((e) => initialIds.add(e.id));
      evts.filter((e) => e.objectId === t[0].id).slice(0, 10).forEach((e) => initialIds.add(e.id));
      setSelectedRecordIds(initialIds);
    }
  };

  useEffect(() => {
    refreshStoreData();
    const unsubscribe = traceStore.subscribe(refreshStoreData);
    return () => unsubscribe();
  }, []);

  // Update prompt when mode changes
  const handleModeChange = (newMode: InvestigationMode) => {
    setMode(newMode);
    setUserPrompt(MODE_DEFINITIONS[newMode].defaultPrompt);
  };

  // Change trace selection
  const handleTraceChange = (traceId: string) => {
    setSelectedTraceId(traceId);
    if (!traceId) return;

    const newSelection = new Set<string>();
    newSelection.add(traceId);
    evidence.filter((e) => e.traceObjectId === traceId).forEach((e) => newSelection.add(e.id));
    events.filter((e) => e.objectId === traceId).slice(0, 15).forEach((e) => newSelection.add(e.id));
    observations.filter((o) => o.traceObjectId === traceId).forEach((o) => newSelection.add(o.id));
    conflicts.filter((c) => c.traceObjectId === traceId).forEach((c) => newSelection.add(c.id));
    setSelectedRecordIds(newSelection);
  };

  // Toggle individual record
  const toggleRecord = (id: string) => {
    const next = new Set(selectedRecordIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedRecordIds(next);
  };

  const selectAllTraceRecords = () => {
    if (!selectedTraceId) return;
    const next = new Set(selectedRecordIds);
    next.add(selectedTraceId);
    evidence.filter((e) => e.traceObjectId === selectedTraceId).forEach((e) => next.add(e.id));
    events.filter((e) => e.objectId === selectedTraceId).forEach((e) => next.add(e.id));
    observations.filter((o) => o.traceObjectId === selectedTraceId).forEach((o) => next.add(o.id));
    conflicts.filter((c) => c.traceObjectId === selectedTraceId).forEach((c) => next.add(c.id));
    setSelectedRecordIds(next);
  };

  const clearRecordSelection = () => {
    setSelectedRecordIds(new Set());
  };

  // Current active case
  const activeCase = useMemo(() => {
    return cases.find((c) => c.id === selectedCaseId) || null;
  }, [cases, selectedCaseId]);

  // Current active trace
  const activeTrace = useMemo(() => {
    return traces.find((t) => t.id === selectedTraceId) || null;
  }, [traces, selectedTraceId]);

  // Assembled Context
  const assembledContext = useMemo(() => {
    return assembleInvestigationContext({
      selectedRecordIds: Array.from(selectedRecordIds),
      traces: activeTrace ? [activeTrace] : traces,
      evidence,
      events,
      observations,
      conflicts,
      claims,
      activeCase,
    });
  }, [selectedRecordIds, activeTrace, traces, evidence, events, observations, conflicts, claims, activeCase]);

  // Execute Investigation
  const runInvestigation = async (bypassConsent = false) => {
    setErrorMessage(null);

    // If Remote mode and not yet confirmed, trigger consent modal
    if (providerMode === 'REMOTE' && !bypassConsent) {
      const consentPayload: RemoteAiConsentPayload = {
        destinationProvider: 'Configured External AI Provider',
        providerMode: 'REMOTE',
        endpointUrl: providerRegistry.getRemoteConfig().endpointUrl || 'https://api.openai.com/v1/chat/completions',
        dataCategories: ['trace_metadata', 'evidence_summaries', 'timeline_events', 'conflict_records'],
        transmittedRecordCount: assembledContext.includedItemCount,
        transmittedRecordIds: assembledContext.selectedRecordIds,
        purpose: `Investigation Mode: ${mode}`,
        estimatedPayloadBytes: assembledContext.rawCharacterCount,
        disclaimer:
          'External providers process requests according to their independent data retention terms. RETRACE scrubs API keys, auth tokens, and session credentials.',
      };
      setPendingConsentPayload(consentPayload);
      setConsentModalOpen(true);
      return;
    }

    const controller = new AbortController();
    setAbortController(controller);
    setIsRunning(true);

    try {
      const provider = providerRegistry.getProviderByMode(providerMode);
      setLastProviderUsed(provider.name);

      const resp = await provider.execute({
        mode,
        userPrompt,
        context: assembledContext,
        providerConfig:
          providerMode === 'LOCAL'
            ? providerRegistry.getLocalConfig()
            : providerMode === 'REMOTE'
            ? providerRegistry.getRemoteConfig()
            : { id: 'deterministic', name: 'Deterministic', mode: 'DETERMINISTIC', enabled: true },
        signal: controller.signal,
      });

      setCurrentResult(resp.result);
      setLastExecutionDuration(resp.durationMs);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setErrorMessage('Investigation run cancelled by user.');
      } else {
        setErrorMessage(err.message || 'Investigation execution failed.');
      }
    } finally {
      setIsRunning(false);
      setAbortController(null);
    }
  };

  const cancelExecution = () => {
    if (abortController) {
      abortController.abort();
      setAbortController(null);
    }
  };

  // Save Result to Dossier
  const handleSaveResult = async () => {
    if (!currentResult) return;
    const newSaved: SavedInvestigationResult = {
      id: `ai-res-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      caseId: selectedCaseId || null,
      traceObjectId: selectedTraceId || null,
      mode,
      providerMode,
      modelIdentifier: lastProviderUsed || 'retrace-engine',
      userPrompt,
      generatedAt: new Date().toISOString(),
      selectedRecordIds: assembledContext.selectedRecordIds,
      contextCoverage: currentResult.contextCoverage,
      result: currentResult,
      isAiGenerated: true,
      isDemo: activeTrace?.isDemo || false,
    };

    await traceStore.saveAiInvestigationResult(newSaved);
    const updated = await traceStore.getAllAiInvestigationResults();
    setSavedResults(updated);
  };

  const handleDeleteSavedResult = async (id: string) => {
    await traceStore.deleteAiInvestigationResult(id);
    const updated = await traceStore.getAllAiInvestigationResults();
    setSavedResults(updated);
  };

  // Citation click handler
  const handleOpenCitation = (recordId: string) => {
    const item = assembledContext.items.find((i) => i.recordId === recordId);
    if (item) {
      setSelectedCitationItem(item);
    } else {
      // Create minimal fallback representation
      setSelectedCitationItem({
        recordId,
        recordType: 'evidence',
        sourceId: 'UNKNOWN_SOURCE',
        sourceName: 'Evidentiary Reference',
        epistemicState: 'OBSERVED',
        supportingEvidenceIds: [],
        contentClassification: 'ORIGINAL_RECORD',
        title: `Reference: ${recordId}`,
        summaryContent: `Record ID ${recordId} was cited in the model findings.`,
      });
    }
  };

  const classificationBadge = (cls: string) => {
    switch (cls) {
      case 'OBSERVED':
        return 'text-sky-300 bg-sky-500/10 border-sky-500/30';
      case 'SOURCE_REPORTED':
        return 'text-indigo-300 bg-indigo-500/10 border-indigo-500/30';
      case 'INFERRED':
        return 'text-amber-300 bg-amber-500/10 border-amber-500/30';
      case 'UNKNOWN':
      default:
        return 'text-zinc-400 bg-zinc-800 border-zinc-700';
    }
  };

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <Brain size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
                <span>AI Investigator</span>
                <span className="font-mono text-[10px] text-purple-400 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded">
                  EVIDENCE-GROUNDED REASONING
                </span>
                {activeTrace?.isDemo && <DemoBadge />}
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Transparent, source-grounded digital forensics, contradiction review, and epistemic deduction.
              </p>
            </div>
          </div>
        </div>

        {/* View Tabs & Status */}
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-xl bg-zinc-950 border border-white/10 flex items-center text-xs">
            <button
              onClick={() => setActiveTab('workspace')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === 'workspace'
                  ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Workspace
            </button>
            <button
              onClick={() => setActiveTab('saved_results')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === 'saved_results'
                  ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>Saved Analyses</span>
              <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-mono">
                {savedResults.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'saved_results' ? (
        /* SAVED RESULTS TAB */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Saved Investigation Dossiers</h2>
            <span className="text-xs font-mono text-zinc-500">{savedResults.length} saved record(s)</span>
          </div>

          {savedResults.length === 0 ? (
            <div className="p-12 text-center rounded-3xl bg-[#0c0e15] border border-white/5 space-y-3">
              <BookmarkPlus size={32} className="text-zinc-600 mx-auto" />
              <div className="text-sm font-semibold text-zinc-300">No saved investigation analyses</div>
              <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                Run an investigation in the workspace and click &ldquo;Save to Dossier&rdquo; to persist structured
                findings in IndexedDB.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {savedResults.map((saved) => (
                <div
                  key={saved.id}
                  className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-3 hover:border-white/10 transition-colors"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                          {saved.mode}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-white/5">
                          {saved.providerMode}
                        </span>
                        <span className="text-xs text-zinc-500 font-mono">
                          {new Date(saved.generatedAt).toLocaleString()}
                        </span>
                        {saved.isDemo && <DemoBadge />}
                      </div>
                      <h3 className="text-sm font-semibold text-white pt-1">{saved.userPrompt}</h3>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDeleteSavedResult(saved.id)}
                      className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border-rose-500/20"
                    >
                      <Trash2 size={13} className="mr-1" />
                      <span>Delete</span>
                    </Button>
                  </div>

                  <p className="text-xs text-zinc-300 bg-black/40 p-3 rounded-xl border border-white/5 leading-relaxed">
                    {saved.result.summary}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono pt-1">
                    <span>
                      {saved.result.findings.length} Finding(s) | {saved.selectedRecordIds.length} Context Record(s)
                    </span>
                    <button
                      onClick={() => {
                        setCurrentResult(saved.result);
                        setMode(saved.mode);
                        setUserPrompt(saved.userPrompt);
                        setActiveTab('workspace');
                      }}
                      className="text-purple-400 hover:underline flex items-center gap-1 font-sans font-medium"
                    >
                      <span>View in Workspace</span>
                      <ExternalLink size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* WORKSPACE TAB */
        <div className="space-y-6">
          {/* Top Selectors Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-[#0c0e15] border border-white/5">
            {/* Case Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-zinc-500">Investigation Case</label>
              <select
                value={selectedCaseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-purple-500/40"
              >
                <option value="">No Case Selected (Ad-Hoc Analysis)</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            {/* Trace Object Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-zinc-500">Target Trace Object</label>
              <select
                value={selectedTraceId}
                onChange={(e) => handleTraceChange(e.target.value)}
                className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-purple-500/40"
              >
                <option value="">All Traces (Combined Workspace)</option>
                {traces.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.displayName || t.name} [{t.objectType}]
                  </option>
                ))}
              </select>
            </div>

            {/* Provider Mode Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-zinc-500 flex items-center gap-1">
                <Server size={11} />
                <span>Reasoning Provider</span>
              </label>
              <select
                value={providerMode}
                onChange={(e) => {
                  const m = e.target.value as ProviderMode;
                  setProviderMode(m);
                  providerRegistry.setActiveMode(m);
                }}
                className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-purple-500/40"
              >
                <option value="DETERMINISTIC">Deterministic Rule Engine (Built-in, Offline)</option>
                <option value="LOCAL">Local Model Endpoint (Ollama / LM Studio)</option>
                <option value="REMOTE">Remote AI Provider (Server-Side Proxy)</option>
                <option value="UNAVAILABLE">Unavailable (Simulate Unconfigured)</option>
              </select>
            </div>
          </div>

          {/* Mode Selector Buttons */}
          <div className="flex items-center gap-1.5 p-1.5 bg-zinc-950 rounded-2xl border border-white/10 overflow-x-auto text-xs font-medium">
            {(Object.keys(MODE_DEFINITIONS) as InvestigationMode[]).map((mKey) => {
              const def = MODE_DEFINITIONS[mKey];
              const Icon = def.icon;
              const isSelected = mode === mKey;
              return (
                <button
                  key={mKey}
                  onClick={() => handleModeChange(mKey)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl whitespace-nowrap transition-all ${
                    isSelected
                      ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40 shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon size={14} className={isSelected ? 'text-purple-400' : 'text-zinc-500'} />
                  <span>{def.label}</span>
                </button>
              );
            })}
          </div>

          {/* Mode Description Banner */}
          <div className="p-3.5 rounded-xl bg-zinc-900/40 border border-white/5 flex items-center justify-between text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <Info size={14} className="text-purple-400 shrink-0" />
              <span>{MODE_DEFINITIONS[mode].description}</span>
            </div>
            <span className="font-mono text-[10px] text-zinc-500 hidden sm:inline">
              Mode: {mode}
            </span>
          </div>

          {/* Main 2-Column Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Context & Evidence Selection (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Shield size={16} className="text-emerald-400" />
                      <span>Evidentiary Context</span>
                    </h2>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Explicitly selected records supplied to the reasoning engine.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    {assembledContext.includedItemCount} selected
                  </span>
                </div>

                {/* Batch toggles */}
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={selectAllTraceRecords}
                    className="text-[11px] py-1 h-7"
                  >
                    <CheckSquare size={12} className="mr-1" />
                    <span>Select Trace Records</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearRecordSelection}
                    className="text-[11px] py-1 h-7 text-zinc-400"
                  >
                    <Square size={12} className="mr-1" />
                    <span>Clear All</span>
                  </Button>
                </div>

                {/* Truncation warning if applicable */}
                {assembledContext.omittedCount > 0 && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertCircle size={14} />
                      <span>Context Budget Exceeded</span>
                    </div>
                    <p className="text-[11px] text-amber-300/80">
                      {assembledContext.omittedCount} record(s) omitted to prevent context overflow.
                    </p>
                  </div>
                )}

                {/* Candidate Records List */}
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                  {/* Traces */}
                  {traces.map((t) => {
                    const isChecked = selectedRecordIds.has(t.id);
                    return (
                      <div
                        key={t.id}
                        onClick={() => toggleRecord(t.id)}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-purple-500/10 border-purple-500/40 text-white'
                            : 'bg-zinc-950/60 border-white/5 text-zinc-400 hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="mt-1 rounded bg-zinc-900 border-white/20 text-purple-600 focus:ring-0"
                          />
                          <div className="space-y-0.5 overflow-hidden">
                            <div className="text-xs font-semibold truncate text-white">
                              {t.displayName || t.name}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-400 flex items-center gap-1.5">
                              <span>Trace [{t.objectType}]</span>
                              <span>•</span>
                              <span>{t.sourceId || 'USER_PROVIDED'}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Evidence */}
                  {evidence.map((ev) => {
                    const isChecked = selectedRecordIds.has(ev.id);
                    return (
                      <div
                        key={ev.id}
                        onClick={() => toggleRecord(ev.id)}
                        className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-white'
                            : 'bg-zinc-950/40 border-white/5 text-zinc-400 hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="mt-0.5 rounded bg-zinc-900 border-white/20 text-emerald-600 focus:ring-0"
                          />
                          <div className="space-y-0.5 overflow-hidden">
                            <div className="text-[11px] font-medium truncate text-zinc-200">
                              {ev.rawPayloadSummary || ev.evidenceType}
                            </div>
                            <div className="text-[9px] font-mono text-zinc-400 flex items-center gap-1.5">
                              <span className="text-emerald-400">{ev.sourceName}</span>
                              <span>•</span>
                              <span>{ev.evidenceType}</span>
                              {ev.hash && <span>• SHA256</span>}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Timeline Events */}
                  {events.slice(0, 20).map((evt) => {
                    const isChecked = selectedRecordIds.has(evt.id);
                    return (
                      <div
                        key={evt.id}
                        onClick={() => toggleRecord(evt.id)}
                        className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-sky-500/10 border-sky-500/40 text-white'
                            : 'bg-zinc-950/40 border-white/5 text-zinc-400 hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="mt-0.5 rounded bg-zinc-900 border-white/20 text-sky-600 focus:ring-0"
                          />
                          <div className="space-y-0.5 overflow-hidden">
                            <div className="text-[11px] font-medium truncate text-zinc-200">
                              {evt.title}
                            </div>
                            <div className="text-[9px] font-mono text-zinc-400 flex items-center gap-1.5">
                              <span>Event [{evt.lifecycle}]</span>
                              <span>•</span>
                              <span>{evt.historicalTimestamp || evt.timestamp}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Claims */}
                  {claims.map((cl) => {
                    const isChecked = selectedRecordIds.has(cl.id);
                    return (
                      <div
                        key={cl.id}
                        onClick={() => toggleRecord(cl.id)}
                        className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-amber-500/10 border-amber-500/40 text-white'
                            : 'bg-zinc-950/40 border-white/5 text-zinc-400 hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="mt-0.5 rounded bg-zinc-900 border-white/20 text-amber-600 focus:ring-0"
                          />
                          <div className="space-y-0.5 overflow-hidden">
                            <div className="text-[11px] font-medium truncate text-zinc-200">
                              {cl.text}
                            </div>
                            <div className="text-[9px] font-mono text-amber-400">
                              Claim [{cl.reviewStatus}]
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Context Stats */}
                <div className="p-3 rounded-xl bg-zinc-950 text-[10px] font-mono text-zinc-500 flex items-center justify-between border border-white/5">
                  <span>Estimated tokens: ~{Math.round(assembledContext.rawCharacterCount / 4)}</span>
                  <span>{assembledContext.distinctSources.length} Distinct Source(s)</span>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Execution & Results (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Prompt Input & Execute Box */}
              <div className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles size={14} className="text-purple-400" />
                    <span>Investigation Objective / Question</span>
                  </label>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {userPrompt.length} / 1000 chars
                  </span>
                </div>

                <textarea
                  value={userPrompt}
                  onChange={(e) => setUserPrompt(e.target.value.slice(0, 1000))}
                  rows={3}
                  className="w-full p-3.5 rounded-xl bg-zinc-950 border border-white/10 text-white text-xs focus:outline-none focus:border-purple-500/50 resize-none leading-relaxed"
                  placeholder="Enter specific question or select a predefined mode template..."
                />

                {errorMessage && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <XCircle size={16} className="text-rose-400 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400 font-mono">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Mode: {providerMode}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isRunning ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={cancelExecution}
                        className="text-rose-400 hover:text-rose-300 border-rose-500/30"
                      >
                        <XCircle size={14} className="mr-1.5" />
                        <span>Cancel</span>
                      </Button>
                    ) : null}

                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => runInvestigation(false)}
                      disabled={isRunning || assembledContext.includedItemCount === 0}
                      className="bg-purple-600 hover:bg-purple-500 text-white font-semibold shadow-lg shadow-purple-600/20"
                    >
                      <Play size={14} className="mr-1.5 fill-current" />
                      <span>{isRunning ? 'Analyzing Evidence...' : 'Run Investigation'}</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Investigation Output Display */}
              {currentResult && (
                <div className="space-y-5 animate-in fade-in duration-200">
                  {/* Results Header Banner */}
                  <div className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-purple-300 bg-purple-500/20 px-2 py-0.5 rounded border border-purple-500/30">
                          {currentResult.mode}
                        </span>
                        <span className="text-xs text-zinc-400 font-mono">
                          {lastProviderUsed || 'RETRACE Engine'}
                        </span>
                        {lastExecutionDuration && (
                          <span className="text-[10px] font-mono text-zinc-500">
                            ({lastExecutionDuration}ms)
                          </span>
                        )}
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleSaveResult}
                      className="text-purple-300 hover:text-white border-purple-500/30 hover:bg-purple-500/10"
                    >
                      <BookmarkPlus size={14} className="mr-1.5" />
                      <span>Save to Dossier</span>
                    </Button>
                  </div>

                  {/* Executive Summary Card */}
                  <div className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-3">
                    <h2 className="text-xs font-mono uppercase text-zinc-400 tracking-wider">
                      Executive Findings Summary
                    </h2>
                    <p className="text-sm text-zinc-100 leading-relaxed font-sans">
                      {currentResult.summary}
                    </p>

                    {currentResult.insufficientEvidence && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                        <strong>Insufficient Evidence:</strong> {currentResult.insufficientEvidenceReason}
                      </div>
                    )}

                    <div className="pt-2 border-t border-white/5 text-[11px] text-zinc-500 italic leading-snug">
                      {currentResult.epistemicNotice}
                    </div>
                  </div>

                  {/* Grounded Findings Cards */}
                  {currentResult.findings.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-mono uppercase text-zinc-400 tracking-wider">
                          Grounded Findings ({currentResult.findings.length})
                        </h2>
                        <span className="text-[10px] text-zinc-500 font-mono">
                          Citation-verified records
                        </span>
                      </div>

                      <div className="space-y-3">
                        {currentResult.findings.map((f, idx) => (
                          <div
                            key={f.id || idx}
                            className="p-4 rounded-xl bg-[#0c0e15] border border-white/5 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${classificationBadge(
                                      f.classification
                                    )}`}
                                  >
                                    {f.classification}
                                  </span>
                                  <span className="text-[10px] font-mono text-zinc-500">
                                    {f.id}
                                  </span>
                                </div>
                                <p className="text-xs font-semibold text-white pt-0.5 leading-relaxed">
                                  {f.findingText}
                                </p>
                              </div>

                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setProposeClaimFinding(f)}
                                className="text-[10px] py-1 h-7 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 shrink-0"
                              >
                                <Plus size={12} className="mr-1" />
                                <span>Propose Claim</span>
                              </Button>
                            </div>

                            {/* Reasoning */}
                            {f.explanationOfReasoning && (
                              <p className="text-[11px] text-zinc-400 leading-relaxed bg-zinc-950/60 p-2.5 rounded-lg border border-white/5">
                                <strong className="text-zinc-300">Reasoning:</strong> {f.explanationOfReasoning}
                              </p>
                            )}

                            {/* Citations */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[10px] font-mono text-zinc-500">Citations:</span>
                              {f.supportingRecordIds.length === 0 ? (
                                <span className="text-[10px] font-mono text-zinc-600 italic">None</span>
                              ) : (
                                f.supportingRecordIds.map((cid) => (
                                  <button
                                    key={cid}
                                    onClick={() => handleOpenCitation(cid)}
                                    className="px-2 py-0.5 rounded font-mono text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/20 transition-colors flex items-center gap-1"
                                  >
                                    <span>{cid}</span>
                                    <ExternalLink size={10} />
                                  </button>
                                ))
                              )}

                              {f.contradictingRecordIds.length > 0 && (
                                <>
                                  <span className="text-[10px] font-mono text-rose-400 ml-2">Contradicts:</span>
                                  {f.contradictingRecordIds.map((cid) => (
                                    <button
                                      key={cid}
                                      onClick={() => handleOpenCitation(cid)}
                                      className="px-2 py-0.5 rounded font-mono text-[10px] bg-rose-500/10 text-rose-400 border border-rose-500/25 hover:bg-rose-500/20 transition-colors"
                                    >
                                      {cid}
                                    </button>
                                  ))}
                                </>
                              )}
                            </div>

                            {/* Limitations */}
                            {f.limitations.length > 0 && (
                              <div className="text-[10px] text-zinc-500 italic space-y-0.5 pt-1 border-t border-white/5">
                                {f.limitations.map((lim, lIdx) => (
                                  <div key={lIdx}>• {lim}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Inferences Card */}
                  {currentResult.inferences.length > 0 && (
                    <div className="p-4 rounded-xl bg-[#0c0e15] border border-white/5 space-y-2.5">
                      <h2 className="text-xs font-mono uppercase text-amber-400 tracking-wider flex items-center gap-1.5">
                        <AlertTriangle size={13} />
                        <span>Inferences & Hypotheses (Tentative)</span>
                      </h2>
                      <div className="space-y-2">
                        {currentResult.inferences.map((inf, iIdx) => (
                          <div
                            key={inf.id || iIdx}
                            className="p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs text-amber-200/90 space-y-1"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-white">{inf.inferenceText}</span>
                              <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-400">
                                {inf.confidenceLevel} Confidence
                              </span>
                            </div>
                            {inf.alternativeExplanations && inf.alternativeExplanations.length > 0 && (
                              <div className="text-[10px] text-zinc-400 pt-1">
                                <span className="font-semibold text-zinc-300">Alternative:</span>{' '}
                                {inf.alternativeExplanations.join('; ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Unknowns & Next Evidence */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Unknowns */}
                    <div className="p-4 rounded-xl bg-[#0c0e15] border border-white/5 space-y-2">
                      <h2 className="text-xs font-mono uppercase text-zinc-400 tracking-wider flex items-center gap-1.5">
                        <HelpCircle size={13} className="text-zinc-400" />
                        <span>Unknowns & Limits</span>
                      </h2>
                      <ul className="text-xs text-zinc-400 space-y-1.5 list-disc list-inside">
                        {currentResult.unknownsAndLimitations.map((u, uIdx) => (
                          <li key={uIdx} className="leading-relaxed">
                            {u}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Suggested Next Evidence */}
                    <div className="p-4 rounded-xl bg-[#0c0e15] border border-white/5 space-y-2">
                      <h2 className="text-xs font-mono uppercase text-sky-400 tracking-wider flex items-center gap-1.5">
                        <Compass size={13} className="text-sky-400" />
                        <span>Suggested Next Evidence</span>
                      </h2>
                      <ul className="text-xs text-zinc-300 space-y-1.5 list-disc list-inside">
                        {currentResult.suggestedNextEvidence.map((s, sIdx) => (
                          <li key={sIdx} className="leading-relaxed">
                            {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Context Coverage Footer */}
                  <div className="p-3.5 rounded-xl bg-zinc-950 border border-white/5 text-[11px] font-mono text-zinc-500 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      Analyzed {currentResult.contextCoverage.analyzedRecords} of{' '}
                      {currentResult.contextCoverage.totalSelectedRecords} record(s) across{' '}
                      {currentResult.contextCoverage.distinctSourcesCount} distinct source(s)
                    </div>
                    {currentResult.contextCoverage.earliestTimestamp && (
                      <div>
                        Earliest: {currentResult.contextCoverage.earliestTimestamp} | Latest:{' '}
                        {currentResult.contextCoverage.latestTimestamp}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Remote Consent Modal */}
      <RemoteConsentModal
        isOpen={consentModalOpen}
        onClose={() => setConsentModalOpen(false)}
        onConfirm={() => {
          setConsentModalOpen(false);
          runInvestigation(true);
        }}
        payload={pendingConsentPayload}
        isExecuting={isRunning}
      />

      {/* Propose Claim Modal */}
      <ProposeClaimModal
        isOpen={Boolean(proposeClaimFinding)}
        onClose={() => setProposeClaimFinding(null)}
        finding={proposeClaimFinding}
        associatedTraceId={selectedTraceId}
        caseId={selectedCaseId}
        onClaimAdded={refreshStoreData}
      />

      {/* Citation Detail Modal */}
      <CitationDetailModal
        isOpen={Boolean(selectedCitationItem)}
        onClose={() => setSelectedCitationItem(null)}
        item={selectedCitationItem}
      />
    </div>
  );
}
