'use client';

import React from 'react';
import {
  ExternalLink,
  Shield,
  Layers,
  Radar,
  Copy,
  Check,
  Hash,
  Clock,
  Radio,
  X,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { InvestigatorContextItem } from '@/lib/investigator/investigatorTypes';

interface CitationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InvestigatorContextItem | null;
}

export function CitationDetailModal({
  isOpen,
  onClose,
  item,
}: CitationDetailModalProps) {
  const [copied, setCopied] = React.useState(false);

  if (!item) return null;

  const handleCopyId = () => {
    navigator.clipboard.writeText(item.recordId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getRecordIcon = (type: string) => {
    switch (type) {
      case 'trace_object':
        return <Radar size={16} className="text-emerald-400" />;
      case 'evidence':
        return <Shield size={16} className="text-sky-400" />;
      case 'timeline_event':
        return <Layers size={16} className="text-purple-400" />;
      default:
        return <Radio size={16} className="text-zinc-400" />;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="lg"
      title={
        <div className="flex items-center gap-2 text-white">
          {getRecordIcon(item.recordType)}
          <span className="truncate">{item.title}</span>
        </div>
      }
      description="Authoritative local record detail and cryptographic witness verification."
    >
      <div className="space-y-4 text-xs text-zinc-300">
        {/* Record Identifiers */}
        <div className="p-3.5 rounded-xl bg-zinc-950 border border-white/5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase text-zinc-500">Record ID</span>
            <button
              onClick={handleCopyId}
              className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-white transition-colors"
            >
              {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Copy ID'}</span>
            </button>
          </div>
          <div className="font-mono text-xs text-emerald-400 break-all bg-zinc-900/80 p-2 rounded-lg border border-white/5">
            {item.recordId}
          </div>
        </div>

        {/* Provenance Metadata Grid */}
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
            <span className="text-[10px] font-mono uppercase text-zinc-500">Source Entity</span>
            <div className="font-semibold text-white truncate">{item.sourceName}</div>
            <div className="text-[10px] text-zinc-400">{item.sourceId}</div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
            <span className="text-[10px] font-mono uppercase text-zinc-500">Epistemic State</span>
            <div className="font-mono text-xs text-sky-400 font-semibold">{item.epistemicState}</div>
            <div className="text-[10px] text-zinc-400">{item.contentClassification}</div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
            <span className="text-[10px] font-mono uppercase text-zinc-500 flex items-center gap-1">
              <Clock size={11} />
              <span>Historical Timestamp</span>
            </span>
            <div className="font-mono text-[11px] text-zinc-200">
              {item.historicalTimestamp || 'Unrecorded / Undated'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
            <span className="text-[10px] font-mono uppercase text-zinc-500 flex items-center gap-1">
              <Clock size={11} />
              <span>Observed At</span>
            </span>
            <div className="font-mono text-[11px] text-zinc-200">
              {item.observationTimestamp || 'Unknown'}
            </div>
          </div>
        </div>

        {/* SHA-256 Digest if available */}
        {item.sha256 && (
          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-zinc-500">
              <Hash size={12} className="text-emerald-400" />
              <span>Cryptographic SHA-256 Digest</span>
            </div>
            <div className="font-mono text-[11px] text-zinc-300 break-all bg-black/40 p-2 rounded-lg border border-white/5">
              {item.sha256}
            </div>
            <p className="text-[10px] text-zinc-500 italic pt-0.5">
              Guarantees byte integrity against the captured record. Does not establish real-world event truth.
            </p>
          </div>
        )}

        {/* Source URL if available */}
        {item.sourceUrl && (
          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1">
            <span className="text-[10px] font-mono uppercase text-zinc-500">Source Reference URL</span>
            <div className="flex items-center justify-between">
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="font-mono text-[11px] text-sky-400 hover:underline flex items-center gap-1 truncate"
              >
                <span>{item.sourceUrl}</span>
                <ExternalLink size={12} className="shrink-0" />
              </a>
            </div>
          </div>
        )}

        {/* Summary / Payload Content */}
        <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1.5">
          <span className="text-[10px] font-mono uppercase text-zinc-500">Record Content Summary</span>
          <div className="font-mono text-[11px] text-zinc-300 bg-black/40 p-3 rounded-lg border border-white/5 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
            {item.summaryContent}
          </div>
        </div>

        <div className="flex items-center justify-end pt-2 border-t border-white/5">
          <Button variant="outline" size="sm" onClick={onClose}>
            <X size={14} className="mr-1.5" />
            <span>Close</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
