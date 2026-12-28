/**
 * RETRACE Investigation Case Engine
 *
 * Implements Step 7 Section 8:
 * Local-first investigation case workspace management, activity tracking,
 * and lifecycle transitions (OPEN, PAUSED, CLOSED).
 */

import {
  InvestigationCase,
  CaseStatus,
  CaseActivityEntry,
} from './investigationTypes';

/**
 * Creates a new investigation case.
 */
export function createInvestigationCase(params: {
  id?: string;
  title: string;
  objective: string;
  associatedTraceIds?: string[];
  selectedEvidenceIds?: string[];
  notes?: string;
  isDemo?: boolean;
}): InvestigationCase {
  if (!params.title || params.title.trim().length === 0) {
    throw new Error('Case title cannot be empty.');
  }

  const now = new Date().toISOString();
  const caseId = params.id || `case-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const initialActivity: CaseActivityEntry = {
    id: `act-${Date.now()}-1`,
    timestamp: now,
    action: 'CASE_CREATED',
    description: `Investigation case '${params.title.trim()}' initiated.`,
    actor: 'USER',
  };

  return {
    id: caseId,
    title: params.title.trim(),
    objective: (params.objective || '').trim(),
    status: 'OPEN',
    associatedTraceIds: params.associatedTraceIds || [],
    selectedEvidenceIds: params.selectedEvidenceIds || [],
    relatedClaimIds: [],
    relatedConflictIds: [],
    notes: (params.notes || '').trim(),
    createdAt: now,
    updatedAt: now,
    activityLog: [initialActivity],
    isDemo: params.isDemo || false,
  };
}

/**
 * Appends an activity log entry to a case.
 */
export function appendCaseActivity(
  investigation: InvestigationCase,
  action: CaseActivityEntry['action'],
  description: string,
  actor = 'USER'
): InvestigationCase {
  const newEntry: CaseActivityEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    action,
    description,
    actor,
  };

  return {
    ...investigation,
    updatedAt: newEntry.timestamp,
    activityLog: [newEntry, ...investigation.activityLog],
  };
}

/**
 * Transitions case status.
 */
export function updateCaseStatus(
  investigation: InvestigationCase,
  newStatus: CaseStatus,
  reason?: string
): InvestigationCase {
  const updated = appendCaseActivity(
    {
      ...investigation,
      status: newStatus,
    },
    'STATUS_CHANGED',
    `Status transitioned from ${investigation.status} to ${newStatus}.${reason ? ` Reason: ${reason}` : ''}`
  );
  return updated;
}

/**
 * Links a trace object to a case.
 */
export function linkTraceToCase(
  investigation: InvestigationCase,
  traceId: string
): InvestigationCase {
  if (investigation.associatedTraceIds.includes(traceId)) {
    return investigation;
  }
  const updatedTraces = [...investigation.associatedTraceIds, traceId];
  return appendCaseActivity(
    {
      ...investigation,
      associatedTraceIds: updatedTraces,
    },
    'TRACE_LINKED',
    `Trace object '${traceId}' linked to investigation.`
  );
}

/**
 * Unlinks a trace object from a case.
 */
export function unlinkTraceFromCase(
  investigation: InvestigationCase,
  traceId: string
): InvestigationCase {
  const updatedTraces = investigation.associatedTraceIds.filter((id) => id !== traceId);
  return appendCaseActivity(
    {
      ...investigation,
      associatedTraceIds: updatedTraces,
    },
    'TRACE_UNLINKED',
    `Trace object '${traceId}' unlinked from investigation.`
  );
}

/**
 * Adds an evidence item to a case.
 */
export function addEvidenceToCase(
  investigation: InvestigationCase,
  evidenceId: string
): InvestigationCase {
  if (investigation.selectedEvidenceIds.includes(evidenceId)) {
    return investigation;
  }
  const updated = [...investigation.selectedEvidenceIds, evidenceId];
  return appendCaseActivity(
    {
      ...investigation,
      selectedEvidenceIds: updated,
    },
    'EVIDENCE_ADDED',
    `Evidence record '${evidenceId}' added to case dossier.`
  );
}

/**
 * Removes an evidence item from a case.
 */
export function removeEvidenceFromCase(
  investigation: InvestigationCase,
  evidenceId: string
): InvestigationCase {
  const updated = investigation.selectedEvidenceIds.filter((id) => id !== evidenceId);
  return appendCaseActivity(
    {
      ...investigation,
      selectedEvidenceIds: updated,
    },
    'EVIDENCE_REMOVED',
    `Evidence record '${evidenceId}' removed from case dossier.`
  );
}
