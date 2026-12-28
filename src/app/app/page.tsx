'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  UploadCloud,
  Link as LinkIcon,
  Radio,
  FileText,
  Radar,
  ArrowRight,
  Layers,
  Share2,
  Database,
  Lock,
  Sparkles,
  Info,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AddTraceModal } from '@/components/modals/AddTraceModal';

export default function AppOverviewPage() {
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);
  const [selectedQuickAction, setSelectedQuickAction] = useState<string | null>(null);

  const handleQuickAction = (actionName: string) => {
    setSelectedQuickAction(`${actionName}: Visual action triggered. Live ingestion arriving in Phase 1.`);
    setTimeout(() => setSelectedQuickAction(null), 3500);
  };

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col space-y-8 animate-in fade-in duration-300">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Trace Workspace</h1>
            <span className="font-mono text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
              LOCAL_SANDBOX
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Start with an object, URL, file, or connected source.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="emerald"
            size="md"
            onClick={() => setIsAddTraceOpen(true)}
            className="gap-2 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
          >
            <Plus size={16} />
            <span>Add Trace</span>
          </Button>
        </div>
      </div>

      {/* Quick Action Notification Banner if clicked */}
      {selectedQuickAction && (
        <div className="p-3.5 rounded-xl bg-zinc-900 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-emerald-400" />
            <span>{selectedQuickAction}</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">STAGE 0 PROTOTYPE</span>
        </div>
      )}

      {/* Central Empty State Visual */}
      <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 rounded-3xl bg-[#0c0e15] border border-white/5 relative overflow-hidden">
        {/* Ambient radial rings */}
        <div className="absolute inset-0 bg-forensic-grid opacity-30 pointer-events-none" />
        <div className="absolute w-[420px] h-[420px] rounded-full border border-white/5 pointer-events-none animate-pulse-subtle" />
        <div className="absolute w-[600px] h-[600px] rounded-full border border-dashed border-white/5 pointer-events-none" />

        {/* Central Graphic: Digital Object surrounded by empty event nodes */}
        <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center mb-8">
          {/* Orbital connecting lines */}
          <div className="absolute inset-0 border border-emerald-500/20 rounded-full animate-orbit-slow" />
          <div className="absolute inset-6 border border-dashed border-zinc-700/60 rounded-full animate-orbit-reverse" />

          {/* Central Digital Object Node */}
          <div className="relative z-10 w-24 h-24 rounded-2xl bg-[#141824] border-2 border-emerald-500/50 shadow-[0_0_35px_rgba(16,185,129,0.25)] flex flex-col items-center justify-center p-3 text-center transition-transform hover:scale-105">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center text-emerald-400 mb-1">
              <Radar size={18} className="animate-spin-slow" />
            </div>
            <span className="text-[10px] font-mono font-semibold tracking-wider text-emerald-300 uppercase">
              Object
            </span>
            <span className="text-[8px] font-mono text-zinc-500">Root Node</span>
          </div>

          {/* Surrounding Empty Event Nodes (4 nodes representing Created, Modified, Published, Archived) */}
          {/* Top Node */}
          <div className="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center group">
            <div className="w-10 h-10 rounded-xl bg-zinc-900/80 border border-dashed border-zinc-600 flex items-center justify-center text-zinc-500 group-hover:border-emerald-500/60 group-hover:text-emerald-400 transition-colors">
              <span className="text-xs font-mono">01</span>
            </div>
            <span className="text-[9px] font-mono text-zinc-500 mt-1 uppercase tracking-wider">
              Empty Event
            </span>
          </div>

          {/* Right Node */}
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col items-center group">
            <div className="w-10 h-10 rounded-xl bg-zinc-900/80 border border-dashed border-zinc-600 flex items-center justify-center text-zinc-500 group-hover:border-emerald-500/60 group-hover:text-emerald-400 transition-colors">
              <span className="text-xs font-mono">02</span>
            </div>
            <span className="text-[9px] font-mono text-zinc-500 mt-1 uppercase tracking-wider">
              Empty Event
            </span>
          </div>

          {/* Bottom Node */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex flex-col items-center group">
            <div className="w-10 h-10 rounded-xl bg-zinc-900/80 border border-dashed border-zinc-600 flex items-center justify-center text-zinc-500 group-hover:border-emerald-500/60 group-hover:text-emerald-400 transition-colors">
              <span className="text-xs font-mono">03</span>
            </div>
            <span className="text-[9px] font-mono text-zinc-500 mt-1 uppercase tracking-wider">
              Empty Event
            </span>
          </div>

          {/* Left Node */}
          <div className="absolute left-2 top-1/2 -translate-y-1/2 flex flex-col items-center group">
            <div className="w-10 h-10 rounded-xl bg-zinc-900/80 border border-dashed border-zinc-600 flex items-center justify-center text-zinc-500 group-hover:border-emerald-500/60 group-hover:text-emerald-400 transition-colors">
              <span className="text-xs font-mono">04</span>
            </div>
            <span className="text-[9px] font-mono text-zinc-500 mt-1 uppercase tracking-wider">
              Empty Event
            </span>
          </div>
        </div>

        {/* Central State Text */}
        <div className="text-center max-w-md relative z-10 space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-white">No trace yet</h2>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            Add an object or source to begin reconstructing its history.
          </p>
        </div>

        {/* Add Trace Option Cards (Upload File, Paste URL, Connect Source, Import Data) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full max-w-3xl mt-8 relative z-10">
          {/* 1. Upload File */}
          <div
            onClick={() => {
              setIsAddTraceOpen(true);
              handleQuickAction('Upload File');
            }}
            className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5 hover:border-emerald-500/40 hover:bg-zinc-900 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-white/5 flex items-center justify-center text-zinc-300 group-hover:text-emerald-400 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/30 transition-all mb-3">
                <UploadCloud size={18} />
              </div>
              <h3 className="text-xs font-semibold text-white">1. Upload File</h3>
              <p className="text-[11px] text-zinc-400 mt-1">
                Seal local file bytes with SHA-256 for provenance tracking.
              </p>
            </div>
            <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-[10px] font-mono text-zinc-500 group-hover:text-emerald-400">
              <span>Select File</span>
              <ArrowRight size={12} />
            </div>
          </div>

          {/* 2. Paste URL */}
          <div
            onClick={() => {
              setIsAddTraceOpen(true);
              handleQuickAction('Paste URL');
            }}
            className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5 hover:border-emerald-500/40 hover:bg-zinc-900 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-white/5 flex items-center justify-center text-zinc-300 group-hover:text-emerald-400 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/30 transition-all mb-3">
                <LinkIcon size={18} />
              </div>
              <h3 className="text-xs font-semibold text-white">2. Paste URL</h3>
              <p className="text-[11px] text-zinc-400 mt-1">
                Capture immutable TLS handshake & response snapshot.
              </p>
            </div>
            <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-[10px] font-mono text-zinc-500 group-hover:text-emerald-400">
              <span>Enter URL</span>
              <ArrowRight size={12} />
            </div>
          </div>

          {/* 3. Connect Source */}
          <Link
            href="/app/sources"
            className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5 hover:border-emerald-500/40 hover:bg-zinc-900 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-white/5 flex items-center justify-center text-zinc-300 group-hover:text-emerald-400 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/30 transition-all mb-3">
                <Radio size={18} />
              </div>
              <h3 className="text-xs font-semibold text-white">3. Connect Source</h3>
              <p className="text-[11px] text-zinc-400 mt-1">
                Authorize GitHub, Wikipedia, or Browser Extension.
              </p>
            </div>
            <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-[10px] font-mono text-zinc-500 group-hover:text-emerald-400">
              <span>Permissions</span>
              <ArrowRight size={12} />
            </div>
          </Link>

          {/* 4. Import Data */}
          <div
            onClick={() => {
              setIsAddTraceOpen(true);
              handleQuickAction('Import Data');
            }}
            className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5 hover:border-emerald-500/40 hover:bg-zinc-900 transition-all cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-white/5 flex items-center justify-center text-zinc-300 group-hover:text-emerald-400 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/30 transition-all mb-3">
                <FileText size={18} />
              </div>
              <h3 className="text-xs font-semibold text-white">4. Import Data</h3>
              <p className="text-[11px] text-zinc-400 mt-1">
                Ingest HAR archives, JSON-LD, or forensic dumps.
              </p>
            </div>
            <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-[10px] font-mono text-zinc-500 group-hover:text-emerald-400">
              <span>Load Dump</span>
              <ArrowRight size={12} />
            </div>
          </div>
        </div>
      </div>

      {/* Telemetry / Workspace State Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-zinc-950/60 border border-white/5 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
            <span>ACTIVE INVESTIGATIONS</span>
            <span className="text-zinc-500">ROOT</span>
          </div>
          <div className="text-xl font-bold font-mono text-white">0</div>
          <p className="text-[11px] text-zinc-500">Awaiting initial object trace</p>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950/60 border border-white/5 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
            <span>CONNECTED SOURCES</span>
            <span className="text-emerald-400">0 OF 5</span>
          </div>
          <div className="text-xl font-bold font-mono text-white">0</div>
          <p className="text-[11px] text-zinc-500">All external access disabled</p>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950/60 border border-white/5 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
            <span>VERIFIED HASH DIGESTS</span>
            <span className="text-zinc-500">SHA-256</span>
          </div>
          <div className="text-xl font-bold font-mono text-white">0</div>
          <p className="text-[11px] text-zinc-500">No active local cache entries</p>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950/60 border border-white/5 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
            <span>SECURITY CREED</span>
            <Lock size={12} className="text-emerald-400" />
          </div>
          <div className="text-xs font-semibold font-mono text-emerald-400 truncate">
            STRICT_PERMISSION_FIRST
          </div>
          <p className="text-[11px] text-zinc-500">Zero unconsented background sync</p>
        </div>
      </div>

      {/* Demo Investigation Shortcuts */}
      <div className="p-5 rounded-2xl bg-zinc-900/40 border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Info size={16} className="text-zinc-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-xs font-semibold text-white">
              Want to see the investigation architecture in action?
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Explore reference views pre-populated with clearly designated demo artifacts and evidence graphs.
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <Link href="/app/trace">
            <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
              <Radar size={13} />
              <span>Trace Workspace</span>
            </Button>
          </Link>
          <Link href="/app/timeline">
            <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
              <Layers size={13} />
              <span>Timeline</span>
            </Button>
          </Link>
          <Link href="/app/graph">
            <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
              <Share2 size={13} />
              <span>Graph</span>
            </Button>
          </Link>
          <Link href="/app/evidence">
            <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
              <Database size={13} />
              <span>Evidence</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Global Add Trace Modal */}
      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
      />
    </div>
  );
}
