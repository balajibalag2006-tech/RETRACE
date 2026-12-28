'use client';

import React from 'react';
import {
  ShieldAlert,
  Lock,
  ArrowRight,
  X,
  Server,
  FileText,
  AlertTriangle,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { RemoteAiConsentPayload } from '@/lib/investigator/investigatorTypes';

interface RemoteConsentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  payload: RemoteAiConsentPayload | null;
  isExecuting?: boolean;
}

export function RemoteConsentModal({
  isOpen,
  onClose,
  onConfirm,
  payload,
  isExecuting = false,
}: RemoteConsentModalProps) {
  if (!payload) return null;

  const categoryLabels: Record<string, string> = {
    trace_metadata: 'Trace Object Metadata (Titles, IDs, Types)',
    evidence_summaries: 'Evidence Summaries & Content Digests',
    timeline_events: 'Timeline Events & Revision Summaries',
    user_claims: 'Investigation Claims',
    conflict_records: 'Detected Conflict Records',
    case_notes: 'Investigation Case Notes',
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="xl"
      title={
        <div className="flex items-center gap-2.5 text-amber-400">
          <ShieldAlert size={20} className="shrink-0" />
          <span>Explicit Authorization Required for Remote AI</span>
        </div>
      }
      description="Remote transmission boundary check. Review the exact evidentiary data categories before external processing."
    >
      <div className="space-y-5 text-xs text-zinc-300">
        {/* Core Creed Banner */}
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 space-y-1">
          <div className="font-semibold flex items-center gap-2">
            <Lock size={14} className="shrink-0" />
            <span>Privacy Invariant: Single-Request Explicit Consent</span>
          </div>
          <p className="text-[11px] text-amber-300/80 leading-relaxed">
            A configured external provider is <strong>not blanket consent</strong> to transmit all data.
            Each remote request requires explicit review. Only the minimum selected records are transmitted.
          </p>
        </div>

        {/* Destination Provider */}
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-white/5 space-y-2">
          <span className="text-[10px] font-mono uppercase text-zinc-500 tracking-wider">
            Destination Provider & Endpoint
          </span>
          <div className="flex items-center gap-2 text-white font-semibold">
            <Server size={16} className="text-sky-400 shrink-0" />
            <span>{payload.destinationProvider}</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
              REMOTE_EXTERNAL
            </span>
          </div>
          {payload.endpointUrl && (
            <p className="font-mono text-[11px] text-zinc-400 truncate">
              {payload.endpointUrl}
            </p>
          )}
          <p className="text-[11px] text-zinc-400 leading-relaxed pt-1">
            <strong>Retention Notice:</strong> Third-party providers may operate under independent data processing
            and retention terms. RETRACE enforces server-side transmission security and strips known credentials.
          </p>
        </div>

        {/* Selected Data Categories */}
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-white/5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase text-zinc-500 tracking-wider">
              Selected Data To Transmit ({payload.transmittedRecordCount} Record(s))
            </span>
            <span className="text-[10px] font-mono text-zinc-400">
              ~{Math.round(payload.estimatedPayloadBytes / 1024)} KB payload
            </span>
          </div>

          <div className="space-y-1.5">
            {payload.dataCategories.map((cat) => (
              <div
                key={cat}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/60 border border-white/5 text-[11px]"
              >
                <FileText size={13} className="text-emerald-400 shrink-0" />
                <span className="font-medium text-zinc-200">
                  {categoryLabels[cat] || cat}
                </span>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-zinc-400 pt-1">
            <strong>Excluded Data:</strong> All unselected IndexedDB traces, other investigation cases, secrets,
            tokens, private keys, and application session credentials will <strong>never</strong> be transmitted.
          </p>
        </div>

        {/* Epistemic disclaimer */}
        <div className="text-[11px] text-zinc-500 italic leading-relaxed">
          {payload.disclaimer}
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/5">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isExecuting}>
            <X size={14} className="mr-1.5" />
            <span>Cancel Request</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={onConfirm}
            disabled={isExecuting}
            className="bg-amber-600 hover:bg-amber-500 text-white font-semibold"
          >
            <span>{isExecuting ? 'Transmitting...' : 'Authorize Remote AI Request'}</span>
            <ArrowRight size={14} className="ml-1.5" />
          </Button>
        </div>
      </div>
    </Modal>
  );
}
