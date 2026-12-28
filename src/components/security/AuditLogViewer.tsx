'use client';

import React, { useState } from 'react';
import {
  Search,
  Filter,
  Download,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AccessAuditEvent, AuditAction } from '@/types/security';
import { auditLog } from '@/lib/security/auditLog';
import { formatDate } from '@/lib/utils';

export function AuditLogViewer() {
  const [events, setEvents] = useState<AccessAuditEvent[]>(() => auditLog.getEvents());
  const [selectedAction, setSelectedAction] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadEvents = () => {
    setEvents(auditLog.getEvents());
  };

  const handleExportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(events, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `retrace-audit-trail-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    setFeedback('Audit trail JSON bundle downloaded.');
    setTimeout(() => setFeedback(null), 3000);
  };

  const filteredEvents = events.filter((e) => {
    if (selectedAction !== 'all' && e.action !== selectedAction) return false;
    if (
      searchQuery &&
      !`${e.action} ${e.description} ${e.actor} ${e.sourceName || ''} ${e.targetResourceId || ''}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const getActionBadgeColor = (action: AuditAction) => {
    switch (action) {
      case 'permission_granted':
      case 'source_connected':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'permission_revoked':
      case 'data_deleted':
        return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
      case 'evidence_created':
      case 'data_imported':
        return 'text-sky-400 bg-sky-500/10 border-sky-500/20';
      case 'evidence_viewed':
        return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
      case 'data_exported':
        return 'text-purple-400 bg-purple-500/10 border-purple-500/20';
      case 'security_setting_changed':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      default:
        return 'text-zinc-400 bg-zinc-500/10 border-zinc-500/20';
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-[#0c0e15] border border-white/5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/5">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-emerald-400" />
            <h2 className="text-base font-bold text-white">Access & Security Audit Trail</h2>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Tamper-evident chronological log of sensitive actions. Zero raw credentials stored.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadEvents}>
            <RefreshCw size={13} />
            <span>Refresh</span>
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportJson}>
            <Download size={13} />
            <span>Export Log</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-zinc-900 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search audit descriptions, actors, or resources..."
            className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-emerald-500/40"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter size={14} className="text-zinc-500 shrink-0" />
          <select
            value={selectedAction}
            onChange={(e) => setSelectedAction(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500/40"
          >
            <option value="all">All Actions ({events.length})</option>
            <option value="permission_granted">Permission Granted</option>
            <option value="permission_revoked">Permission Revoked</option>
            <option value="source_connected">Source Connected</option>
            <option value="evidence_created">Evidence Created</option>
            <option value="evidence_viewed">Evidence Viewed</option>
            <option value="data_imported">Data Imported</option>
            <option value="data_exported">Data Exported</option>
            <option value="data_deleted">Data Deleted</option>
            <option value="security_setting_changed">Security Setting Changed</option>
          </select>
        </div>
      </div>

      {/* Audit Events List */}
      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
        {filteredEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500 border border-dashed border-white/5 rounded-2xl">
            No audit records match the current filter criteria.
          </div>
        ) : (
          filteredEvents.map((event) => (
            <div
              key={event.id}
              className="p-3.5 rounded-2xl bg-zinc-900/50 border border-white/5 hover:border-white/10 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`font-mono text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${getActionBadgeColor(
                      event.action
                    )}`}
                  >
                    {event.action.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    [{event.dataClassification}]
                  </span>
                  {event.status === 'success' ? (
                    <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                      <CheckCircle2 size={11} /> OK
                    </span>
                  ) : (
                    <span className="text-[10px] text-rose-400 font-mono flex items-center gap-1">
                      <XCircle size={11} /> {event.status.toUpperCase()}
                    </span>
                  )}
                </div>

                <p className="text-zinc-200 text-xs leading-relaxed">{event.description}</p>

                {event.metadata && Object.keys(event.metadata).length > 0 && (
                  <div className="font-mono text-[10px] text-zinc-400 flex items-center gap-2 flex-wrap">
                    <span>Details:</span>
                    {Object.entries(event.metadata).map(([k, v]) => (
                      <span key={k} className="bg-zinc-800/60 px-1.5 py-0.5 rounded text-zinc-300">
                        {k}={String(v)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="shrink-0 text-right sm:text-right font-mono text-[11px] text-zinc-500">
                <div>{formatDate(event.timestamp)}</div>
                <div className="text-[10px] text-zinc-600">Actor: {event.actor}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
