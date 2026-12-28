'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  WifiOff,
  Database,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowRight,
  HardDrive,
  FileText,
  Clock,
  Share2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';

export default function OfflineFallbackPage() {
  const [isOnline, setIsOnline] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    setIsOnline(navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleRetry = () => {
    setRetrying(true);
    setTimeout(() => {
      setRetrying(false);
      if (navigator.onLine) {
        window.location.href = '/app';
      }
    }, 1000);
  };

  return (
    <div className="min-h-screen bg-[#090b10] text-zinc-100 flex flex-col items-center justify-center p-6 selection:bg-emerald-500/30 selection:text-emerald-200">
      <div className="max-w-2xl w-full space-y-8 animate-in fade-in duration-300">
        {/* Header Hero */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 mb-2 shadow-[0_0_25px_rgba(245,158,11,0.15)]">
            <WifiOff size={28} />
          </div>
          <div className="inline-block px-3 py-1 rounded-full text-[11px] font-mono font-medium tracking-wider uppercase bg-amber-500/10 text-amber-400 border border-amber-500/20">
            OFFLINE SHELL ACTIVE
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Network Connection Unavailable
          </h1>
          <p className="text-sm text-zinc-400 max-w-lg mx-auto">
            RETRACE is operating in <strong className="text-zinc-200">Local-First Sandbox Mode</strong>. All data previously stored in your browser&apos;s IndexedDB vault remains fully accessible and verifiable.
          </p>
        </div>

        {/* Status Card */}
        {isOnline ? (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
              <span className="text-xs font-semibold text-emerald-300">
                Network connection restored. You can return to the platform.
              </span>
            </div>
            <Link href="/app">
              <Button variant="emerald" size="sm">
                <span>Return to App</span>
                <ArrowRight size={14} />
              </Button>
            </Link>
          </div>
        ) : null}

        {/* Forensic Capabilities Comparison Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* What works offline */}
          <div className="p-5 rounded-2xl bg-[#0f121a] border border-emerald-500/20 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-white/5">
              <CheckCircle2 size={16} className="text-emerald-400" />
              <span className="text-xs font-bold tracking-wide text-emerald-400 uppercase font-mono">
                Available Offline
              </span>
            </div>
            <ul className="space-y-2.5 text-xs text-zinc-300">
              <li className="flex items-center gap-2">
                <HardDrive size={14} className="text-zinc-500 shrink-0" />
                <span>Locally stored Trace Objects & Files</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck size={14} className="text-zinc-500 shrink-0" />
                <span>Evidence Vault records & SHA-256 digests</span>
              </li>
              <li className="flex items-center gap-2">
                <Clock size={14} className="text-zinc-500 shrink-0" />
                <span>Timeline Events & Time Machine</span>
              </li>
              <li className="flex items-center gap-2">
                <Share2 size={14} className="text-zinc-500 shrink-0" />
                <span>Relationship Graph visualization</span>
              </li>
              <li className="flex items-center gap-2">
                <FileText size={14} className="text-zinc-500 shrink-0" />
                <span>Investigation Cases & Claims Ledger</span>
              </li>
              <li className="flex items-center gap-2">
                <Database size={14} className="text-zinc-500 shrink-0" />
                <span>Saved Deterministic AI Findings</span>
              </li>
            </ul>
          </div>

          {/* What is paused / unavailable */}
          <div className="p-5 rounded-2xl bg-[#0f121a] border border-amber-500/20 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-white/5">
              <XCircle size={16} className="text-amber-400" />
              <span className="text-xs font-bold tracking-wide text-amber-400 uppercase font-mono">
                Requires Network
              </span>
            </div>
            <ul className="space-y-2.5 text-xs text-zinc-400">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/60" />
                <span>Remote AI Reasoning (Cloud Providers)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/60" />
                <span>Wikipedia Live Revision Streaming</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/60" />
                <span>GitHub Repository Commit Ingestion</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/60" />
                <span>Public Web TLS / HTTP Ingestion</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/60" />
                <span>External Connector Sync Checks</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Navigation Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link href="/app" className="w-full sm:w-auto">
            <Button variant="emerald" size="md" className="w-full sm:w-auto">
              <HardDrive size={16} />
              <span>Open Local Workbench</span>
            </Button>
          </Link>
          <Button
            variant="outline"
            size="md"
            onClick={handleRetry}
            disabled={retrying}
            className="w-full sm:w-auto"
          >
            <RotateCcw size={16} className={retrying ? 'animate-spin' : ''} />
            <span>{retrying ? 'Checking Network...' : 'Retry Connection'}</span>
          </Button>
        </div>

        {/* Footer Integrity Note */}
        <p className="text-center text-[11px] text-zinc-600 font-mono">
          RETRACE OFFLINE SHELL — CACHE_VERSION: retrace-shell-v1 — LOCAL PERSISTENCE FIRST
        </p>
      </div>
    </div>
  );
}
