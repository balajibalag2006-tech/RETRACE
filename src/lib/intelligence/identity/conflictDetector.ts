/**
 * RETRACE Source Conflict Detector
 *
 * Implements Section 16:
 * Detects when multiple observations or sources report incompatible values
 * for the same identity field.
 *
 * Axiom:
 * RETRACE never automatically chooses a winner. Conflict resolution requires explicit human action.
 */

import { TraceObject, Observation, ConflictRecord } from '@/types';

export interface FieldValueRecord {
  sourceId: string;
  sourceName?: string;
  value: string;
  observedAt: string;
}

/**
 * Deterministically scans a trace object and its observations for source conflicts.
 */
export function detectSourceConflicts(
  trace: TraceObject,
  observations: Observation[] = []
): ConflictRecord[] {
  const conflicts: ConflictRecord[] = [];

  if (observations.length < 2) {
    return conflicts;
  }

  // Key identity fields to monitor for conflicts across sources
  const monitoredFields = [
    'visibility',
    'license',
    'default_branch',
    'content_type',
    'status_code',
    'author',
    'canonical_url',
  ];

  for (const field of monitoredFields) {
    const valuesBySource: Map<string, FieldValueRecord> = new Map();

    for (const obs of observations) {
      const meta = obs.metadata || {};
      const val = meta[field];
      if (val !== undefined && val !== null && String(val).trim().length > 0) {
        const strVal = String(val).trim();
        // If another source already reported a value for this field and it differs
        for (const [existingSource, existingRec] of valuesBySource.entries()) {
          if (existingSource !== obs.sourceId && existingRec.value.toLowerCase() !== strVal.toLowerCase()) {
            conflicts.push({
              id: `conflict-${trace.id}-${field}-${existingSource}-${obs.sourceId}`,
              traceObjectId: trace.id,
              field,
              sourceA: existingSource,
              valueA: existingRec.value,
              sourceB: obs.sourceId,
              valueB: strVal,
              detectedAt: new Date().toISOString(),
              status: 'OPEN',
            });
          }
        }
        valuesBySource.set(obs.sourceId, {
          sourceId: obs.sourceId,
          sourceName: obs.sourceName,
          value: strVal,
          observedAt: obs.capturedAt,
        });
      }
    }
  }

  return conflicts;
}
