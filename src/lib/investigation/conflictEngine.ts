/**
 * RETRACE Conflict & Contradiction Investigation Engine
 *
 * Scans, reviews, and resolves contradictions between source observations.
 *
 * Epistemic Axiom:
 * A user resolution is a documented human choice/decision, NOT empirical proof
 * that the chosen value is objectively true. The original conflicting evidence
 * must be preserved in perpetuity.
 */

import { TraceObject, Observation, ConflictRecord, EvidenceItem } from '@/types';
import { ExtendedConflictRecord, ConflictInvestigationStatus } from './investigationTypes';

/**
 * Enhanced contradiction scanner across trace observations and evidence records.
 */
export function scanDetailedConflicts(
  trace: TraceObject,
  observations: Observation[] = [],
  evidenceItems: EvidenceItem[] = []
): ExtendedConflictRecord[] {
  const conflicts: ExtendedConflictRecord[] = [];

  if (observations.length < 2 && evidenceItems.length < 2) {
    return conflicts;
  }

  // Key fields to compare
  const monitoredFields = [
    'visibility',
    'license',
    'default_branch',
    'content_type',
    'status_code',
    'author',
    'canonical_url',
    'version',
    'title',
    'hash',
  ];

  // Helper map: evidence by source & field if available
  const evidenceBySource: Map<string, EvidenceItem> = new Map();
  for (const ev of evidenceItems) {
    evidenceBySource.set(ev.sourceId, ev);
  }

  // Group observation values by field
  for (const field of monitoredFields) {
    const records: Array<{
      sourceId: string;
      value: string;
      timestamp: string | null;
      evidenceId?: string;
    }> = [];

    for (const obs of observations) {
      const meta = obs.metadata || {};
      const val = meta[field];
      if (val !== undefined && val !== null && String(val).trim().length > 0) {
        records.push({
          sourceId: obs.sourceId,
          value: String(val).trim(),
          timestamp: obs.sourceEventTime || obs.capturedAt,
          evidenceId: obs.evidenceIds?.[0] || evidenceBySource.get(obs.sourceId)?.id,
        });
      }
    }

    // Compare each pair
    for (let i = 0; i < records.length; i++) {
      for (let j = i + 1; j < records.length; j++) {
        const a = records[i];
        const b = records[j];

        if (a.sourceId !== b.sourceId && a.value.toLowerCase() !== b.value.toLowerCase()) {
          const differingTimestamps = Boolean(a.timestamp && b.timestamp && a.timestamp !== b.timestamp);
          const differingScope = a.sourceId.includes('FILE') !== b.sourceId.includes('FILE');
          const differingSemantics = field === 'canonical_url' || field === 'content_type';

          let explanation = `Source '${a.sourceId}' reported '${a.value}', while source '${b.sourceId}' reported '${b.value}'.`;
          if (differingTimestamps) {
            explanation += ' The observations correspond to different recorded timestamps, suggesting historical alteration.';
          } else {
            explanation += ' Both observations occurred at equivalent times, indicating a direct factual contradiction.';
          }

          conflicts.push({
            id: `conflict-${trace.id}-${field}-${a.sourceId}-${b.sourceId}`,
            traceObjectId: trace.id,
            field,
            sourceA: a.sourceId,
            valueA: a.value,
            timestampA: a.timestamp,
            evidenceIdA: a.evidenceId,
            sourceB: b.sourceId,
            valueB: b.value,
            timestampB: b.timestamp,
            evidenceIdB: b.evidenceId,
            detectedAt: new Date().toISOString(),
            status: 'OPEN',
            explanation,
            differingTimestamps,
            differingScope,
            differingSemantics,
          });
        }
      }
    }
  }

  return conflicts;
}

/**
 * Upgrades a legacy ConflictRecord to an ExtendedConflictRecord.
 */
export function upgradeLegacyConflict(c: ConflictRecord): ExtendedConflictRecord {
  return {
    id: c.id,
    traceObjectId: c.traceObjectId,
    field: c.field,
    sourceA: c.sourceA,
    valueA: c.valueA,
    timestampA: null,
    sourceB: c.sourceB,
    valueB: c.valueB,
    timestampB: null,
    detectedAt: c.detectedAt,
    status: (c.status === 'RESOLVED' ? 'RESOLVED' : c.status === 'ACKNOWLEDGED' ? 'REVIEWED' : 'OPEN') as ConflictInvestigationStatus,
    explanation: `Conflict between ${c.sourceA} and ${c.sourceB} regarding field '${c.field}'.`,
    differingTimestamps: false,
    differingScope: false,
    differingSemantics: false,
    resolutionNote: c.resolutionNote,
    resolvedAt: c.resolvedAt,
  };
}

/**
 * Transitions conflict status to REVIEWED.
 */
export function reviewConflict(conflict: ExtendedConflictRecord): ExtendedConflictRecord {
  return {
    ...conflict,
    status: 'REVIEWED',
  };
}

/**
 * Resolves a conflict with an explicit user explanation.
 * Does not overwrite or delete the conflicting data.
 */
export function resolveConflict(
  conflict: ExtendedConflictRecord,
  resolutionNote: string,
  userChoiceExplanation?: string
): ExtendedConflictRecord {
  if (!resolutionNote || resolutionNote.trim().length === 0) {
    throw new Error('Conflict resolution requires an explicit explanatory note.');
  }

  const note = userChoiceExplanation
    ? `${resolutionNote.trim()} [Choice rationale: ${userChoiceExplanation.trim()}]`
    : resolutionNote.trim();

  return {
    ...conflict,
    status: 'RESOLVED',
    resolutionNote: note,
    resolvedAt: new Date().toISOString(),
    resolvedBy: 'USER',
  };
}

/**
 * Marks a conflict as explicitly UNRESOLVED when investigation cannot establish a resolution.
 */
export function markConflictUnresolved(
  conflict: ExtendedConflictRecord,
  explanation: string
): ExtendedConflictRecord {
  return {
    ...conflict,
    status: 'UNRESOLVED',
    resolutionNote: explanation,
    resolvedAt: new Date().toISOString(),
  };
}

/**
 * Reopens a previously resolved or reviewed conflict.
 */
export function reopenConflict(
  conflict: ExtendedConflictRecord,
  reopenReason?: string
): ExtendedConflictRecord {
  return {
    ...conflict,
    status: 'OPEN',
    resolutionNote: reopenReason
      ? `Reopened: ${reopenReason} (Previous note: ${conflict.resolutionNote || 'none'})`
      : undefined,
    resolvedAt: undefined,
    resolvedBy: undefined,
  };
}
