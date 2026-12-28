'use client';

import React, { useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  Lock,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { PermissionScope, ConnectorStatus } from '@/types/security';
import { CONNECTOR_SCOPES, permissionEngine } from '@/lib/security/permissionEngine';
import { auditLog } from '@/lib/security/auditLog';

interface PermissionConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceId: string | null;
  sourceName: string;
  currentStatus: ConnectorStatus;
  onAuthorizationChanged?: (newStatus: ConnectorStatus) => void;
}

export function PermissionConfirmationModal({
  isOpen,
  onClose,
  sourceId,
  sourceName,
  currentStatus,
  onAuthorizationChanged,
}: PermissionConfirmationModalProps) {
  const scopes: PermissionScope[] = (sourceId && CONNECTOR_SCOPES[sourceId]) || [];

  // Track checked scopes (all required are pre-checked, optional checked by default for convenience)
  const [selectedScopeIds, setSelectedScopeIds] = useState<string[]>(() =>
    scopes.map((s) => s.id)
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!sourceId) return null;

  const toggleScope = (scopeId: string, required: boolean) => {
    if (required) return; // Cannot uncheck required scopes
    setSelectedScopeIds((prev) =>
      prev.includes(scopeId) ? prev.filter((id) => id !== scopeId) : [...prev, scopeId]
    );
  };

  const handleGrantConsent = async () => {
    try {
      setIsSubmitting(true);
      setErrorMessage(null);

      // Verify at least all required scopes are selected
      const missingRequired = scopes.filter(
        (s) => s.required && !selectedScopeIds.includes(s.id)
      );
      if (missingRequired.length > 0) {
        setErrorMessage(`Required scope '${missingRequired[0].name}' must be accepted.`);
        setIsSubmitting(false);
        return;
      }

      // Grant explicit authorization in permission engine
      const consentRecord = permissionEngine.grantAuthorization(
        sourceId,
        selectedScopeIds,
        `Forensic investigation provenance capture for ${sourceName}`,
        'read_only'
      );

      // Emit audit log entry
      auditLog.recordEvent({
        action: 'permission_granted',
        sourceId,
        sourceName,
        dataClassification: 'USER_AUTHORIZED',
        description: `User granted explicit read-only access to '${sourceName}' with ${selectedScopeIds.length} scope(s).`,
        metadata: {
          consentRecordId: consentRecord.id,
          scopesCount: selectedScopeIds.length,
          accessMode: 'read_only',
        },
        status: 'success',
      });

      if (onAuthorizationChanged) {
        onAuthorizationChanged('CONNECTED');
      }
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Authorization failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevoke = () => {
    try {
      permissionEngine.revokeAuthorization(sourceId);

      auditLog.recordEvent({
        action: 'permission_revoked',
        sourceId,
        sourceName,
        dataClassification: 'USER_AUTHORIZED',
        description: `User revoked all access permissions for '${sourceName}'.`,
        metadata: {
          revokedAt: new Date().toISOString(),
        },
        status: 'success',
      });

      if (onAuthorizationChanged) {
        onAuthorizationChanged('REVOKED');
      }
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Revocation failed.');
    }
  };

  const isConnected = currentStatus === 'CONNECTED';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="2xl"
      title={
        <div className="flex items-center gap-2.5">
          <div
            className={`w-3 h-3 rounded-full ${
              isConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
            }`}
          />
          <span>
            {isConnected ? 'Manage Permission & Access' : 'Authorize Source Connection'}
          </span>
        </div>
      }
      description={`Review explicit data access boundaries for ${sourceName}. No permission = No access.`}
    >
      <div className="space-y-6">
        {/* Core Creed Banner */}
        <div className="p-4 rounded-2xl bg-[#0c101a] border border-emerald-500/30 text-xs space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold font-mono uppercase tracking-wide">
            <ShieldCheck size={16} />
            <span>Strict Permission Boundary</span>
          </div>
          <p className="text-zinc-300 leading-relaxed">
            RETRACE only processes data from sources you explicitly connect or authorize.
            Access is <strong className="text-white">READ-ONLY</strong> by default. You can
            sever connection and purge tokens at any time.
          </p>
        </div>

        {/* Error Callout */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Granular Scope Boundaries (WHAT WILL / WHY / WHAT WILL NOT) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
            <span>PERMISSIONS REQUESTED ({scopes.length} SCOPES)</span>
            <span>LEAST-PRIVILEGE AUDIT</span>
          </div>

          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {scopes.map((scope) => {
              const isSelected = selectedScopeIds.includes(scope.id);

              return (
                <div
                  key={scope.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    isSelected
                      ? 'bg-zinc-900/60 border-white/15'
                      : 'bg-zinc-950/40 border-white/5 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white">{scope.name}</span>
                        {scope.required && (
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Required
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-zinc-500">
                          [{scope.dataClassification || 'PUBLIC'}]
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">{scope.description}</p>
                    </div>

                    {!isConnected && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={scope.required}
                        onChange={() => toggleScope(scope.id, scope.required)}
                        className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                      />
                    )}
                  </div>

                  {/* Concrete Tri-Part Boundaries */}
                  <div className="mt-3 grid grid-cols-1 gap-2 pt-3 border-t border-white/5 text-[11px]">
                    <div className="flex items-start gap-2 text-emerald-300">
                      <CheckCircle2 size={13} className="shrink-0 mt-0.5 text-emerald-400" />
                      <div>
                        <strong className="text-emerald-400 font-semibold">WHAT will be accessed:</strong>{' '}
                        {scope.whatWillBeAccessed}
                      </div>
                    </div>

                    <div className="flex items-start gap-2 text-sky-300">
                      <Info size={13} className="shrink-0 mt-0.5 text-sky-400" />
                      <div>
                        <strong className="text-sky-400 font-semibold">WHY it is needed:</strong>{' '}
                        {scope.whyNeeded}
                      </div>
                    </div>

                    <div className="flex items-start gap-2 text-rose-300">
                      <XCircle size={13} className="shrink-0 mt-0.5 text-rose-400" />
                      <div>
                        <strong className="text-rose-400 font-semibold">WHAT RETRACE will NOT access:</strong>{' '}
                        {scope.whatWillNotBeAccessed}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Lock size={12} className="text-emerald-400" />
            <span>Never exposes credentials to frontend</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>

            {isConnected ? (
              <Button variant="destructive" size="sm" onClick={handleRevoke}>
                <ShieldAlert size={14} />
                <span>Revoke Access</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={handleGrantConsent}
                disabled={isSubmitting}
              >
                <ShieldCheck size={14} />
                <span>Authorize Explicit Read-Only Access</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
