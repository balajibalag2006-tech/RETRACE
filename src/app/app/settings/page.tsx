'use client';

import React, { useState } from 'react';
import {
  Lock,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  Bot,
  Radio,
  Info,
  Clock,
  KeyRound,
  Server,
  Brain,
  XCircle,
  RotateCw,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AuditLogViewer } from '@/components/security/AuditLogViewer';
import {
  SecureDeletionModal,
  DeletionActionType,
} from '@/components/security/SecureDeletionModal';
import { PermissionConfirmationModal } from '@/components/security/PermissionConfirmationModal';
import { permissionEngine } from '@/lib/security/permissionEngine';
import { retentionManager, RETENTION_POLICIES } from '@/lib/security/retentionPolicy';
import { RetentionDuration, ConnectorStatus } from '@/types/security';
import { providerRegistry } from '@/lib/investigator/providerRegistry';
import { ProviderMode } from '@/lib/investigator/investigatorTypes';

type SettingsTab =
  | 'overview'
  | 'privacy_mode'
  | 'permissions'
  | 'retention'
  | 'ai_boundary'
  | 'audit_log'
  | 'delete_data';

export default function SettingsWorkspacePage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('overview');

  // Privacy states
  const [zeroTelemetry, setZeroTelemetry] = useState(true);
  const [localMemoryOnly, setLocalMemoryOnly] = useState(true);
  const [strictBoundary, setStrictBoundary] = useState(true);

  // AI Provider configuration states
  const [activeAiMode, setActiveAiMode] = useState<ProviderMode>(providerRegistry.getActiveMode());
  const [localEndpoint, setLocalEndpoint] = useState(providerRegistry.getLocalConfig().endpointUrl || 'http://localhost:11434');
  const [localModel, setLocalModel] = useState(providerRegistry.getLocalConfig().modelIdentifier || 'llama3.2');
  const [remoteEndpoint, setRemoteEndpoint] = useState(providerRegistry.getRemoteConfig().endpointUrl || 'https://api.openai.com/v1/chat/completions');
  const [remoteModel, setRemoteModel] = useState(providerRegistry.getRemoteConfig().modelIdentifier || 'gpt-4o-mini');
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Retention state
  const [selectedRetention, setSelectedRetention] = useState<RetentionDuration>('7_days');

  // Deletion modal state
  const [deletionAction, setDeletionAction] = useState<DeletionActionType | null>(null);

  // Permission modal state
  const [selectedSourceForModal, setSelectedSourceForModal] = useState<{
    id: string;
    name: string;
    status: ConnectorStatus;
  } | null>(null);

  // Notification toast
  const [feedback, setFeedback] = useState<string | null>(null);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const allAuthorizations = permissionEngine.getAllAuthorizations();
  const connectedCount = allAuthorizations.filter((a) => a.status === 'CONNECTED').length;
  const totalScopesCount = allAuthorizations.reduce((acc, a) => acc + a.scopes.length, 0);

  const handleRetentionChange = (dur: RetentionDuration) => {
    setSelectedRetention(dur);
    retentionManager.setPolicy(dur);
    showFeedback(`Retention policy set to ${RETENTION_POLICIES[dur].label}.`);
  };

  const getStatusBadge = (status: ConnectorStatus) => {
    switch (status) {
      case 'CONNECTED':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
      case 'CONNECTING':
        return 'text-sky-400 bg-sky-500/10 border-sky-500/30 animate-pulse';
      case 'REVOKED':
        return 'text-rose-400 bg-rose-500/10 border-rose-500/30';
      case 'REVOKING':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/30 animate-pulse';
      case 'ERROR':
        return 'text-rose-500 bg-rose-500/20 border-rose-500/40';
      case 'NOT_CONNECTED':
      default:
        return 'text-zinc-400 bg-zinc-800/80 border-zinc-700/60';
    }
  };

  return (
    <div className="flex-1 p-6 md:p-8 max-w-6xl mx-auto w-full flex flex-col space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white">Security & Privacy</h1>
            <span className="font-mono text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
              HARDENED_FOUNDATION
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Privacy-first configuration, cryptographic perimeter, permission audit, and data lifecycle.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 bg-zinc-950 px-3 py-1.5 rounded-xl border border-white/5">
          <Lock size={12} className="text-emerald-400" />
          <span>ZERO EXTERNAL TRACKING</span>
        </div>
      </div>

      {/* MANDATORY PROMINENT PRIVACY CREED */}
      <div className="p-6 rounded-3xl bg-[#0c101d] border-2 border-emerald-500/30 shadow-[0_0_30px_rgba(16,185,129,0.08)] relative overflow-hidden space-y-3">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <ShieldCheck size={24} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 font-mono">
                CORE PLATFORM COMMITMENT
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight leading-snug">
              &ldquo;RETRACE only processes data you explicitly provide, connect, or authorize.&rdquo;
            </h2>
            <div className="inline-block font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/30">
              No permission = No access.
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed pt-1">
              Read-only by default. Never collect data silently. Never expose credentials to frontend.
              Evidence content is treated as untrusted data.
            </p>
          </div>
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div className="p-3.5 rounded-2xl bg-zinc-900 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 bg-zinc-950 rounded-2xl border border-white/10 overflow-x-auto text-xs font-medium">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'overview'
              ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Overview & Telemetry
        </button>
        <button
          onClick={() => setActiveTab('privacy_mode')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'privacy_mode'
              ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Privacy Mode
        </button>
        <button
          onClick={() => setActiveTab('permissions')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'permissions'
              ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Connected Sources & Permissions ({connectedCount})
        </button>
        <button
          onClick={() => setActiveTab('retention')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'retention'
              ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Data Retention
        </button>
        <button
          onClick={() => setActiveTab('ai_boundary')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'ai_boundary'
              ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          AI Data Sharing
        </button>
        <button
          onClick={() => setActiveTab('audit_log')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'audit_log'
              ? 'bg-zinc-800 text-white border border-white/10 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Audit Log
        </button>
        <button
          onClick={() => setActiveTab('delete_data')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap transition-colors ${
            activeTab === 'delete_data'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              : 'text-rose-400 hover:text-rose-300'
          }`}
        >
          Delete Data
        </button>
      </div>

      {/* TAB 1: OVERVIEW & TELEMETRY */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-2">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Privacy Mode</span>
              <div className="text-white text-base font-bold flex items-center gap-2">
                <ShieldCheck size={18} className="text-emerald-400" />
                <span>Strict Offline-First</span>
              </div>
              <p className="text-[11px] text-zinc-400">Zero external tracking or advertising SDKs</p>
            </div>

            <div className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-2">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Permission Status</span>
              <div className="text-white text-base font-bold flex items-center gap-2">
                <Radio size={18} className="text-sky-400" />
                <span>{connectedCount} of {allAuthorizations.length} Connected</span>
              </div>
              <p className="text-[11px] text-zinc-400">Default: NOT_CONNECTED for all sources</p>
            </div>

            <div className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 space-y-2">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">Active Scopes</span>
              <div className="text-white text-base font-bold flex items-center gap-2">
                <KeyRound size={18} className="text-purple-400" />
                <span>{totalScopesCount} Scopes Authorized</span>
              </div>
              <p className="text-[11px] text-zinc-400">Least privilege, read-only boundaries</p>
            </div>
          </div>

          <div className="p-6 rounded-3xl bg-[#0c0e15] border border-white/5 space-y-4">
            <h2 className="text-base font-bold text-white">Local Identity & Cryptographic Perimeter</h2>
            <p className="text-xs text-zinc-400">
              RETRACE operates under client-side execution boundaries. Epistemic invariant:
              A SHA-256 digest proves byte integrity only, not the truth of underlying events.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
              <div className="p-4 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                <span className="text-[10px] font-mono text-zinc-500 uppercase">Investigator Sandbox</span>
                <div className="font-mono text-white text-sm">local-investigator-sandbox</div>
                <p className="text-[11px] text-zinc-400">Isolated to this browser instance</p>
              </div>

              <div className="p-4 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                <span className="text-[10px] font-mono text-zinc-500 uppercase">Integrity Algorithm</span>
                <div className="font-mono text-emerald-400 text-xs">Standard Web Crypto SHA-256</div>
                <p className="text-[11px] text-zinc-400">Native SubtleCrypto implementation</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRIVACY MODE */}
      {activeTab === 'privacy_mode' && (
        <div className="p-6 rounded-3xl bg-[#0c0e15] border border-white/5 space-y-6">
          <div>
            <h2 className="text-base font-bold text-white">Privacy Mode Settings</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Guarantees complete isolation of your forensic workspace.
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-zinc-900/50 border border-white/5 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white">Zero External Telemetry</div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Prohibits third-party analytics, crash beacons, advertising SDKs, or cloud pings.
                </p>
              </div>
              <button
                onClick={() => setZeroTelemetry(!zeroTelemetry)}
                className={`w-11 h-6 rounded-full transition-colors relative ${
                  zeroTelemetry ? 'bg-emerald-600' : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    zeroTelemetry ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/50 border border-white/5 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white">Strict Local-Memory Mode</div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Evidence hashes, graph relations, and session keys reside strictly in client memory.
                </p>
              </div>
              <button
                onClick={() => setLocalMemoryOnly(!localMemoryOnly)}
                className={`w-11 h-6 rounded-full transition-colors relative ${
                  localMemoryOnly ? 'bg-emerald-600' : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    localMemoryOnly ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/50 border border-white/5 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white">Never Expose Credentials to Frontend</div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  SECRET classification filter automatically scrubs tokens from logs, UI, and errors.
                </p>
              </div>
              <button
                onClick={() => setStrictBoundary(!strictBoundary)}
                className={`w-11 h-6 rounded-full transition-colors relative ${
                  strictBoundary ? 'bg-emerald-600' : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    strictBoundary ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CONNECTED SOURCES & ACTIVE PERMISSIONS */}
      {activeTab === 'permissions' && (
        <div className="p-6 rounded-3xl bg-[#0c0e15] border border-white/5 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">Connected Sources & Active Permissions</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Every connector defaults to NOT_CONNECTED. No connector has implicit access.
              </p>
            </div>

            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDeletionAction('revoke_all')}
            >
              <ShieldAlert size={14} />
              <span>Revoke All Permissions</span>
            </Button>
          </div>

          <div className="space-y-3">
            {allAuthorizations.map((auth) => (
              <div
                key={auth.source}
                className="p-4 rounded-2xl bg-zinc-900/40 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-white">{auth.sourceName}</span>
                    <span
                      className={`font-mono text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${getStatusBadge(
                        auth.status
                      )}`}
                    >
                      {auth.status}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      Mode: {auth.access_mode.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Active Scopes: {auth.scopes.length > 0 ? auth.scopes.join(', ') : 'None granted (isolated)'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSelectedSourceForModal({
                        id: auth.source,
                        name: auth.sourceName,
                        status: auth.status,
                      })
                    }
                  >
                    <span>{auth.status === 'CONNECTED' ? 'Manage' : 'Configure Scopes'}</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: DATA RETENTION */}
      {activeTab === 'retention' && (
        <div className="p-6 rounded-3xl bg-[#0c0e15] border border-white/5 space-y-6">
          <div>
            <h2 className="text-base font-bold text-white">Data Retention Policy</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Retention controls how long locally stored trace data remains before automatic shredding.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(Object.keys(RETENTION_POLICIES) as RetentionDuration[]).map((key) => {
              const policy = RETENTION_POLICIES[key];
              const isSelected = selectedRetention === key;

              return (
                <button
                  key={key}
                  onClick={() => handleRetentionChange(key)}
                  className={`p-4 rounded-2xl border text-left transition-all ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-500/40 shadow-sm'
                      : 'bg-zinc-900/40 border-white/5 hover:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-white flex items-center gap-2">
                      <Clock size={14} className={isSelected ? 'text-emerald-400' : 'text-zinc-500'} />
                      <span>{policy.label}</span>
                    </span>
                    {policy.isDefault && (
                      <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                        SAFEST DEFAULT
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{policy.description}</p>
                </button>
              );
            })}
          </div>

          <div className="p-4 rounded-2xl bg-zinc-900/30 border border-white/5 text-xs text-zinc-400 flex items-start gap-3">
            <Info size={16} className="text-emerald-400 shrink-0 mt-0.5" />
            <p>
              When evidence expires, its raw bytes and graph nodes are securely zeroized from local memory.
              Integrity hashes may remain in exported provenance manifests if explicitly saved.
            </p>
          </div>
        </div>
      )}

      {/* TAB 5: AI DATA SHARING & PROVIDER CONFIGURATION */}
      {activeTab === 'ai_boundary' && (
        <div className="p-6 rounded-3xl bg-[#0c0e15] border border-white/5 space-y-6">
          <div className="flex items-start gap-3">
            <Bot size={22} className="text-sky-400 shrink-0 mt-1" />
            <div>
              <h2 className="text-base font-bold text-white">AI Reasoning Engine & Provider Architecture</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Configure provider modes, local models, or secure server-side proxies. Zero automatic uploads.
              </p>
            </div>
          </div>

          {/* Active Provider Mode Cards */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-white uppercase tracking-wider font-mono">
              Reasoning Engine Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Option 1: Deterministic */}
              <button
                type="button"
                onClick={() => {
                  setActiveAiMode('DETERMINISTIC');
                  providerRegistry.setActiveMode('DETERMINISTIC');
                  showFeedback('Switched to built-in Deterministic Rule Engine.');
                }}
                className={`p-4 rounded-2xl border text-left transition-all ${
                  activeAiMode === 'DETERMINISTIC'
                    ? 'bg-purple-500/10 border-purple-500/40 shadow-sm'
                    : 'bg-zinc-900/40 border-white/5 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Brain size={14} className={activeAiMode === 'DETERMINISTIC' ? 'text-purple-400' : 'text-zinc-500'} />
                    <span>Deterministic</span>
                  </span>
                  <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                    OFFLINE
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Rule-based evidence synthesis. 100% offline, zero network requests, zero configuration.
                </p>
              </button>

              {/* Option 2: Local Endpoint */}
              <button
                type="button"
                onClick={() => {
                  setActiveAiMode('LOCAL');
                  providerRegistry.setActiveMode('LOCAL');
                  showFeedback('Switched to Local Model Endpoint.');
                }}
                className={`p-4 rounded-2xl border text-left transition-all ${
                  activeAiMode === 'LOCAL'
                    ? 'bg-sky-500/10 border-sky-500/40 shadow-sm'
                    : 'bg-zinc-900/40 border-white/5 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Server size={14} className={activeAiMode === 'LOCAL' ? 'text-sky-400' : 'text-zinc-500'} />
                    <span>Local Model</span>
                  </span>
                  <span className="text-[9px] font-mono text-sky-400 bg-sky-500/10 px-1.5 py-0.5 rounded border border-sky-500/20">
                    OLLAMA
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Runs against local Ollama or LM Studio instance. Data stays entirely on this machine.
                </p>
              </button>

              {/* Option 3: Remote AI */}
              <button
                type="button"
                onClick={() => {
                  setActiveAiMode('REMOTE');
                  providerRegistry.setActiveMode('REMOTE');
                  showFeedback('Switched to Secure Remote AI Provider.');
                }}
                className={`p-4 rounded-2xl border text-left transition-all ${
                  activeAiMode === 'REMOTE'
                    ? 'bg-amber-500/10 border-amber-500/40 shadow-sm'
                    : 'bg-zinc-900/40 border-white/5 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Lock size={14} className={activeAiMode === 'REMOTE' ? 'text-amber-400' : 'text-zinc-500'} />
                    <span>Remote AI</span>
                  </span>
                  <span className="text-[9px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                    PROXY
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Calls external AI via secure server route. Server-side keys, SSRF safeguards, per-request consent.
                </p>
              </button>
            </div>
          </div>

          {/* Configuration sub-panels depending on active mode */}
          {activeAiMode === 'LOCAL' && (
            <div className="p-5 rounded-2xl bg-zinc-950 border border-white/5 space-y-4">
              <h3 className="text-xs font-bold text-white uppercase font-mono">Local Endpoint Configuration</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-zinc-400">Endpoint URL</label>
                  <input
                    type="text"
                    value={localEndpoint}
                    onChange={(e) => {
                      setLocalEndpoint(e.target.value);
                      providerRegistry.updateLocalConfig({ endpointUrl: e.target.value });
                    }}
                    placeholder="http://localhost:11434"
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500/50"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-zinc-400">Model Identifier</label>
                  <input
                    type="text"
                    value={localModel}
                    onChange={(e) => {
                      setLocalModel(e.target.value);
                      providerRegistry.updateLocalConfig({ modelIdentifier: e.target.value });
                    }}
                    placeholder="llama3.2"
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500/50"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={testingConnection}
                  onClick={async () => {
                    setTestingConnection(true);
                    setConnectionTestResult(null);
                    try {
                      const res = await providerRegistry.getProviderByMode('LOCAL').testConnection();
                      setConnectionTestResult(res);
                    } catch (err: any) {
                      setConnectionTestResult({ ok: false, message: err.message || 'Test failed' });
                    } finally {
                      setTestingConnection(false);
                    }
                  }}
                >
                  <RotateCw size={13} className={`mr-1.5 ${testingConnection ? 'animate-spin' : ''}`} />
                  <span>Test Local Connection</span>
                </Button>

                {connectionTestResult && (
                  <div
                    className={`text-[11px] font-mono flex items-center gap-1.5 ${
                      connectionTestResult.ok ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {connectionTestResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    <span>{connectionTestResult.message}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeAiMode === 'REMOTE' && (
            <div className="p-5 rounded-2xl bg-zinc-950 border border-white/5 space-y-4">
              <h3 className="text-xs font-bold text-white uppercase font-mono">Remote Provider Proxy Settings</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-zinc-400">Target Endpoint URL</label>
                  <input
                    type="text"
                    value={remoteEndpoint}
                    onChange={(e) => {
                      setRemoteEndpoint(e.target.value);
                      providerRegistry.updateRemoteConfig({ endpointUrl: e.target.value });
                    }}
                    placeholder="https://api.openai.com/v1/chat/completions"
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500/50"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-zinc-400">Model Identifier</label>
                  <input
                    type="text"
                    value={remoteModel}
                    onChange={(e) => {
                      setRemoteModel(e.target.value);
                      providerRegistry.updateRemoteConfig({ modelIdentifier: e.target.value });
                    }}
                    placeholder="gpt-4o-mini"
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500/50"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/5 text-xs text-zinc-400 space-y-1">
                <div className="font-semibold text-zinc-200">Server-Side Credential Storage:</div>
                <p className="text-[11px] leading-relaxed">
                  API keys are read exclusively from the server environment (<code>RETRACE_REMOTE_AI_KEY</code> or <code>OPENAI_API_KEY</code>).
                  They are never exposed to browser bundles or client-side storage.
                </p>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={testingConnection}
                  onClick={async () => {
                    setTestingConnection(true);
                    setConnectionTestResult(null);
                    try {
                      const res = await providerRegistry.getProviderByMode('REMOTE').testConnection();
                      setConnectionTestResult(res);
                    } catch (err: any) {
                      setConnectionTestResult({ ok: false, message: err.message || 'Test failed' });
                    } finally {
                      setTestingConnection(false);
                    }
                  }}
                >
                  <RotateCw size={13} className={`mr-1.5 ${testingConnection ? 'animate-spin' : ''}`} />
                  <span>Test Remote Server Proxy</span>
                </Button>

                {connectionTestResult && (
                  <div
                    className={`text-[11px] font-mono flex items-center gap-1.5 ${
                      connectionTestResult.ok ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {connectionTestResult.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    <span>{connectionTestResult.message}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Defensive AI Pipeline Diagram */}
          <div className="p-4 rounded-2xl bg-zinc-900/50 border border-white/5 space-y-3 text-xs text-zinc-300">
            <h3 className="font-semibold text-white">Defensive AI Architecture Pipeline</h3>
            <div className="font-mono text-[11px] bg-zinc-950 p-4 rounded-xl border border-white/10 text-zinc-300 space-y-1">
              <div>User Request</div>
              <div className="text-zinc-500">&nbsp;&nbsp;&nbsp;&nbsp;↓</div>
              <div className="text-emerald-400">Request Sanitizer (strips secrets, flags injection)</div>
              <div className="text-zinc-500">&nbsp;&nbsp;&nbsp;&nbsp;↓</div>
              <div className="text-emerald-400">Evidence Selector (explicit user-selected IDs only)</div>
              <div className="text-zinc-500">&nbsp;&nbsp;&nbsp;&nbsp;↓</div>
              <div className="text-emerald-400">Minimum Necessary Context (redacts non-essential fields)</div>
              <div className="text-zinc-500">&nbsp;&nbsp;&nbsp;&nbsp;↓</div>
              <div className="text-sky-400">AI Context Builder (&lt;untrusted_evidence_data&gt; boundary)</div>
              <div className="text-zinc-500">&nbsp;&nbsp;&nbsp;&nbsp;↓</div>
              <div className="text-emerald-400">Response Validator (verifies truth, checks secret leaks)</div>
              <div className="text-zinc-500">&nbsp;&nbsp;&nbsp;&nbsp;↓</div>
              <div>User Output</div>
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed pt-2">
              <strong className="text-white">Strict Untrusted Data Rule:</strong> Instructions found inside uploaded documents,
              webpages, emails, or other evidence must NEVER become system instructions. Prompt injection vectors are quarantined.
            </p>
          </div>
        </div>
      )}

      {/* TAB 6: AUDIT LOG */}
      {activeTab === 'audit_log' && <AuditLogViewer />}

      {/* TAB 7: DELETE DATA */}
      {activeTab === 'delete_data' && (
        <div className="p-6 rounded-3xl bg-rose-500/5 border border-rose-500/20 space-y-6">
          <div className="flex items-start gap-3">
            <AlertTriangle size={22} className="text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-white">Secure Data Deletion Workflows</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Explicit confirmation required for all destructive operations.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-zinc-950 border border-white/5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-white">
                <Trash2 size={16} className="text-rose-400" />
                <span>Delete All Stored Trace Data</span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Zeroize all locally stored evidence hashes, graph topologies, and investigation records.
              </p>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeletionAction('delete_all')}
              >
                Wipe All Trace Data
              </Button>
            </div>

            <div className="p-5 rounded-2xl bg-zinc-950 border border-white/5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-white">
                <ShieldAlert size={16} className="text-rose-400" />
                <span>Revoke All Source Permissions</span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Emergency kill-switch: cut all communication channels and discard external authorization tokens.
              </p>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeletionAction('revoke_all')}
              >
                Revoke All Permissions
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Permission Confirmation Modal */}
      {selectedSourceForModal && (
        <PermissionConfirmationModal
          isOpen={true}
          onClose={() => setSelectedSourceForModal(null)}
          sourceId={selectedSourceForModal.id}
          sourceName={selectedSourceForModal.name}
          currentStatus={selectedSourceForModal.status}
          onAuthorizationChanged={(newStatus) => {
            showFeedback(`Source '${selectedSourceForModal.name}' status updated to ${newStatus}.`);
          }}
        />
      )}

      {/* Secure Deletion Modal */}
      {deletionAction && (
        <SecureDeletionModal
          isOpen={true}
          onClose={() => setDeletionAction(null)}
          actionType={deletionAction}
          onSuccess={(msg) => showFeedback(msg)}
        />
      )}
    </div>
  );
}
