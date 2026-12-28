'use client';

import React, { useState } from 'react';
import { ShieldCheck, Plus, X, AlertCircle } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { InvestigatorFinding } from '@/lib/investigator/investigatorTypes';
import { traceStore } from '@/lib/storage/traceStore';
import { InvestigationClaim } from '@/types';

interface ProposeClaimModalProps {
  isOpen: boolean;
  onClose: () => void;
  finding: InvestigatorFinding | null;
  associatedTraceId?: string;
  caseId?: string | null;
  onClaimAdded?: (claim: InvestigationClaim) => void;
}

export function ProposeClaimModal({
  isOpen,
  onClose,
  finding,
  associatedTraceId,
  caseId,
  onClaimAdded,
}: ProposeClaimModalProps) {
  const [claimText, setClaimText] = useState(finding?.findingText || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync state if finding changes
  React.useEffect(() => {
    if (finding) {
      setClaimText(finding.findingText);
    }
  }, [finding]);

  if (!finding) return null;

  const handleSaveClaim = async () => {
    if (!claimText.trim()) return;
    setIsSubmitting(true);

    try {
      const newClaim: InvestigationClaim = {
        id: `claim-ai-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        caseId: caseId || null,
        text: claimText.trim(),
        associatedTraceIds: associatedTraceId ? [associatedTraceId] : [],
        supportingEvidenceIds: finding.supportingRecordIds,
        contradictingEvidenceIds: finding.contradictingRecordIds,
        origin: 'USER_AUTHORED',
        epistemicState: 'INFERRED',
        reviewStatus:
          finding.supportingRecordIds.length > 0 ? 'SUPPORTED_BY_AVAILABLE_EVIDENCE' : 'NEEDS_EVIDENCE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        reviewerExplanation: `Proposed from AI Investigator finding (${finding.id}). User reviewed and confirmed.`,
        derivationRule: 'AI_INVESTIGATOR_PROPOSAL',
      };

      await traceStore.saveClaim(newClaim);
      if (onClaimAdded) {
        onClaimAdded(newClaim);
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="lg"
      title={
        <div className="flex items-center gap-2.5 text-emerald-400">
          <ShieldCheck size={20} className="shrink-0" />
          <span>Propose Finding to Claims Ledger</span>
        </div>
      }
      description="Review and refine this AI finding before recording it as a user-authored claim in the immutable investigation dossier."
    >
      <div className="space-y-4 text-xs text-zinc-300">
        <div className="p-3 rounded-xl bg-zinc-900 border border-white/5 space-y-1">
          <div className="flex items-center gap-1.5 text-zinc-400 font-mono text-[10px] uppercase">
            <AlertCircle size={12} className="text-amber-400" />
            <span>Epistemic Invariant: User Review Mandatory</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            The AI engine cannot automatically insert or verify claims. You must explicitly review,
            edit, and confirm this statement before it enters the investigation dossier.
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-zinc-300">Claim Statement</label>
          <textarea
            value={claimText}
            onChange={(e) => setClaimText(e.target.value)}
            rows={3}
            className="w-full p-3 rounded-xl bg-zinc-950 border border-white/10 text-white text-xs focus:outline-none focus:border-emerald-500/50 resize-none"
            placeholder="Edit claim text..."
          />
        </div>

        <div className="p-3 rounded-xl bg-zinc-950 border border-white/5 space-y-1.5">
          <span className="text-[10px] font-mono uppercase text-zinc-500">
            Attached Evidence Citations ({finding.supportingRecordIds.length})
          </span>
          {finding.supportingRecordIds.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {finding.supportingRecordIds.map((id) => (
                <span
                  key={id}
                  className="px-2 py-0.5 rounded font-mono text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                >
                  {id}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500 italic">No supporting record IDs attached.</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/5">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            <X size={14} className="mr-1.5" />
            <span>Cancel</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleSaveClaim}
            disabled={isSubmitting || !claimText.trim()}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
          >
            <Plus size={14} className="mr-1.5" />
            <span>{isSubmitting ? 'Saving...' : 'Confirm & Add to Ledger'}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
