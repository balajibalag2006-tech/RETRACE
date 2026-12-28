'use client';

import React, { useState, useEffect, Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Briefcase,
  Search,
  Plus,
  Clock,
  ShieldCheck,
  ArrowRight,
  X,
  FileSearch,
  Scale,
  Layers,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Download,
  Upload,
  Trash2,
  Eye,
  Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { formatDate, formatObservedDate } from '@/lib/utils';
import {
  TraceObject,
  EvidenceItem,
  ConflictRecord,
} from '@/types';
import { traceStore } from '@/lib/storage/traceStore';
import {
  InvestigationCase,
  InvestigationClaim,
  ExtendedConflictRecord,
  InvestigationReportExport,
  createInvestigationCase,
  appendCaseActivity,
  updateCaseStatus,
  linkTraceToCase,
  unlinkTraceFromCase,
  addEvidenceToCase,
  removeEvidenceFromCase,
  classifyEvidenceRecord,
  determineContentStorageState,
  checkIndependentCorroboration,
  scanDetailedConflicts,
  upgradeLegacyConflict,
  resolveConflict,
  reopenConflict,
  createClaim,
  linkEvidenceToClaim,
  calculateInvestigationCoverage,
  generateInvestigationReport,
  validateImportedReport,
  SHA256_INTEGRITY_DISCLAIMER,
  REPORT_LEGAL_DISCLAIMER,
} from '@/lib/investigation';

type CaseWorkspaceTab =
  | 'overview'
  | 'evidence'
  | 'claims'
  | 'conflicts'
  | 'coverage'
  | 'report';

function InvestigationsWorkspaceContent() {
  const searchParams = useSearchParams();
  const queryCaseId = searchParams.get('caseId');

  // Storage State
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [allTraces, setAllTraces] = useState<TraceObject[]>([]);
  const [allEvidence, setAllEvidence] = useState<EvidenceItem[]>([]);
  const [allClaims, setAllClaims] = useState<InvestigationClaim[]>([]);
  const [allConflicts, setAllConflicts] = useState<ConflictRecord[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Active Selected Case
  const [activeCaseId, setActiveCaseId] = useState<string | null>(queryCaseId || null);
  const [activeTab, setActiveTab] = useState<CaseWorkspaceTab>('overview');

  // Filters for Cases Dashboard
  const [caseSearch, setCaseSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'PAUSED' | 'CLOSED'>('ALL');

  // Modals state
  const [isNewCaseOpen, setIsNewCaseOpen] = useState(false);
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCaseObjective, setNewCaseObjective] = useState('');
  const [newCaseNotes, setNewCaseNotes] = useState('');
  const [newCaseSelectedTraces, setNewCaseSelectedTraces] = useState<string[]>([]);

  // Add Evidence to Case Modal
  const [isAddEvidenceModalOpen, setIsAddEvidenceModalOpen] = useState(false);

  // Claims Modal
  const [isNewClaimOpen, setIsNewClaimOpen] = useState(false);
  const [newClaimText, setNewClaimText] = useState('');
  const [newClaimExplanation, setNewClaimExplanation] = useState('');
  const [newClaimTraces, setNewClaimTraces] = useState<string[]>([]);

  // Conflict Resolution Modal
  const [resolvingConflict, setResolvingConflict] = useState<ExtendedConflictRecord | null>(null);
  const [conflictResolutionNote, setConflictResolutionNote] = useState('');

  // Corroboration Checker Tool State
  const [corroborateEvA, setCorroborateEvA] = useState<string>('');
  const [corroborateEvB, setCorroborateEvB] = useState<string>('');
  const [corroborationVerdict, setCorroborationVerdict] = useState<string | null>(null);

  // Evidence Provenance Inspector Modal
  const [inspectEvidenceItem, setInspectEvidenceItem] = useState<EvidenceItem | null>(null);

  // Import Report Modal
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importValidationResult, setImportValidationResult] = useState<{
    valid: boolean;
    errors: string[];
    report?: InvestigationReportExport;
  } | null>(null);

  // Notes inline editing
  const [editableNotes, setEditableNotes] = useState('');
  const [isNotesSaved, setIsNotesSaved] = useState(true);
  const [prevCaseId, setPrevCaseId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchFreshData = async () => {
      try {
        const [cs, tr, ev, cl, conf] = await Promise.all([
          traceStore.getAllCases(),
          traceStore.getAllTraces(),
          traceStore.getAllEvidence(),
          traceStore.getAllClaims(),
          traceStore.getAllConflicts(),
        ]);
        if (!isMounted) return;

        setCases(cs);
        setAllTraces(tr);
        setAllEvidence(ev);
        setAllClaims(cl);
        setAllConflicts(conf);

        if (!activeCaseId && cs.length > 0) {
          if (queryCaseId && cs.some((c) => c.id === queryCaseId)) {
            setActiveCaseId(queryCaseId);
          }
        }
      } catch (err) {
        if (isMounted) setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        if (isMounted) setHasLoaded(true);
      }
    };

    void fetchFreshData();
    const unsub = traceStore.subscribe(() => {
      void fetchFreshData();
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, [activeCaseId, queryCaseId]);

  // Current active case
  const activeCase = useMemo(() => {
    return cases.find((c) => c.id === activeCaseId) || null;
  }, [cases, activeCaseId]);

  // Sync editable notes with active case during render
  if (activeCase && activeCase.id !== prevCaseId) {
    setPrevCaseId(activeCase.id);
    setEditableNotes(activeCase.notes || '');
    setIsNotesSaved(true);
  }

  // Filtered cases list
  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (caseSearch.trim()) {
        const q = caseSearch.toLowerCase();
        const matches =
          c.title.toLowerCase().includes(q) ||
          c.objective.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [cases, statusFilter, caseSearch]);

  // Case associated items
  const caseTraces = useMemo(() => {
    if (!activeCase) return [];
    return allTraces.filter((t) => activeCase.associatedTraceIds.includes(t.id));
  }, [activeCase, allTraces]);

  const caseEvidence = useMemo(() => {
    if (!activeCase) return [];
    return allEvidence.filter((e) => activeCase.selectedEvidenceIds.includes(e.id));
  }, [activeCase, allEvidence]);

  const caseClaims = useMemo(() => {
    if (!activeCase) return [];
    return allClaims.filter(
      (cl) =>
        cl.caseId === activeCase.id ||
        cl.associatedTraceIds.some((t) => activeCase.associatedTraceIds.includes(t))
    );
  }, [activeCase, allClaims]);

  // Case conflicts: extended conflicts for all associated traces
  const caseConflicts: ExtendedConflictRecord[] = useMemo(() => {
    if (!activeCase) return [];
    const list: ExtendedConflictRecord[] = [];
    const existingIds = new Set<string>();

    // Detailed scanned conflicts
    for (const trace of caseTraces) {
      const detailed = scanDetailedConflicts(trace, [], caseEvidence);
      for (const d of detailed) {
        if (!existingIds.has(d.id)) {
          existingIds.add(d.id);
          list.push(d);
        }
      }
    }

    // Include stored legacy conflicts upgraded
    for (const conf of allConflicts) {
      if (activeCase.associatedTraceIds.includes(conf.traceObjectId) && !existingIds.has(conf.id)) {
        existingIds.add(conf.id);
        list.push(upgradeLegacyConflict(conf));
      }
    }

    return list;
  }, [activeCase, caseTraces, caseEvidence, allConflicts]);

  // Case Coverage report
  const coverageReport = useMemo(() => {
    if (!activeCase) return null;
    return calculateInvestigationCoverage({
      evidenceItems: caseEvidence,
      claims: caseClaims,
      conflicts: caseConflicts,
    });
  }, [activeCase, caseEvidence, caseClaims, caseConflicts]);

  // Handler: Save notes
  const handleSaveNotes = async () => {
    if (!activeCase) return;
    const updated = appendCaseActivity(
      {
        ...activeCase,
        notes: editableNotes,
      },
      'NOTE_UPDATED',
      'Investigator notes updated.'
    );
    await traceStore.saveCase(updated);
    setIsNotesSaved(true);
  };

  // Handler: Change case status
  const handleStatusChange = async (newStatus: 'OPEN' | 'PAUSED' | 'CLOSED') => {
    if (!activeCase) return;
    const updated = updateCaseStatus(activeCase, newStatus);
    await traceStore.saveCase(updated);
  };

  // Handler: Create new case
  const handleCreateCase = async () => {
    if (!newCaseTitle.trim()) return;
    const newCase = createInvestigationCase({
      title: newCaseTitle,
      objective: newCaseObjective,
      associatedTraceIds: newCaseSelectedTraces,
      notes: newCaseNotes,
    });
    await traceStore.saveCase(newCase);
    setIsNewCaseOpen(false);
    setNewCaseTitle('');
    setNewCaseObjective('');
    setNewCaseNotes('');
    setNewCaseSelectedTraces([]);
    setActiveCaseId(newCase.id);
  };

  // Handler: Delete active case
  const handleDeleteCase = async (id: string) => {
    if (!confirm('Are you sure you want to delete this investigation case dossier?')) return;
    await traceStore.deleteCase(id);
    if (activeCaseId === id) {
      setActiveCaseId(null);
    }
  };

  // Handler: Create claim
  const handleCreateClaim = async () => {
    if (!activeCase || !newClaimText.trim()) return;
    const claim = createClaim({
      caseId: activeCase.id,
      text: newClaimText,
      associatedTraceIds: newClaimTraces.length > 0 ? newClaimTraces : activeCase.associatedTraceIds,
      reviewerExplanation: newClaimExplanation,
    });
    await traceStore.saveClaim(claim);

    // Update case activity
    const updatedCase = appendCaseActivity(
      activeCase,
      'CLAIM_CREATED',
      `Claim '${claim.id}' created: "${claim.text.slice(0, 40)}..."`
    );
    await traceStore.saveCase(updatedCase);

    setIsNewClaimOpen(false);
    setNewClaimText('');
    setNewClaimExplanation('');
    setNewClaimTraces([]);
  };

  // Handler: Toggle evidence on claim
  const handleToggleClaimEvidence = async (
    claim: InvestigationClaim,
    evidenceId: string,
    type: 'supports' | 'contradicts'
  ) => {
    const isSupporter = claim.supportingEvidenceIds.includes(evidenceId);
    const isContradictor = claim.contradictingEvidenceIds.includes(evidenceId);

    let action: 'add' | 'remove' = 'add';
    if (type === 'supports' && isSupporter) action = 'remove';
    if (type === 'contradicts' && isContradictor) action = 'remove';

    const updated = linkEvidenceToClaim(claim, evidenceId, type, action);
    await traceStore.saveClaim(updated);
  };

  // Handler: Resolve conflict
  const handleResolveConflict = async () => {
    if (!resolvingConflict || !conflictResolutionNote.trim()) return;
    const resolved = resolveConflict(resolvingConflict, conflictResolutionNote);

    // Persist as ConflictRecord if exists in store
    await traceStore.saveConflict({
      id: resolved.id,
      traceObjectId: resolved.traceObjectId,
      field: resolved.field,
      sourceA: resolved.sourceA,
      valueA: resolved.valueA,
      sourceB: resolved.sourceB,
      valueB: resolved.valueB,
      detectedAt: resolved.detectedAt,
      status: 'RESOLVED',
      resolutionNote: resolved.resolutionNote,
      resolvedAt: resolved.resolvedAt,
    });

    if (activeCase) {
      const updatedCase = appendCaseActivity(
        activeCase,
        'CONFLICT_RESOLVED',
        `Conflict on field '${resolved.field}' marked RESOLVED. Explanation: "${resolved.resolutionNote?.slice(0, 50)}"`
      );
      await traceStore.saveCase(updatedCase);
    }

    setResolvingConflict(null);
    setConflictResolutionNote('');
  };

  // Handler: Reopen conflict
  const handleReopenConflict = async (conflict: ExtendedConflictRecord) => {
    const reopened = reopenConflict(conflict, 'Reopened by investigator review');
    await traceStore.saveConflict({
      id: reopened.id,
      traceObjectId: reopened.traceObjectId,
      field: reopened.field,
      sourceA: reopened.sourceA,
      valueA: reopened.valueA,
      sourceB: reopened.sourceB,
      valueB: reopened.valueB,
      detectedAt: reopened.detectedAt,
      status: 'OPEN',
      resolutionNote: reopened.resolutionNote,
    });
    if (activeCase) {
      const updatedCase = appendCaseActivity(
        activeCase,
        'CONFLICT_REOPENED',
        `Conflict on field '${reopened.field}' reopened.`
      );
      await traceStore.saveCase(updatedCase);
    }
  };

  // Handler: Export Report
  const handleExportReport = () => {
    if (!activeCase) return;
    const report = generateInvestigationReport({
      investigation: activeCase,
      traces: allTraces,
      evidenceItems: allEvidence,
      claims: allClaims,
      conflicts: caseConflicts,
    });

    const jsonStr = JSON.stringify(report, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `retrace-investigation-${activeCase.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Handler: Import Report
  const handleImportReportSubmit = async () => {
    if (!importValidationResult || !importValidationResult.valid || !importValidationResult.report) {
      return;
    }
    const r = importValidationResult.report;

    // Build new investigation case from report
    const importedCase = createInvestigationCase({
      id: `imported-${r.case.id}`,
      title: `[Imported] ${r.case.title}`,
      objective: r.case.objective,
      associatedTraceIds: r.scope.associatedTraces.map((t) => t.id),
      selectedEvidenceIds: r.evidenceInventory.map((e) => e.id),
      notes: `${r.case.notes || ''}\n\n[Imported Report Disclaimer]: ${r.disclaimer}`,
    });

    await traceStore.saveCase(importedCase);
    setIsImportModalOpen(false);
    setImportJsonText('');
    setImportValidationResult(null);
    setActiveCaseId(importedCase.id);
  };

  // Handler: Corroboration Checker
  const handleCheckCorroboration = () => {
    if (!corroborateEvA || !corroborateEvB) return;
    const evA = allEvidence.find((e) => e.id === corroborateEvA);
    const evB = allEvidence.find((e) => e.id === corroborateEvB);
    if (!evA || !evB) return;

    const res = checkIndependentCorroboration(evA, evB);
    if (res.isIndependent) {
      setCorroborationVerdict(`✓ INDEPENDENT CORROBORATION: ${res.reason}`);
    } else {
      setCorroborationVerdict(`⚠️ NOT INDEPENDENT: ${res.reason}`);
    }
  };

  if (!hasLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="text-center font-mono text-xs text-zinc-500">
          Loading investigation case dossiers...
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
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
              <Briefcase className="text-purple-400" size={24} />
              <span>Investigations</span>
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/10 text-purple-400 border border-purple-500/30">
              EVIDENCE INTELLIGENCE • STEP 7
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Organize evidence, examine provenance chains, resolve contradictions, and document claims without inventing facts.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsImportModalOpen(true)}
            className="text-xs flex items-center gap-1.5 border-white/10"
          >
            <Upload size={14} />
            <span>Import Report</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsNewCaseOpen(true)}
            className="text-xs flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>New Investigation Case</span>
          </Button>
        </div>
      </div>

      {/* Storage Error Alert */}
      {loadError && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-3">
          <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold text-red-200">Storage Error:</span> {loadError}
          </div>
        </div>
      )}

      {/* View Switch: All Cases vs Case Detail Workspace */}
      {!activeCase ? (
        /* =========================================================================
           CASES DASHBOARD (LIST VIEW)
           ========================================================================= */
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search cases by title, objective, or notes..."
                value={caseSearch}
                onChange={(e) => setCaseSearch(e.target.value)}
                className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50 font-mono"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-[11px] font-mono text-zinc-500">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'OPEN' | 'PAUSED' | 'CLOSED')}
                className="bg-zinc-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-200 font-mono"
              >
                <option value="ALL">All Statuses</option>
                <option value="OPEN">OPEN</option>
                <option value="PAUSED">PAUSED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
          </div>

          {/* Cases Grid */}
          {filteredCases.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-zinc-950/40 border border-white/5 space-y-4">
              <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center mx-auto text-zinc-500">
                <Briefcase size={22} className="text-zinc-400" />
              </div>
              <h3 className="text-sm font-semibold text-white font-mono">
                No investigation cases found.
              </h3>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                Create a persistent investigation case to organize digital trace evidence, evaluate contradictions, and construct inspectable conclusions.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsNewCaseOpen(true)}
                className="text-xs"
              >
                <Plus size={14} />
                <span>Create First Case</span>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCases.map((c) => {
                const trCount = c.associatedTraceIds.length;
                const evCount = c.selectedEvidenceIds.length;
                const clCount = allClaims.filter(
                  (cl) => cl.caseId === c.id || cl.associatedTraceIds.some((t) => c.associatedTraceIds.includes(t))
                ).length;

                return (
                  <div
                    key={c.id}
                    className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 hover:border-purple-500/30 transition-all flex flex-col justify-between space-y-4 group"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono text-zinc-500">{c.id}</span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                            c.status === 'OPEN'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : c.status === 'PAUSED'
                              ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                              : 'bg-zinc-800 text-zinc-400 border-white/10'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-white font-mono group-hover:text-purple-300 transition-colors">
                        {c.title}
                      </h3>

                      <p className="text-xs text-zinc-400 line-clamp-2">
                        {c.objective || 'No specific objective recorded.'}
                      </p>
                    </div>

                    {/* Stats */}
                    <div className="grid grid-cols-3 gap-2 py-2 border-y border-white/5 text-center font-mono">
                      <div>
                        <div className="text-xs font-bold text-white">{trCount}</div>
                        <div className="text-[9px] text-zinc-500">Traces</div>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">{evCount}</div>
                        <div className="text-[9px] text-zinc-500">Evidence</div>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">{clCount}</div>
                        <div className="text-[9px] text-zinc-500">Claims</div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] font-mono text-zinc-500">
                        Updated {formatDate(c.updatedAt)}
                      </span>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setActiveCaseId(c.id);
                          setActiveTab('overview');
                        }}
                        className="text-xs flex items-center gap-1"
                      >
                        <span>Open Workspace</span>
                        <ArrowRight size={12} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* =========================================================================
           ACTIVE CASE DETAIL WORKSPACE
           ========================================================================= */
        <div className="space-y-6">
          {/* Active Case Top Banner */}
          <div className="p-5 rounded-2xl bg-zinc-950/70 border border-purple-500/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveCaseId(null)}
                  className="text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1"
                >
                  <span>← All Cases</span>
                </button>
                <span className="text-zinc-600">•</span>
                <span className="text-[11px] font-mono text-purple-400 font-semibold">{activeCase.id}</span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    activeCase.status === 'OPEN'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : activeCase.status === 'PAUSED'
                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                      : 'bg-zinc-800 text-zinc-400 border-white/10'
                  }`}
                >
                  {activeCase.status}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white font-mono">{activeCase.title}</h2>
              <p className="text-xs text-zinc-400">{activeCase.objective || 'No objective specified.'}</p>
            </div>

            {/* Quick Status and Delete Actions */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center p-1 bg-zinc-900 rounded-xl border border-white/10 text-xs font-mono">
                <button
                  onClick={() => handleStatusChange('OPEN')}
                  className={`px-2.5 py-1 rounded-lg ${
                    activeCase.status === 'OPEN'
                      ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Open
                </button>
                <button
                  onClick={() => handleStatusChange('PAUSED')}
                  className={`px-2.5 py-1 rounded-lg ${
                    activeCase.status === 'PAUSED'
                      ? 'bg-amber-500/20 text-amber-300 font-bold'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Pause
                </button>
                <button
                  onClick={() => handleStatusChange('CLOSED')}
                  className={`px-2.5 py-1 rounded-lg ${
                    activeCase.status === 'CLOSED'
                      ? 'bg-zinc-800 text-white font-bold'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Close
                </button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDeleteCase(activeCase.id)}
                className="text-xs text-red-400 border-red-500/30 hover:bg-red-500/10"
              >
                <Trash2 size={12} />
              </Button>
            </div>
          </div>

          {/* Workspace Tabs */}
          <div className="flex items-center gap-2 border-b border-white/5 pb-2 text-xs font-mono overflow-x-auto">
            <button
              onClick={() => setActiveTab('overview')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'overview'
                  ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
              }`}
            >
              <Briefcase size={14} className={activeTab === 'overview' ? 'text-purple-400' : 'text-zinc-500'} />
              <span>Overview & Dossier</span>
            </button>

            <button
              onClick={() => setActiveTab('evidence')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'evidence'
                  ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
              }`}
            >
              <ShieldCheck size={14} className={activeTab === 'evidence' ? 'text-emerald-400' : 'text-zinc-500'} />
              <span>Evidence Review ({caseEvidence.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('claims')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'claims'
                  ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
              }`}
            >
              <FileSearch size={14} className={activeTab === 'claims' ? 'text-sky-400' : 'text-zinc-500'} />
              <span>Claims Ledger ({caseClaims.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('conflicts')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'conflicts'
                  ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
              }`}
            >
              <AlertTriangle size={14} className={activeTab === 'conflicts' ? 'text-amber-400' : 'text-zinc-500'} />
              <span>Contradictions & Conflicts ({caseConflicts.length})</span>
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
              <span>Coverage & Limitations</span>
            </button>

            <button
              onClick={() => setActiveTab('report')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'report'
                  ? 'bg-zinc-800 text-white font-semibold border border-white/10 shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900/50'
              }`}
            >
              <Download size={14} className={activeTab === 'report' ? 'text-emerald-400' : 'text-zinc-500'} />
              <span>Investigation Report</span>
            </button>
          </div>

          {/* TAB 1: OVERVIEW & DOSSIER */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: Objective, Associated Traces, Notes */}
              <div className="lg:col-span-2 space-y-6">
                {/* Notes Editor */}
                <div className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                      Investigator Notes & Hypotheses
                    </h3>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleSaveNotes}
                      className="text-xs"
                    >
                      <span>Save Notes</span>
                    </Button>
                  </div>
                  <textarea
                    rows={6}
                    value={editableNotes}
                    onChange={(e) => {
                      setEditableNotes(e.target.value);
                      setIsNotesSaved(false);
                    }}
                    placeholder="Document hypotheses, scope limitations, and notes. No external AI or cloud transmission occurs."
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl p-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50 font-mono"
                  />
                  {!isNotesSaved && (
                    <span className="text-[10px] font-mono text-amber-400">Unsaved changes in notes.</span>
                  )}
                </div>

                {/* Associated Traces */}
                <div className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                      Associated Trace Objects ({caseTraces.length})
                    </h3>
                    {/* Add Trace Dropdown */}
                    <select
                      onChange={async (e) => {
                        const val = e.target.value;
                        if (val && !activeCase.associatedTraceIds.includes(val)) {
                          const updated = linkTraceToCase(activeCase, val);
                          await traceStore.saveCase(updated);
                        }
                      }}
                      className="bg-zinc-900 border border-white/10 rounded-xl px-2.5 py-1 text-xs text-zinc-300 font-mono"
                      defaultValue=""
                    >
                      <option value="" disabled>+ Link Trace Object...</option>
                      {allTraces
                        .filter((t) => !activeCase.associatedTraceIds.includes(t.id))
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.displayName || t.name} ({t.id})
                          </option>
                        ))}
                    </select>
                  </div>

                  {caseTraces.length === 0 ? (
                    <p className="text-xs text-zinc-500 font-mono">No trace objects linked to this case yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {caseTraces.map((t) => (
                        <div
                          key={t.id}
                          className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex items-center justify-between"
                        >
                          <div>
                            <div className="text-xs font-bold text-white font-mono">{t.displayName || t.name}</div>
                            <div className="text-[10px] font-mono text-zinc-500">
                              ID: {t.id} • Type: {t.objectType}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Link href={`/app/trace?id=${t.id}`}>
                              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                                Inspect
                              </span>
                            </Link>
                            <Link href={`/app/timeline?traceId=${t.id}`}>
                              <span className="text-[10px] font-mono text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/30">
                                Timeline
                              </span>
                            </Link>
                            <button
                              onClick={async () => {
                                const updated = unlinkTraceFromCase(activeCase, t.id);
                                await traceStore.saveCase(updated);
                              }}
                              className="text-zinc-500 hover:text-red-400 p-1"
                              title="Unlink from case"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Activity Log */}
              <div className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4">
                <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Clock size={14} className="text-purple-400" />
                  <span>Case Activity Log</span>
                </h3>

                <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1 font-mono text-xs">
                  {activeCase.activityLog.map((act) => (
                    <div key={act.id} className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-purple-300 font-semibold">{act.action}</span>
                        <span className="text-zinc-500">{formatDate(act.timestamp)}</span>
                      </div>
                      <p className="text-[11px] text-zinc-300">{act.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: EVIDENCE REVIEW */}
          {activeTab === 'evidence' && (
            <div className="space-y-6">
              {/* Evidence Bar */}
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs text-zinc-400 font-mono">
                  Showing {caseEvidence.length} evidence records attached to this case.
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setIsAddEvidenceModalOpen(true)}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  <span>Add Evidence from Vault</span>
                </Button>
              </div>

              {/* Corroboration Checker Tool Box */}
              <div className="p-4 rounded-2xl bg-zinc-950/70 border border-purple-500/20 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-purple-300">
                  <Scale size={14} className="text-purple-400" />
                  <span>Independent Corroboration Inspector</span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Epistemic Axiom: Multiple records sharing the same underlying origin or source connector do not constitute independent corroboration.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <select
                    value={corroborateEvA}
                    onChange={(e) => setCorroborateEvA(e.target.value)}
                    className="bg-zinc-900 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 font-mono"
                  >
                    <option value="">Select Evidence Record A...</option>
                    {caseEvidence.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.id} ({e.sourceName || e.sourceId})
                      </option>
                    ))}
                  </select>

                  <select
                    value={corroborateEvB}
                    onChange={(e) => setCorroborateEvB(e.target.value)}
                    className="bg-zinc-900 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 font-mono"
                  >
                    <option value="">Select Evidence Record B...</option>
                    {caseEvidence.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.id} ({e.sourceName || e.sourceId})
                      </option>
                    ))}
                  </select>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCheckCorroboration}
                    disabled={!corroborateEvA || !corroborateEvB}
                    className="text-xs"
                  >
                    Check Independence
                  </Button>
                </div>
                {corroborationVerdict && (
                  <div className="p-3 rounded-xl bg-zinc-900 border border-white/10 text-xs font-mono text-zinc-200">
                    {corroborationVerdict}
                  </div>
                )}
              </div>

              {/* Evidence Grid */}
              {caseEvidence.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-zinc-950/40 border border-white/5 space-y-3 font-mono">
                  <ShieldCheck size={22} className="text-zinc-500 mx-auto" />
                  <div className="text-sm text-zinc-300">No evidence attached to this case dossier.</div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsAddEvidenceModalOpen(true)}
                    className="text-xs"
                  >
                    Attach Evidence Records
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {caseEvidence.map((item) => {
                    const classification = classifyEvidenceRecord(item);
                    const storageState = determineContentStorageState(item);

                    return (
                      <div
                        key={item.id}
                        className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 hover:border-emerald-500/30 transition-all flex flex-col justify-between space-y-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs text-emerald-400 font-bold">{item.id}</span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              {classification}
                            </span>
                          </div>

                          <div className="text-xs font-mono text-zinc-300 line-clamp-2">
                            {item.rawPayloadSummary}
                          </div>

                          <div className="space-y-1 text-[11px] font-mono text-zinc-400">
                            <div>Source: <span className="text-zinc-200">{item.sourceName || item.sourceId}</span></div>
                            <div>Storage: <span className="text-sky-300">{storageState}</span></div>
                            {item.eventTime && (
                              <div>Source Time: <span className="text-amber-300">{formatObservedDate(item.eventTime)}</span></div>
                            )}
                            <div>Observed: <span className="text-zinc-300">{formatObservedDate(item.capturedAt)}</span></div>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs font-mono">
                          <button
                            onClick={() => setInspectEvidenceItem(item)}
                            className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                          >
                            <Eye size={12} />
                            <span>Provenance</span>
                          </button>

                          <button
                            onClick={async () => {
                              const updated = removeEvidenceFromCase(activeCase, item.id);
                              await traceStore.saveCase(updated);
                            }}
                            className="text-zinc-500 hover:text-red-400"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CLAIMS LEDGER */}
          {activeTab === 'claims' && (
            <div className="space-y-6">
              <div className="p-3.5 rounded-2xl bg-sky-500/5 border border-sky-500/20 text-xs text-sky-300/90 flex items-start gap-3">
                <FileSearch size={16} className="text-sky-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold text-sky-300">Epistemic Rule:</span> A claim represents an investigator hypothesis or proposition. Claims without supporting evidence remain in <code>NEEDS_EVIDENCE</code>. Claims are never equated with absolute verified truth.
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-400">
                  {caseClaims.length} Claims documented in this case
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setIsNewClaimOpen(true)}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  <span>Draft Claim</span>
                </Button>
              </div>

              {caseClaims.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-zinc-950/40 border border-white/5 space-y-3 font-mono">
                  <FileSearch size={22} className="text-zinc-500 mx-auto" />
                  <div className="text-sm text-zinc-300">No claims ledger entries yet.</div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsNewClaimOpen(true)}
                    className="text-xs"
                  >
                    Draft First Proposition
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {caseClaims.map((claim) => (
                    <div
                      key={claim.id}
                      className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-purple-400 font-bold">{claim.id}</span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              claim.reviewStatus === 'SUPPORTED_BY_AVAILABLE_EVIDENCE'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : claim.reviewStatus === 'CONTESTED'
                                ? 'bg-red-500/10 text-red-400 border-red-500/30'
                                : claim.reviewStatus === 'INCONCLUSIVE'
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                : 'bg-zinc-800 text-zinc-400 border-white/10'
                            }`}
                          >
                            {claim.reviewStatus}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-white/5">
                            {claim.origin}
                          </span>
                        </div>

                        <button
                          onClick={async () => {
                            await traceStore.deleteClaim(claim.id);
                          }}
                          className="text-zinc-500 hover:text-red-400 text-xs font-mono"
                        >
                          Delete
                        </button>
                      </div>

                      <p className="text-sm font-semibold text-white font-mono">&ldquo;{claim.text}&rdquo;</p>

                      {claim.reviewerExplanation && (
                        <p className="text-xs text-zinc-400 italic">Note: {claim.reviewerExplanation}</p>
                      )}

                      {/* Evidence Citations */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/5 font-mono text-xs">
                        {/* Supporters */}
                        <div className="space-y-1.5">
                          <span className="text-emerald-400 font-bold text-[11px]">
                            Supporting Evidence ({claim.supportingEvidenceIds.length})
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {caseEvidence.map((ev) => {
                              const isLinked = claim.supportingEvidenceIds.includes(ev.id);
                              return (
                                <button
                                  key={ev.id}
                                  onClick={() => handleToggleClaimEvidence(claim, ev.id, 'supports')}
                                  className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                                    isLinked
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                      : 'bg-zinc-900 text-zinc-500 border-white/5 hover:text-zinc-300'
                                  }`}
                                >
                                  {isLinked ? '✓ ' : '+ '} {ev.id}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Contradictors */}
                        <div className="space-y-1.5">
                          <span className="text-red-400 font-bold text-[11px]">
                            Contradicting Evidence ({claim.contradictingEvidenceIds.length})
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {caseEvidence.map((ev) => {
                              const isLinked = claim.contradictingEvidenceIds.includes(ev.id);
                              return (
                                <button
                                  key={ev.id}
                                  onClick={() => handleToggleClaimEvidence(claim, ev.id, 'contradicts')}
                                  className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                                    isLinked
                                      ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                      : 'bg-zinc-900 text-zinc-500 border-white/5 hover:text-zinc-300'
                                  }`}
                                >
                                  {isLinked ? '✗ ' : '- '} {ev.id}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CONTRADICTIONS & CONFLICTS */}
          {activeTab === 'conflicts' && (
            <div className="space-y-6">
              <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-xs text-amber-300/90 flex items-start gap-3">
                <AlertTriangle size={16} className="text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold text-amber-300">Contradiction Axiom:</span> RETRACE never automatically chooses a winner based on recency or record count. Resolving a conflict records an investigator decision without destroying the underlying conflicting records.
                </div>
              </div>

              {caseConflicts.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-zinc-950/40 border border-white/5 space-y-3 font-mono">
                  <CheckCircle2 size={22} className="text-emerald-400 mx-auto" />
                  <div className="text-sm text-zinc-300">No contradictions detected across case trace objects.</div>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    All overlapping observations and historical records are in factual alignment.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {caseConflicts.map((conf) => (
                    <div
                      key={conf.id}
                      className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-4"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-amber-400 font-bold">
                            FIELD CONFLICT: {conf.field}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              conf.status === 'RESOLVED'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : conf.status === 'REVIEWED'
                                ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                                : 'bg-red-500/10 text-red-400 border-red-500/30'
                            }`}
                          >
                            {conf.status}
                          </span>
                        </div>

                        {/* Controls */}
                        <div className="flex items-center gap-2">
                          {conf.status !== 'RESOLVED' ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setResolvingConflict(conf);
                                setConflictResolutionNote(conf.resolutionNote || '');
                              }}
                              className="text-xs text-emerald-400 border-emerald-500/30"
                            >
                              Resolve Conflict
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleReopenConflict(conf)}
                              className="text-xs text-amber-400 border-amber-500/30"
                            >
                              Reopen
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Opposing Values Comparison Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                        {/* Source A */}
                        <div className="p-3 rounded-xl bg-zinc-900 border border-white/5 space-y-1">
                          <div className="text-[10px] text-zinc-500 uppercase">Source A: {conf.sourceA}</div>
                          <div className="text-white font-bold">{conf.valueA}</div>
                          {conf.timestampA && (
                            <div className="text-[10px] text-zinc-400">Timestamp: {formatObservedDate(conf.timestampA)}</div>
                          )}
                        </div>

                        {/* Source B */}
                        <div className="p-3 rounded-xl bg-zinc-900 border border-white/5 space-y-1">
                          <div className="text-[10px] text-zinc-500 uppercase">Source B: {conf.sourceB}</div>
                          <div className="text-white font-bold">{conf.valueB}</div>
                          {conf.timestampB && (
                            <div className="text-[10px] text-zinc-400">Timestamp: {formatObservedDate(conf.timestampB)}</div>
                          )}
                        </div>
                      </div>

                      <div className="text-xs text-zinc-400 font-mono">
                        {conf.explanation}
                      </div>

                      {conf.resolutionNote && (
                        <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs font-mono text-emerald-300">
                          <span className="font-bold">Investigator Resolution Note:</span> {conf.resolutionNote}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: COVERAGE & LIMITATIONS */}
          {activeTab === 'coverage' && coverageReport && (
            <div className="space-y-6">
              <div className="p-3.5 rounded-2xl bg-purple-500/5 border border-purple-500/20 text-xs text-purple-300/90 flex items-start gap-3">
                <Layers size={16} className="text-purple-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold text-purple-300">Coverage Principles:</span> {coverageReport.epistemicNotice}
                </div>
              </div>

              {/* Metric Indicators */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 font-mono">
                <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-1">
                  <div className="text-[10px] text-zinc-500">Relevant Evidence Records</div>
                  <div className="text-xl font-bold text-white">{coverageReport.relevantEvidenceCount}</div>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-1">
                  <div className="text-[10px] text-zinc-500">Distinct Sources</div>
                  <div className="text-xl font-bold text-sky-400">{coverageReport.distinctSourceCount}</div>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-1">
                  <div className="text-[10px] text-zinc-500">Active Contradictions</div>
                  <div className="text-xl font-bold text-amber-400">{coverageReport.openConflictCount}</div>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-1">
                  <div className="text-[10px] text-zinc-500">Corroboration Ratio</div>
                  <div className="text-xl font-bold text-emerald-400">
                    {(coverageReport.independentCorroborationRatio * 100).toFixed(0)}%
                  </div>
                </div>
              </div>

              {/* Timeline Boundaries */}
              <div className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3 font-mono text-xs">
                <h3 className="font-bold text-white uppercase text-xs tracking-wider">Historical Scope Boundaries</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-zinc-300">
                  <div>
                    <span className="text-zinc-500">Earliest Source Event:</span>{' '}
                    {coverageReport.earliestSourceTimestamp ? formatObservedDate(coverageReport.earliestSourceTimestamp) : 'Unavailable'}
                  </div>
                  <div>
                    <span className="text-zinc-500">Latest Source Event:</span>{' '}
                    {coverageReport.latestSourceTimestamp ? formatObservedDate(coverageReport.latestSourceTimestamp) : 'Unavailable'}
                  </div>
                  <div>
                    <span className="text-zinc-500">First Observed by RETRACE:</span>{' '}
                    {coverageReport.firstObservationTimestamp ? formatObservedDate(coverageReport.firstObservationTimestamp) : 'Unavailable'}
                  </div>
                  <div>
                    <span className="text-zinc-500">Last Observed by RETRACE:</span>{' '}
                    {coverageReport.lastObservationTimestamp ? formatObservedDate(coverageReport.lastObservationTimestamp) : 'Unavailable'}
                  </div>
                </div>
              </div>

              {/* Known Limitations */}
              <div className="p-5 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3 font-mono text-xs">
                <h3 className="font-bold text-white uppercase text-xs tracking-wider">Known Limitations & Caveats</h3>
                {coverageReport.knownLimitations.length === 0 ? (
                  <p className="text-zinc-500">No specific critical limitations identified in current evidence dossier.</p>
                ) : (
                  <ul className="space-y-1.5 list-disc list-inside text-amber-300/90">
                    {coverageReport.knownLimitations.map((lim, idx) => (
                      <li key={idx}>{lim}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: INVESTIGATION REPORT & EXPORT */}
          {activeTab === 'report' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white font-mono">Formal Investigation Report Preview</h3>
                  <p className="text-xs text-zinc-400">
                    Compiled dynamically according to 5-tier epistemic taxonomy.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleExportReport}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Download size={14} />
                  <span>Download JSON Report</span>
                </Button>
              </div>

              {/* 5-part Taxonomy Preview */}
              <div className="space-y-4 font-mono text-xs">
                {/* 1. Directly Observed */}
                <div className="p-4 rounded-xl bg-zinc-950 border border-emerald-500/20 space-y-2">
                  <h4 className="text-emerald-400 font-bold uppercase text-[11px]">
                    1. Directly Observed Information (Local Cryptographic Verification)
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-zinc-300">
                    {caseEvidence.map((e) => (
                      <li key={e.id}>
                        [{e.id}] Observed via {e.sourceName || e.sourceId} at {formatObservedDate(e.capturedAt)} (SHA-256: {e.sha256?.slice(0, 16) || 'none'}...)
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 2. Source-Reported */}
                <div className="p-4 rounded-xl bg-zinc-950 border border-sky-500/20 space-y-2">
                  <h4 className="text-sky-400 font-bold uppercase text-[11px]">
                    2. Source-Reported Information (External Revisions & Metadata)
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-zinc-300">
                    {caseEvidence.filter((e) => e.eventTime).map((e) => (
                      <li key={e.id}>
                        [{e.id}] Source asserts historical event occurred at {formatObservedDate(e.eventTime!)}.
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 3. User Assertions */}
                <div className="p-4 rounded-xl bg-zinc-950 border border-amber-500/20 space-y-2">
                  <h4 className="text-amber-400 font-bold uppercase text-[11px]">
                    3. User Assertions & Investigator Hypotheses
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-zinc-300">
                    {activeCase.notes && <li>Investigator Note: &ldquo;{activeCase.notes}&rdquo;</li>}
                    {caseClaims.filter((c) => c.origin === 'USER_AUTHORED').map((c) => (
                      <li key={c.id}>
                        Claim [{c.id}]: &ldquo;{c.text}&rdquo; (Review Status: {c.reviewStatus})
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 4. System-Derived Relationships */}
                <div className="p-4 rounded-xl bg-zinc-950 border border-purple-500/20 space-y-2">
                  <h4 className="text-purple-400 font-bold uppercase text-[11px]">
                    4. System-Derived Relationships & Conflicts
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-zinc-300">
                    {caseConflicts.map((c) => (
                      <li key={c.id}>
                        Conflict [{c.id}]: Field &lsquo;{c.field}&rsquo; reports &lsquo;{c.valueA}&rsquo; ({c.sourceA}) vs &lsquo;{c.valueB}&rsquo; ({c.sourceB}).
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 5. Unknown or Unavailable */}
                <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-700/40 space-y-2">
                  <h4 className="text-zinc-400 font-bold uppercase text-[11px]">
                    5. Unknown or Unavailable Information (Epistemic Disclaimers)
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-zinc-400">
                    <li>Full historical totality prior to earliest recorded event cannot be asserted.</li>
                    {coverageReport?.knownLimitations.map((lim, idx) => (
                      <li key={idx}>Limitation: {lim}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Disclaimer */}
              <div className="p-4 rounded-xl bg-zinc-900 border border-white/5 text-[11px] font-mono text-zinc-400">
                {REPORT_LEGAL_DISCLAIMER}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
         MODALS
         ========================================================================= */}

      {/* Modal: New Investigation Case */}
      <Modal
        isOpen={isNewCaseOpen}
        onClose={() => setIsNewCaseOpen(false)}
        title="Create Investigation Case"
      >
        <div className="space-y-4 font-mono text-xs">
          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Case Title *</label>
            <input
              type="text"
              placeholder="e.g. Investigation: RFC 7519 Provenance Verification"
              value={newCaseTitle}
              onChange={(e) => setNewCaseTitle(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Investigation Objective / Question</label>
            <input
              type="text"
              placeholder="e.g. Determine when the security token manifest was first published."
              value={newCaseObjective}
              onChange={(e) => setNewCaseObjective(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Initial Trace Objects to Link</label>
            <select
              multiple
              value={newCaseSelectedTraces}
              onChange={(e) => {
                const selected = Array.from(e.target.selectedOptions, (op) => op.value);
                setNewCaseSelectedTraces(selected);
              }}
              className="w-full bg-zinc-900 border border-white/10 rounded-xl p-2 text-white focus:outline-none focus:border-purple-500/50 h-28"
            >
              {allTraces.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName || t.name} ({t.id})
                </option>
              ))}
            </select>
            <span className="text-[10px] text-zinc-500">Hold Ctrl / Cmd to select multiple traces.</span>
          </div>

          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Initial Notes</label>
            <textarea
              rows={3}
              placeholder="Preliminary notes or hypotheses..."
              value={newCaseNotes}
              onChange={(e) => setNewCaseNotes(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-xl p-2 text-white focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsNewCaseOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateCase}
              disabled={!newCaseTitle.trim()}
            >
              Create Case Dossier
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Add Evidence from Vault */}
      <Modal
        isOpen={isAddEvidenceModalOpen}
        onClose={() => setIsAddEvidenceModalOpen(false)}
        title="Add Evidence to Investigation Case"
      >
        <div className="space-y-4 font-mono text-xs">
          <p className="text-zinc-400">Select evidence records from your local vault to attach:</p>
          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {allEvidence
              .filter((e) => !activeCase?.selectedEvidenceIds.includes(e.id))
              .map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-xl bg-zinc-900 border border-white/5 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-white">{ev.id}</div>
                    <div className="text-[10px] text-zinc-400 truncate max-w-xs">{ev.rawPayloadSummary}</div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      if (!activeCase) return;
                      const updated = addEvidenceToCase(activeCase, ev.id);
                      await traceStore.saveCase(updated);
                    }}
                    className="text-xs"
                  >
                    Attach
                  </Button>
                </div>
              ))}
          </div>
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => setIsAddEvidenceModalOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Create Proposition / Claim */}
      <Modal
        isOpen={isNewClaimOpen}
        onClose={() => setIsNewClaimOpen(false)}
        title="Draft Investigation Claim"
      >
        <div className="space-y-4 font-mono text-xs">
          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Claim Proposition *</label>
            <textarea
              rows={3}
              placeholder="e.g. The document was modified by user Bob prior to June 2026."
              value={newClaimText}
              onChange={(e) => setNewClaimText(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Reviewer Explanation</label>
            <input
              type="text"
              placeholder="Rationale or derivation context..."
              value={newClaimExplanation}
              onChange={(e) => setNewClaimExplanation(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-xl p-2 text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsNewClaimOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateClaim}
              disabled={!newClaimText.trim()}
            >
              Record Claim
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Resolve Conflict */}
      <Modal
        isOpen={Boolean(resolvingConflict)}
        onClose={() => setResolvingConflict(null)}
        title="Resolve Source Contradiction"
      >
        {resolvingConflict && (
          <div className="space-y-4 font-mono text-xs">
            <div className="p-3 rounded-xl bg-zinc-900 border border-white/5 space-y-1">
              <span className="text-[10px] text-zinc-400">Field: {resolvingConflict.field}</span>
              <div className="text-white font-bold">
                &lsquo;{resolvingConflict.valueA}&rsquo; ({resolvingConflict.sourceA}) vs &lsquo;{resolvingConflict.valueB}&rsquo; ({resolvingConflict.sourceB})
              </div>
            </div>

            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Resolution Explanation Rationale *</label>
              <textarea
                rows={3}
                placeholder="Explain why this value is considered accurate or how the discrepancy is accounted for..."
                value={conflictResolutionNote}
                onChange={(e) => setConflictResolutionNote(e.target.value)}
                className="w-full bg-zinc-900 border border-white/10 rounded-xl p-2 text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-[10px] text-amber-300">
              Note: This resolution represents your documented conclusion. The original conflicting observation is never deleted.
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setResolvingConflict(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleResolveConflict}
                disabled={!conflictResolutionNote.trim()}
              >
                Confirm Resolution
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Inspect Evidence Provenance */}
      <Modal
        isOpen={Boolean(inspectEvidenceItem)}
        onClose={() => setInspectEvidenceItem(null)}
        title="Evidence Provenance Dossier"
      >
        {inspectEvidenceItem && (
          <div className="space-y-4 font-mono text-xs">
            <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-[11px] text-amber-300 flex items-start gap-2.5">
              <Lock size={14} className="text-amber-400 mt-0.5 shrink-0" />
              <div>
                <span className="font-bold">Axiom:</span> {SHA256_INTEGRITY_DISCLAIMER}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-zinc-300">
              <div><span className="text-zinc-500">Evidence ID:</span> {inspectEvidenceItem.id}</div>
              <div><span className="text-zinc-500">Source:</span> {inspectEvidenceItem.sourceName || inspectEvidenceItem.sourceId}</div>
              <div><span className="text-zinc-500">Captured At:</span> {formatObservedDate(inspectEvidenceItem.capturedAt)}</div>
              <div><span className="text-zinc-500">Source Event:</span> {inspectEvidenceItem.eventTime ? formatObservedDate(inspectEvidenceItem.eventTime) : 'Unavailable'}</div>
              <div><span className="text-zinc-500">Classification:</span> {classifyEvidenceRecord(inspectEvidenceItem)}</div>
              <div><span className="text-zinc-500">Storage State:</span> {determineContentStorageState(inspectEvidenceItem)}</div>
            </div>

            {inspectEvidenceItem.sha256 && (
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                <span className="text-[10px] text-zinc-500">SHA-256 DIGEST:</span>
                <div className="text-emerald-400 text-[11px] truncate select-all">{inspectEvidenceItem.sha256}</div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setInspectEvidenceItem(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Import Report */}
      <Modal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setImportJsonText('');
          setImportValidationResult(null);
        }}
        title="Import Investigation Report"
      >
        <div className="space-y-4 font-mono text-xs">
          <p className="text-zinc-400">
            Paste exported investigation report JSON. Reports are strictly validated against the <code>retrace-investigation-report-v1</code> schema and will not overwrite existing records.
          </p>

          <textarea
            rows={8}
            placeholder="Paste JSON here..."
            value={importJsonText}
            onChange={(e) => {
              const text = e.target.value;
              setImportJsonText(text);
              if (text.trim()) {
                setImportValidationResult(validateImportedReport(text));
              } else {
                setImportValidationResult(null);
              }
            }}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500/50"
          />

          {importValidationResult && (
            <div
              className={`p-3 rounded-xl border ${
                importValidationResult.valid
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {importValidationResult.valid ? (
                <div>✓ Report schema validated: &lsquo;{importValidationResult.report?.case.title}&rsquo;</div>
              ) : (
                <div>
                  <div className="font-bold">Validation Failed:</div>
                  <ul className="list-disc list-inside">
                    {importValidationResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setIsImportModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleImportReportSubmit}
              disabled={!importValidationResult || !importValidationResult.valid}
            >
              Confirm Import
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function InvestigationsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="text-center font-mono text-xs text-zinc-500">
            Loading investigation workspace...
          </div>
        </div>
      }
    >
      <InvestigationsWorkspaceContent />
    </Suspense>
  );
}
