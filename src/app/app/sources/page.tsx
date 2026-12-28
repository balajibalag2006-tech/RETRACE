'use client';

import React, { useState } from 'react';
import {
  Lock,
  CheckCircle2,
  BookOpen,
  GitBranch,
  HardDrive,
  Globe,
  Network,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PermissionConfirmationModal } from '@/components/security/PermissionConfirmationModal';
import { AddTraceModal, TraceSourceTab } from '@/components/modals/AddTraceModal';
import { permissionEngine } from '@/lib/security/permissionEngine';
import { INITIAL_SOURCES } from '@/lib/constants';
import { ConnectorStatus } from '@/types/security';
import { connectorRegistry } from '@/lib/connectors';

// Ensure all connectors are registered
import '@/lib/connectors';

export default function SourcesWorkspacePage() {
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);
  const [modalInitialSource, setModalInitialSource] = useState<TraceSourceTab>('file');

  const [sourcesState, setSourcesState] = useState(() =>
    INITIAL_SOURCES.map((s) => ({
      ...s,
      status: permissionEngine.getAuthorization(s.id).status,
    }))
  );

  const [selectedSourceForModal, setSelectedSourceForModal] = useState<{
    id: string;
    name: string;
    status: ConnectorStatus;
  } | null>(null);

  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4000);
  };

  const handleOpenAddTrace = (sourceTab: TraceSourceTab) => {
    setModalInitialSource(sourceTab);
    setIsAddTraceOpen(true);
  };

  const handleStatusChange = (sourceId: string, newStatus: ConnectorStatus) => {
    setSourcesState((prev) =>
      prev.map((s) => (s.id === sourceId ? { ...s, status: newStatus } : s))
    );
    showNotification(
      newStatus === 'CONNECTED'
        ? 'Access Granted: Connector authorized with explicit read-only scopes.'
        : 'Access Revoked: Communication channels severed and authorization reset.'
    );
  };

  // Registered connectors from the registry
  const registeredConnectors = connectorRegistry.listConnectors();

  // Future planned sources from INITIAL_SOURCES that are not yet full connectors
  const plannedSources = sourcesState.filter((s) => s.id === 'src-gdrive');

  return (
    <div className="flex-1 p-6 md:p-8 max-w-6xl mx-auto w-full flex flex-col space-y-6 animate-in fade-in duration-300">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white">Source Catalog & Connectors</h1>
            <span className="font-mono text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
              MULTI_SOURCE_V1
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Audit capabilities, inspect permission scopes, and enforce ingestion boundaries across all connectors.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 bg-zinc-950 px-3 py-1.5 rounded-xl border border-white/5">
          <Lock size={12} className="text-emerald-400" />
          <span>Active Connectors: {registeredConnectors.length} Real Registered</span>
        </div>
      </div>

      {/* PROMINENT PRIVACY MESSAGE MANDATED BY PRODUCT RULES */}
      <div className="p-6 rounded-3xl bg-[#0c0f18] border-2 border-emerald-500/30 shadow-[0_0_30px_rgba(16,185,129,0.08)] relative overflow-hidden space-y-3">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Lock size={22} />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold uppercase tracking-wider text-emerald-300 font-mono">
                NON-NEGOTIABLE PRIVACY MANDATE
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight leading-snug">
              RETRACE only processes data from sources you explicitly provide, connect, or authorize.
            </h2>
            <div className="inline-block font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/30">
              No permission = No access.
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed pt-1">
              Zero autonomous crawling. Zero passive network sniffing. Zero background syncing without explicit, granular consent tokens stored in your local session.
            </p>
          </div>
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {notification && (
        <div className="p-4 rounded-2xl bg-zinc-900 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-3 animate-in fade-in">
          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* REAL ACTIVE CONNECTORS CATALOG */}
      <div className="space-y-4">
        <div className="flex items-center justify-between text-xs font-mono text-zinc-400 px-1">
          <span>ACTIVE CONNECTOR REGISTRY (SECTION 17)</span>
          <span className="text-emerald-400">UNIFIED CONTRACT</span>
        </div>

        <div className="grid grid-cols-1 gap-5">
          {registeredConnectors.map((connector) => {
            const isWiki = connector.id === 'wikipedia_public';
            const isGitHub = connector.id === 'github_public';
            const isWeb = connector.id === 'public_web';

            const statusLabel = isWeb ? 'LIMITED' : 'AVAILABLE';
            const sourceId = isWiki ? 'src-wikipedia' : isGitHub ? 'src-github' : 'src-public-web';
            const auth = permissionEngine.getAuthorization(sourceId);
            const isConnected = auth.status === 'CONNECTED';

            return (
              <div
                key={connector.id}
                className={`p-6 sm:p-7 rounded-3xl bg-gradient-to-br from-[#0c0f18] to-[#07090f] border-2 transition-all flex flex-col md:flex-row md:items-start justify-between gap-6 ${
                  isWiki
                    ? 'border-sky-500/30 hover:border-sky-500/50'
                    : isGitHub
                    ? 'border-purple-500/30 hover:border-purple-500/50'
                    : 'border-amber-500/30 hover:border-amber-500/50'
                }`}
              >
                {/* Left: Icon & Full Connector Specification */}
                <div className="flex items-start gap-4 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 mt-0.5 ${
                      isWiki
                        ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                        : isGitHub
                        ? 'bg-purple-500/10 border-purple-500/30 text-purple-400'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                    }`}
                  >
                    {isWiki && <BookOpen size={24} />}
                    {isGitHub && <GitBranch size={24} />}
                    {isWeb && <Network size={24} />}
                  </div>

                  <div className="space-y-3 min-w-0">
                    <div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <h3 className="text-lg font-bold text-white">{connector.name}</h3>
                        <span
                          className={`font-mono text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border ${
                            statusLabel === 'AVAILABLE'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {statusLabel}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-white/5">
                          {connector.sourceType}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          Model: {connector.accessModel}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-400 mt-1">
                        {connector.description}
                      </div>
                    </div>

                    {/* Capabilities */}
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider block">
                        Connector Capabilities:
                      </span>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {connector.capabilities.map((cap) => (
                          <div
                            key={cap}
                            className="flex items-center gap-1.5 text-emerald-400 font-mono text-[11px] bg-emerald-500/5 px-2 py-0.5 rounded border border-emerald-500/15"
                          >
                            <CheckCircle2 size={12} className="shrink-0" />
                            <span>{cap}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Required Permission Scopes */}
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider block">
                        Required Permission Scopes:
                      </span>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {connector.requiredScopes.map((scope) => (
                          <span
                            key={scope.id}
                            className="font-mono text-[10px] px-2 py-0.5 rounded bg-zinc-900 text-zinc-300 border border-white/10"
                            title={scope.description}
                          >
                            {scope.name} ({scope.id})
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Explicit Boundaries & Limitations */}
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[10px] font-mono text-amber-400/90 uppercase tracking-wider block">
                        Boundaries & Limitations:
                      </span>
                      <ul className="space-y-1 text-[11px] font-mono text-zinc-400 bg-zinc-950/60 p-3 rounded-xl border border-white/5">
                        {connector.limitations.map((lim, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-amber-400">•</span>
                            <span>{lim}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex flex-col sm:flex-row md:flex-col items-start sm:items-center md:items-end justify-between gap-3 shrink-0 pt-4 md:pt-0 border-t md:border-t-0 border-white/5">
                  <div className="text-right">
                    <span className="text-[10px] font-mono text-zinc-500 uppercase block">
                      Status
                    </span>
                    <span className="font-mono text-xs text-emerald-400 font-semibold">
                      Ready for Trace
                    </span>
                  </div>

                  <div className="flex flex-col items-end gap-2 w-full sm:w-auto">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        handleOpenAddTrace(
                          isWiki ? 'wikipedia' : isGitHub ? 'github' : 'web'
                        )
                      }
                      className={`text-xs w-full sm:w-auto flex items-center gap-1.5 text-white ${
                        isWiki
                          ? 'bg-sky-600 hover:bg-sky-500'
                          : isGitHub
                          ? 'bg-purple-600 hover:bg-purple-500'
                          : 'bg-amber-600 hover:bg-amber-500'
                      }`}
                    >
                      <ArrowRight size={14} />
                      <span>
                        Trace {isWiki ? 'Wikipedia' : isGitHub ? 'GitHub' : 'Public Web'}
                      </span>
                    </Button>

                    <Button
                      variant={isConnected ? 'destructive' : 'outline'}
                      size="sm"
                      onClick={() =>
                        setSelectedSourceForModal({
                          id: sourceId,
                          name: connector.name,
                          status: auth.status as ConnectorStatus,
                        })
                      }
                      className="text-xs w-full sm:w-auto"
                    >
                      {isConnected ? (
                        <>
                          <ShieldAlert size={14} />
                          <span>Revoke Access</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={14} />
                          <span>Inspect Scopes</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Active Step 9 Browser Extension Connector */}
          <div className="p-6 rounded-2xl bg-[#0c0e15] border border-emerald-500/30 shadow-[0_0_20px_rgba(16,185,129,0.05)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6 transition-all">
            <div className="flex items-start gap-4 max-w-xl">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Globe size={24} />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-white">Browser Extension (Manifest V3)</h3>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    STEP_9_ACTIVE
                  </span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-white/5">
                    LOCAL_HANDOFF
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  On-demand user-triggered page observation with cryptographic SHA-256 integrity seal. Captures public canonical metadata only when clicking RETRACE THIS.
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] font-mono text-zinc-500">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck size={12} className="text-emerald-400" />
                    <span>activeTab & scripting</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Lock size={12} className="text-zinc-400" />
                    <span>Zero Background Tracking</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col items-start sm:items-center md:items-end justify-between gap-3 shrink-0 pt-4 md:pt-0 border-t md:border-t-0 border-white/5">
              <div className="text-right">
                <span className="text-[10px] font-mono text-zinc-500 uppercase block">Status</span>
                <span className="font-mono text-xs text-emerald-400 font-semibold">Ready for Capture</span>
              </div>

              <div className="flex flex-col items-end gap-2 w-full sm:w-auto">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleOpenAddTrace('extension')}
                  className="text-xs w-full sm:w-auto flex items-center gap-1.5 text-white bg-emerald-600 hover:bg-emerald-500"
                >
                  <ArrowRight size={14} />
                  <span>Open Extension Ingestion</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSelectedSourceForModal({
                      id: 'src-extension',
                      name: 'Browser Extension',
                      status: 'CONNECTED',
                    })
                  }
                  className="text-xs w-full sm:w-auto"
                >
                  <ShieldCheck size={14} />
                  <span>Inspect Scopes</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FUTURE PLANNED BOUNDARIES */}
      <div className="space-y-4 pt-4 border-t border-white/5">
        <div className="flex items-center justify-between text-xs font-mono text-zinc-500 px-1">
          <span>FUTURE ROADMAP INGESTION BOUNDARIES</span>
          <span>DORMANT IN STEP 4</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {plannedSources.map((source) => (
            <div
              key={source.id}
              className="p-5 rounded-2xl bg-[#0c0e15] border border-white/5 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-400 shrink-0">
                  {source.id === 'src-gdrive' ? <HardDrive size={18} /> : <Globe size={18} />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-white">{source.name}</h4>
                    <span className="text-[10px] font-mono bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded border border-white/5">
                      NOT_CONNECTED
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {source.description}
                  </p>
                  <div className="text-[11px] text-zinc-500 font-mono mt-2">
                    Boundary: {source.dataBoundary}
                  </div>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setSelectedSourceForModal({
                    id: source.id,
                    name: source.name,
                    status: 'NOT_CONNECTED',
                  })
                }
                className="text-xs shrink-0"
              >
                Inspect
              </Button>
            </div>
          ))}
        </div>
      </div>

      {/* Permission Confirmation & Boundary Modal */}
      {selectedSourceForModal && (
        <PermissionConfirmationModal
          isOpen={true}
          onClose={() => setSelectedSourceForModal(null)}
          sourceId={selectedSourceForModal.id}
          sourceName={selectedSourceForModal.name}
          currentStatus={selectedSourceForModal.status}
          onAuthorizationChanged={(newStatus) => {
            handleStatusChange(selectedSourceForModal.id, newStatus);
          }}
        />
      )}

      {/* Multi-Source Add Trace Modal */}
      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
        initialSource={modalInitialSource}
      />
    </div>
  );
}
