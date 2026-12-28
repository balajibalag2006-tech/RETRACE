'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Trash2,
  ShieldAlert,
  Database,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { retentionManager } from '@/lib/security/retentionPolicy';
import { traceStore } from '@/lib/storage/traceStore';

export type DeletionActionType = 'delete_selected' | 'delete_all' | 'revoke_all';

interface SecureDeletionModalProps {
  isOpen: boolean;
  onClose: () => void;
  actionType: DeletionActionType;
  targetTraceId?: string;
  onSuccess?: (message: string) => void;
}

export function SecureDeletionModal({
  isOpen,
  onClose,
  actionType,
  targetTraceId,
  onSuccess,
}: SecureDeletionModalProps) {
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getModalConfig = () => {
    switch (actionType) {
      case 'delete_selected':
        return {
          title: 'Delete Selected Digital Trace',
          description: `Permanently shred trace object '${targetTraceId || 'selected'}' from local memory.`,
          requiredConfirmationText: 'DELETE',
          warningMessage:
            'This action removes this specific artifact hash, its associated evidence digests, and dependent timeline nodes from local sandbox memory.',
          buttonLabel: 'Permanently Shred Trace',
          icon: Trash2,
        };
      case 'delete_all':
        return {
          title: 'Wipe All Local Workspace Traces',
          description: 'Irreversible complete purge of local investigation state and evidence caches.',
          requiredConfirmationText: 'PURGE ALL',
          warningMessage:
            'All reconstructed provenance graphs, cryptographic hashes, timeline nodes, and local session caches will be zeroized. This cannot be undone.',
          buttonLabel: 'Execute Zero-Trace Wipe',
          icon: Database,
        };
      case 'revoke_all':
        return {
          title: 'Emergency Global Permission Kill-Switch',
          description: 'Sever all external connections and purge stored source authorization tokens.',
          requiredConfirmationText: 'REVOKE ALL',
          warningMessage:
            'All connector status flags will immediately transition to REVOKED. Active session tokens and cached API headers will be destroyed.',
          buttonLabel: 'Revoke All Access Tokens',
          icon: ShieldAlert,
        };
    }
  };

  const config = getModalConfig();
  const Icon = config.icon;
  const isConfirmed = confirmationInput.trim().toUpperCase() === config.requiredConfirmationText;

  const handleExecute = async () => {
    if (!isConfirmed) {
      setError(`Please type "${config.requiredConfirmationText}" to verify your intent.`);
      return;
    }

    try {
      setIsProcessing(true);
      setError(null);

      if (actionType === 'delete_selected' && targetTraceId) {
        await traceStore.deleteTrace(targetTraceId);
        retentionManager.deleteSelectedTrace(targetTraceId, 'object');
        if (onSuccess) onSuccess(`Trace '${targetTraceId}' securely shredded.`);
      } else if (actionType === 'delete_all') {
        await traceStore.clearAll();
        retentionManager.deleteAllTraceData();
        if (onSuccess) onSuccess(`Workspace reset complete. All local traces purged.`);
      } else if (actionType === 'revoke_all') {
        retentionManager.revokeAllPermissions();
        if (onSuccess) onSuccess(`Global kill-switch executed. All source tokens revoked.`);
      }

      setConfirmationInput('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="md"
      title={
        <div className="flex items-center gap-2.5 text-rose-400">
          <Icon size={20} />
          <span>{config.title}</span>
        </div>
      }
      description={config.description}
    >
      <div className="space-y-5">
        {/* Warning Callout */}
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs space-y-2">
          <div className="flex items-center gap-2 text-rose-400 font-bold uppercase tracking-wider font-mono">
            <AlertTriangle size={15} />
            <span>Destructive Action Confirmation</span>
          </div>
          <p className="text-zinc-300 leading-relaxed">{config.warningMessage}</p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Confirmation Text Input */}
        <div className="space-y-2 text-xs">
          <label className="text-zinc-300 block font-medium">
            Type <strong className="text-white font-mono">{config.requiredConfirmationText}</strong> below to confirm:
          </label>
          <input
            type="text"
            value={confirmationInput}
            onChange={(e) => setConfirmationInput(e.target.value)}
            placeholder={config.requiredConfirmationText}
            className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono placeholder-zinc-600 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/10">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={isProcessing}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleExecute}
            disabled={!isConfirmed || isProcessing}
          >
            <Icon size={14} />
            <span>{config.buttonLabel}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
