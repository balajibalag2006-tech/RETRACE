'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Radar,
  ArrowRight,
  ShieldCheck,
  Lock,
  Layers,
  Share2,
  FileCheck2,
  Terminal,
  Database,
  GitBranch,
  Eye,
  AlertCircle,
  Binary,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { VerificationBadge } from '@/components/ui/VerificationBadge';

export default function LandingPage() {
  const [activeStage, setActiveStage] = useState<number>(0);

  const pipelineStages = [
    {
      id: 0,
      name: 'Object',
      tagline: 'Authorized Digital Inception',
      description: 'Begins with an explicit artifact: a file, URL, raw snapshot, or connected source payload.',
      details: 'Strict SHA-256 seal computed locally. Zero external indexing before user consent.',
      icon: Binary,
      stateBadge: 'Observed',
      samplePayload: {
        target: 'release-artifact-v2.bin',
        sha256: '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
        source: 'Authorized File Upload',
        mime: 'application/octet-stream',
      },
    },
    {
      id: 1,
      name: 'Events',
      tagline: 'Discrete State Mutations',
      description: 'Deconstructs the artifact into granular chronological lifecycle actions.',
      details: 'Identifies Created, Modified, Published, Shared, Moved, and Archived signals without speculation.',
      icon: Terminal,
      stateBadge: 'Observed',
      samplePayload: {
        lifecycle: 'MODIFIED',
        timestamp: '2026-09-23T12:30:15Z',
        origin: 'Git Commit #8f4c2b9a',
        delta: 'Signature block verified by ED25519 key',
      },
    },
    {
      id: 2,
      name: 'Timeline',
      tagline: 'Deterministic Sequence',
      description: 'Arranges multi-source evidence into an unalterable chronological timeline.',
      details: 'Cross-correlates timestamps against TLS certificates, Git trees, and external proof nodes.',
      icon: Layers,
      stateBadge: 'Verified',
      samplePayload: {
        orderedEvents: 7,
        span: '2026-09-22 -> 2026-09-29',
        conflictRate: '0.0% (Deterministic)',
        provenanceWitnesses: 'GitHub + Web TLS + Extension',
      },
    },
    {
      id: 3,
      name: 'Connections',
      tagline: 'Topological Graph Matrix',
      description: 'Reveals relational dependencies between objects, authors, websites, and events.',
      details: 'Distinguishes observed facts from inferred relationships with transparent confidence scoring.',
      icon: Share2,
      stateBadge: 'Verified',
      samplePayload: {
        edges: 'contains_event -> modified_by -> hosted_on',
        signers: 'Audit Key 0x4B28 (Validated)',
        relationalConfidence: '1.0 (Direct cryptographic witness)',
      },
    },
    {
      id: 4,
      name: 'Reconstruction',
      tagline: 'Immutable Provenance Verdict',
      description: 'Synthesizes complete historical reconstruction backed by cryptographic evidence chains.',
      details: 'Every statement is directly linked to an immutable hash. Zero hallucinations.',
      icon: FileCheck2,
      stateBadge: 'Verified',
      samplePayload: {
        status: 'HISTORICAL_RECONSTRUCTION_SEALED',
        verifiableChain: 'COMPLETE',
        unsupportedClaims: 'NONE',
        permissionAudit: 'ALL_SOURCES_CONSENTED',
      },
    },
  ];

  const currentStage = pipelineStages[activeStage];
  const StageIcon = currentStage.icon;

  return (
    <div className="min-h-screen bg-[#08090d] text-zinc-100 flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-200">
      {/* Top Navigation */}
      <header className="sticky top-0 z-50 border-b border-white/5 bg-[#08090d]/80 backdrop-blur-xl px-6 py-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500/20 group-hover:border-emerald-500/50 transition-all shadow-[0_0_12px_rgba(16,185,129,0.2)]">
            <Radar size={18} />
          </div>
          <div>
            <span className="font-bold tracking-wider text-base text-white">RETRACE</span>
            <span className="text-[11px] text-zinc-500 ml-2 hidden sm:inline font-mono">
              Digital Forensics & History Intelligence
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-xs text-zinc-400 font-medium">
          <a href="#pipeline" className="hover:text-white transition-colors">
            Architecture
          </a>
          <a href="#principles" className="hover:text-white transition-colors">
            Core Principles
          </a>
          <a href="#sources" className="hover:text-white transition-colors">
            Permission Model
          </a>
          <a href="#comparison" className="hover:text-white transition-colors">
            Forensics vs AI
          </a>
        </nav>

        <div className="flex items-center gap-3">
          <Link href="/app">
            <Button variant="emerald" size="sm" className="gap-2">
              <span>Open RETRACE</span>
              <ArrowRight size={14} />
            </Button>
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative pt-20 pb-24 px-6 max-w-6xl mx-auto w-full text-center overflow-hidden">
        {/* Ambient Glows */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[350px] bg-emerald-500/5 blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute top-1/4 left-1/3 w-[300px] h-[250px] bg-teal-500/5 blur-[90px] rounded-full pointer-events-none" />

        {/* Security Creed Pill */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-white/10 text-xs font-mono text-zinc-300 mb-8 shadow-sm">
          <Lock size={12} className="text-emerald-400" />
          <span>Strict Permission-First Intelligence</span>
          <span className="text-zinc-600">•</span>
          <span className="text-emerald-400">Zero Hallucinations</span>
        </div>

        {/* Main Title */}
        <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-[1.08]">
          Reconstruct what happened.
        </h1>

        {/* Tagline / Subtitle */}
        <p className="mt-6 text-base sm:text-lg md:text-xl text-zinc-400 max-w-2xl mx-auto leading-relaxed font-normal">
          Connect the sources you are allowed to access. Preserve evidence, discover relationships, and reconstruct digital history.
        </p>

        {/* CTAs */}
        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link href="/app" className="w-full sm:w-auto">
            <Button variant="emerald" size="lg" className="w-full sm:w-auto gap-2 text-sm sm:text-base px-6">
              <span>Open RETRACE</span>
              <ArrowRight size={16} />
            </Button>
          </Link>
          <a href="#pipeline" className="w-full sm:w-auto">
            <Button variant="outline" size="lg" className="w-full sm:w-auto text-sm sm:text-base px-6">
              <span>Explore how it works</span>
            </Button>
          </a>
        </div>

        {/* Minimal Concept Indicator */}
        <div className="mt-8 flex items-center justify-center gap-2 text-xs font-mono text-zinc-500">
          <span>Every trace tells a story.</span>
          <span>—</span>
          <span className="text-zinc-400">Backed by cryptographic proofs</span>
        </div>
      </section>

      {/* Visual Concept: Pipeline Section */}
      <section id="pipeline" className="py-20 px-6 max-w-6xl mx-auto w-full border-t border-white/5">
        <div className="text-center mb-12">
          <div className="text-xs font-mono text-emerald-400 uppercase tracking-widest mb-2">
            Deterministic History Pipeline
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            From raw digital artifact to immutable reconstruction.
          </h2>
          <p className="text-sm text-zinc-400 mt-2 max-w-xl mx-auto">
            RETRACE refuses to guess. Every step in the reconstruction chain is grounded in verifiable evidence.
          </p>
        </div>

        {/* Pipeline Stepper Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-1.5 rounded-2xl bg-zinc-950 border border-white/10 mb-8">
          {pipelineStages.map((stage, idx) => {
            const Icon = stage.icon;
            const isSelected = activeStage === idx;
            return (
              <button
                key={stage.id}
                onClick={() => setActiveStage(idx)}
                className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-xs font-medium transition-all ${
                  isSelected
                    ? 'bg-zinc-800 text-white shadow-lg border border-emerald-500/40 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
                }`}
              >
                <span className="font-mono text-[10px] text-zinc-500">0{idx + 1}.</span>
                <Icon size={14} className={isSelected ? 'text-emerald-400' : 'text-zinc-500'} />
                <span className="font-semibold">{stage.name}</span>
              </button>
            );
          })}
        </div>

        {/* Pipeline Stage Visual Display */}
        <div className="rounded-2xl bg-[#0d1017] border border-white/10 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 text-[10px] font-mono text-zinc-500 flex items-center gap-2">
            <span>STAGE: 0{currentStage.id + 1} OF 05</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Description */}
            <div className="lg:col-span-6 space-y-4">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-white/5 text-zinc-300 border border-white/10 text-xs font-mono">
                <StageIcon size={14} className="text-emerald-400" />
                <span>{currentStage.tagline}</span>
              </div>

              <h3 className="text-2xl font-bold text-white tracking-tight">
                {currentStage.name} Phase
              </h3>

              <p className="text-sm text-zinc-300 leading-relaxed">
                {currentStage.description}
              </p>

              <p className="text-xs text-zinc-400 leading-relaxed">
                {currentStage.details}
              </p>

              <div className="pt-2 flex items-center gap-4">
                <div className="text-xs font-mono text-zinc-500">
                  Default Provenance State:
                </div>
                <VerificationBadge
                  status={currentStage.stateBadge === 'Verified' ? 'verified' : 'observed'}
                  size="sm"
                />
              </div>
            </div>

            {/* Right Telemetry / Forensic Mock Window */}
            <div className="lg:col-span-6">
              <div className="rounded-xl bg-[#08090d] border border-white/10 overflow-hidden font-mono text-xs shadow-inner">
                <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-950 border-b border-white/5">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                    <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                    <span className="text-[10px] text-zinc-500 ml-2">retrace://pipeline/{currentStage.name.toLowerCase()}</span>
                  </div>
                  <span className="text-[10px] text-emerald-400">STATE_VALIDATED</span>
                </div>

                <div className="p-4 space-y-2.5 text-zinc-300">
                  {Object.entries(currentStage.samplePayload).map(([key, val]) => (
                    <div key={key} className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-[11px] border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                      <span className="text-zinc-500 uppercase tracking-wider">{key}:</span>
                      <span className="text-emerald-300 truncate max-w-sm text-right">
                        {String(val)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="px-4 py-2 bg-zinc-950/80 border-t border-white/5 flex items-center justify-between text-[10px] text-zinc-500">
                  <span>Tamper-evident witness</span>
                  <span>Zero extrapolation</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Principles */}
      <section id="principles" className="py-20 px-6 max-w-6xl mx-auto w-full border-t border-white/5">
        <div className="text-center mb-14">
          <div className="text-xs font-mono text-emerald-400 uppercase tracking-widest mb-2">
            Non-Negotiable Creed
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Built on strict forensic integrity.
          </h2>
          <p className="text-sm text-zinc-400 mt-2 max-w-xl mx-auto">
            Traditional AI chatbots make up answers. RETRACE treats digital history with the discipline of forensic science.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Lock size={18} />
            </div>
            <h3 className="text-base font-semibold text-white">1. Permission First</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              No permission equals no access. RETRACE only processes data from sources you explicitly provide, connect, or authorize.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Eye size={18} />
            </div>
            <h3 className="text-base font-semibold text-white">2. Evidence Before Interpretation</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Observations and raw evidence are permanently isolated from derived conclusions. You can always audit the foundational proof.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <AlertCircle size={18} />
            </div>
            <h3 className="text-base font-semibold text-white">3. Never Invent History</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              If an event timestamp is unavailable, it is marked as Unknown. RETRACE never fabricates timeline events or interpolates missing facts.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <GitBranch size={18} />
            </div>
            <h3 className="text-base font-semibold text-white">4. Explicit Verification States</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Every data point is labeled as Observed, Verified, Inferred, or Unknown. You always know the epistemic certainty of what you see.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400">
              <ShieldCheck size={18} />
            </div>
            <h3 className="text-base font-semibold text-white">5. Full Traceability to Hashes</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Every reconstructed milestone points to a cryptographic digest (SHA-256 / Blake3) from the original raw capture.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-zinc-950/60 border border-white/5 hover:border-white/10 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <Database size={18} />
            </div>
            <h3 className="text-base font-semibold text-white">6. Instant Revocation</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              You own the access boundaries. Revoke any source at any second to immediately sever sync channels and isolate local memory.
            </p>
          </div>
        </div>
      </section>

      {/* Comparison Section */}
      <section id="comparison" className="py-20 px-6 max-w-6xl mx-auto w-full border-t border-white/5">
        <div className="text-center mb-12">
          <div className="text-xs font-mono text-emerald-400 uppercase tracking-widest mb-2">
            Discipline Comparison
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            How RETRACE differs from chatbots and dashboards.
          </h2>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-950/50">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-zinc-900/60 font-mono text-zinc-400">
                <th className="p-4 sm:px-6">Attribute</th>
                <th className="p-4 sm:px-6 text-zinc-400">Generic SaaS / AI Chatbot</th>
                <th className="p-4 sm:px-6 text-emerald-400 font-semibold bg-emerald-500/5">RETRACE Platform</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-zinc-300">
              <tr>
                <td className="p-4 sm:px-6 font-medium text-white">Missing Information</td>
                <td className="p-4 sm:px-6 text-zinc-400">Guesses or hallucinates plausible text</td>
                <td className="p-4 sm:px-6 bg-emerald-500/5 font-mono text-emerald-300">Explicitly flagged as &quot;Unknown&quot;</td>
              </tr>
              <tr>
                <td className="p-4 sm:px-6 font-medium text-white">Data Ingestion</td>
                <td className="p-4 sm:px-6 text-zinc-400">Indiscriminate background scraping</td>
                <td className="p-4 sm:px-6 bg-emerald-500/5 font-mono text-emerald-300">Strictly authorized sources only</td>
              </tr>
              <tr>
                <td className="p-4 sm:px-6 font-medium text-white">Provenance Proof</td>
                <td className="p-4 sm:px-6 text-zinc-400">Unverifiable text citations</td>
                <td className="p-4 sm:px-6 bg-emerald-500/5 font-mono text-emerald-300">Cryptographic hash + TLS / Git witness</td>
              </tr>
              <tr>
                <td className="p-4 sm:px-6 font-medium text-white">Event Chronology</td>
                <td className="p-4 sm:px-6 text-zinc-400">Approximate summaries</td>
                <td className="p-4 sm:px-6 bg-emerald-500/5 font-mono text-emerald-300">Deterministic lifecycle delta matrix</td>
              </tr>
              <tr>
                <td className="p-4 sm:px-6 font-medium text-white">Source Access Revocation</td>
                <td className="p-4 sm:px-6 text-zinc-400">Difficult or delayed</td>
                <td className="p-4 sm:px-6 bg-emerald-500/5 font-mono text-emerald-300">1-click immediate access kill-switch</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Final Callout */}
      <section className="py-20 px-6 max-w-4xl mx-auto w-full text-center border-t border-white/5">
        <div className="p-8 sm:p-12 rounded-3xl bg-[#0d1017] border border-white/10 relative overflow-hidden">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto mb-6 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
            <Radar size={24} />
          </div>

          <h2 className="text-3xl font-extrabold text-white tracking-tight">
            Ready to explore the workspace?
          </h2>
          <p className="mt-3 text-sm text-zinc-400 max-w-lg mx-auto">
            Experience the frontend shell for trace investigations, interactive relationship graphs, chronological reconstructions, and the evidence vault.
          </p>

          <div className="mt-8 flex justify-center">
            <Link href="/app">
              <Button variant="emerald" size="lg" className="gap-2">
                <span>Enter RETRACE Workspace</span>
                <ArrowRight size={16} />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-white/5 bg-[#07080c] px-6 py-10 text-xs text-zinc-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 rounded bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Radar size={13} />
            </div>
            <span className="font-bold text-zinc-300 tracking-wider">RETRACE</span>
            <span className="font-mono text-[11px] text-zinc-600">v0.1.0-alpha (Phase 0 Foundation)</span>
          </div>

          <div className="flex items-center gap-6 font-mono text-[11px]">
            <Link href="/app/sources" className="hover:text-zinc-300 transition-colors">
              Permission Creed
            </Link>
            <Link href="/app/evidence" className="hover:text-zinc-300 transition-colors">
              Evidence Vault
            </Link>
            <Link href="/app/settings" className="hover:text-zinc-300 transition-colors">
              Privacy Settings
            </Link>
          </div>

          <div className="text-[11px] text-zinc-600">
            Permission-First Digital Forensics & History Intelligence
          </div>
        </div>
      </footer>
    </div>
  );
}
