'use client';

import React from 'react';
import { Filter, RotateCcw, Calendar, Search } from 'lucide-react';
import {
  DEFAULT_HISTORY_FILTER_STATE,
  UniversalHistoryFilterState,
} from '@/lib/history/universalHistoryTypes';

interface UniversalHistorySelectorProps {
  filters: UniversalHistoryFilterState;
  onChange: (next: UniversalHistoryFilterState) => void;
  totalStoredCount: number;
  totalMatchingCount: number;
  displayedCount: number;
  availableSources?: string[];
  availableEventTypes?: string[];
  showRevisionFilter?: boolean;
  showContributorFilter?: boolean;
}

export function UniversalHistorySelector({
  filters,
  onChange,
  totalStoredCount,
  totalMatchingCount,
  displayedCount,
  availableSources = [],
  availableEventTypes = [],
  showRevisionFilter = true,
  showContributorFilter = true,
}: UniversalHistorySelectorProps) {
  const update = (patch: Partial<UniversalHistoryFilterState>) => {
    onChange({ ...filters, ...patch });
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
          <Filter size={14} />
          <span>UNIVERSAL HISTORY SELECTOR</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-400">
          <span>
            Showing <strong className="text-white">{displayedCount}</strong> of{' '}
            <strong className="text-white">{totalMatchingCount}</strong> matching
            {totalMatchingCount !== totalStoredCount ? ` (${totalStoredCount} stored)` : ''}
          </span>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_HISTORY_FILTER_STATE)}
            className="inline-flex items-center gap-1 text-zinc-400 hover:text-white transition-colors"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>
      </div>

      {/* Display Limit vs Data Retrieval Notice */}
      <div className="text-[10px] font-mono text-zinc-500">
        Display filter only — changing this window never truncates or deletes stored vault history.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Record Window */}
        <label className="space-y-1 text-[11px] text-zinc-400">
          <span className="font-mono uppercase text-[10px]">Show Records</span>
          <select
            value={filters.recordWindow}
            onChange={(e) =>
              update({ recordWindow: e.target.value as UniversalHistoryFilterState['recordWindow'] })
            }
            className="w-full rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="latest_10">Latest 10</option>
            <option value="latest_20">Latest 20</option>
            <option value="latest_50">Latest 50</option>
            <option value="latest_100">Latest 100</option>
            <option value="latest_500">Latest 500</option>
            <option value="latest_1000">Latest 1000</option>
            <option value="earliest_10">Earliest 10</option>
            <option value="earliest_50">Earliest 50</option>
            <option value="all">All Available History</option>
            <option value="custom">Custom Count…</option>
          </select>
        </label>

        {/* Date Filter */}
        <label className="space-y-1 text-[11px] text-zinc-400">
          <span className="font-mono uppercase text-[10px] flex items-center gap-1">
            <Calendar size={10} /> Date Filter
          </span>
          <select
            value={filters.datePreset}
            onChange={(e) =>
              update({ datePreset: e.target.value as UniversalHistoryFilterState['datePreset'] })
            }
            className="w-full rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="all_years">All Available Years</option>
            <option value="last_24h">Last 24 Hours</option>
            <option value="last_7d">Last 7 Days</option>
            <option value="last_30d">Last 30 Days</option>
            <option value="last_12m">Last 12 Months</option>
            <option value="specific_date">Specific Date / Time</option>
            <option value="specific_month">Specific Month</option>
            <option value="specific_year">Specific Year</option>
            <option value="custom_range">Custom Date Range</option>
          </select>
        </label>

        {/* Search */}
        <label className="space-y-1 text-[11px] text-zinc-400">
          <span className="font-mono uppercase text-[10px] flex items-center gap-1">
            <Search size={10} /> Search Text
          </span>
          <input
            type="text"
            value={filters.searchQuery || ''}
            onChange={(e) => update({ searchQuery: e.target.value })}
            placeholder="Message, summary, ID…"
            className="w-full rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
          />
        </label>

        {/* Evidence Status */}
        <label className="space-y-1 text-[11px] text-zinc-400">
          <span className="font-mono uppercase text-[10px]">Evidence Status</span>
          <select
            value={filters.evidenceStatus || 'all'}
            onChange={(e) => update({ evidenceStatus: e.target.value })}
            className="w-full rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="all">All Statuses</option>
            <option value="OBSERVED">OBSERVED</option>
            <option value="SOURCE_REPORTED">SOURCE_REPORTED</option>
            <option value="INFERRED">INFERRED</option>
            <option value="VERIFIED">VERIFIED</option>
            <option value="UNKNOWN">UNKNOWN</option>
          </select>
        </label>
      </div>

      {/* Conditional Custom Count Inputs */}
      {filters.recordWindow === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-zinc-400 font-mono text-[10px] uppercase">Custom Window:</span>
          <select
            value={filters.customDirection || 'latest'}
            onChange={(e) => update({ customDirection: e.target.value as 'latest' | 'earliest' })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2 py-1 text-xs text-white"
          >
            <option value="latest">Latest</option>
            <option value="earliest">Earliest</option>
          </select>
          <input
            type="number"
            min={1}
            value={filters.customCount ?? 100}
            onChange={(e) => update({ customCount: Math.max(1, parseInt(e.target.value, 10) || 1) })}
            className="w-28 rounded-lg bg-zinc-900 border border-white/10 px-2 py-1 text-xs text-white font-mono"
            placeholder="e.g. 347"
          />
          <span className="text-zinc-500">records</span>
        </div>
      )}

      {/* Conditional Date Inputs */}
      {filters.datePreset === 'specific_date' && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <input
            type="date"
            value={filters.specificDate || ''}
            onChange={(e) => update({ specificDate: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white"
          />
          <input
            type="time"
            value={filters.specificTime || ''}
            onChange={(e) => update({ specificTime: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white"
          />
        </div>
      )}

      {filters.datePreset === 'specific_month' && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="month"
            value={filters.specificMonth || ''}
            onChange={(e) => update({ specificMonth: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white"
          />
        </div>
      )}

      {filters.datePreset === 'specific_year' && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="number"
            min={1990}
            max={2100}
            placeholder="e.g. 2024"
            value={filters.specificYear || ''}
            onChange={(e) => update({ specificYear: e.target.value })}
            className="w-28 rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white font-mono"
          />
        </div>
      )}

      {filters.datePreset === 'custom_range' && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-zinc-500">From</span>
          <input
            type="date"
            value={filters.rangeStart || ''}
            onChange={(e) => update({ rangeStart: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white"
          />
          <span className="text-zinc-500">to</span>
          <input
            type="date"
            value={filters.rangeEnd || ''}
            onChange={(e) => update({ rangeEnd: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1 text-xs text-white"
          />
        </div>
      )}

      {/* Source-Applicable Secondary Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
        {availableSources.length > 1 && (
          <select
            value={filters.source || 'all'}
            onChange={(e) => update({ source: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="all">All Sources</option>
            {availableSources.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        )}

        {availableEventTypes.length > 1 && (
          <select
            value={filters.eventType || 'all'}
            onChange={(e) => update({ eventType: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="all">All Event Types</option>
            {availableEventTypes.map((et) => (
              <option key={et} value={et}>{et}</option>
            ))}
          </select>
        )}

        {showContributorFilter && (
          <input
            type="text"
            value={filters.contributor || ''}
            onChange={(e) => update({ contributor: e.target.value })}
            placeholder="Filter contributor / editor…"
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-600"
          />
        )}

        {showRevisionFilter && (
          <input
            type="text"
            value={filters.revisionId || ''}
            onChange={(e) => update({ revisionId: e.target.value })}
            placeholder="Revision / commit ID…"
            className="rounded-lg bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-600 font-mono"
          />
        )}
      </div>
    </div>
  );
}
