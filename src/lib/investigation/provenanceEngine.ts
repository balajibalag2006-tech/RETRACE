/**
 * RETRACE Evidence Provenance Engine
 *
 * Tracks, preserves, and inspects evidence provenance chains.
 *
 * Critical Epistemic Axiom:
 * A matching cryptographic hash (SHA-256) proves byte-integrity—that the data
 * has not altered since hashing. It DOES NOT prove source authenticity, real-world
 * factual truth, or historical trustworthiness.
 */

import { EvidenceItem, TraceObject } from '@/types';
import {
  EvidenceProvenance,
  EvidenceClassification,
  EvidenceAcquisitionMethod,
  EvidenceValidationStatus,
  ContentStorageState,
} from './investigationTypes';

export const SHA256_INTEGRITY_DISCLAIMER =
  'Matching SHA-256 digest confirms byte-level integrity against the captured record. It does not establish origin authenticity or historical truth.';

/**
 * Deterministically classifies evidence into original record, derived summary, or user annotation.
 */
export function classifyEvidenceRecord(item: EvidenceItem): EvidenceClassification {
  const type = (item.evidenceType || '').toLowerCase();
  const summary = (item.rawPayloadSummary || '').toLowerCase();

  if (
    summary.includes('user note') ||
    summary.includes('manual annotation') ||
    type.includes('annotation') ||
    type.includes('user_comment')
  ) {
    return 'USER_ANNOTATION';
  }

  if (
    summary.includes('diff') ||
    summary.includes('aggregated') ||
    summary.includes('derived') ||
    summary.includes('relationship') ||
    type.includes('summary')
  ) {
    return 'DERIVED_SUMMARY';
  }

  return 'ORIGINAL_RECORD';
}

/**
 * Determines whether raw content is stored locally, is metadata-only, or unavailable.
 */
export function determineContentStorageState(item: EvidenceItem): ContentStorageState {
  // If explicitly flagged unavailable
  if (item.integrityStatus === 'UNAVAILABLE' || item.integrityStatus === 'MISSING') {
    return 'UNAVAILABLE';
  }

  // If item has a local URI or non-empty size/byteSize indicating blob retention
  if (item.uri && !item.uri.startsWith('http')) {
    return 'LOCALLY_STORED';
  }

  // If only hash, headers, or metadata summary exist
  return 'METADATA_ONLY';
}

/**
 * Infers evidence acquisition method based on source ID and evidence type.
 */
export function inferAcquisitionMethod(item: EvidenceItem): EvidenceAcquisitionMethod {
  const src = (item.sourceId || '').toUpperCase();
  const type = (item.evidenceType || '').toLowerCase();

  if (src.includes('USER_PROVIDED') || type.includes('user_file')) {
    return 'direct_upload';
  }
  if (src.includes('WIKIPEDIA') || src.includes('GITHUB') || type.includes('revision') || type.includes('commit')) {
    return 'automated_connector_sync';
  }
  if (src.includes('PUBLIC_WEB') || type.includes('snapshot') || type.includes('metadata')) {
    return 'user_snapshot';
  }
  if (type.includes('summary') || type.includes('aggregate')) {
    return 'derived_aggregation';
  }
  return 'manual_entry';
}

/**
 * Builds a comprehensive EvidenceProvenance descriptor from an EvidenceItem.
 */
export function buildEvidenceProvenance(
  item: EvidenceItem,
  trace?: TraceObject | null
): EvidenceProvenance {
  const classification = classifyEvidenceRecord(item);
  const storageState = determineContentStorageState(item);
  const acquisitionMethod = inferAcquisitionMethod(item);

  // Provenance chain preservation
  const rawChain = Array.isArray(item.provenanceChain) ? [...item.provenanceChain] : [];
  if (rawChain.length === 0) {
    rawChain.push(`Captured via ${item.sourceName || item.sourceId} at ${item.capturedAt}`);
  }

  const associatedTraceIds: string[] = [];
  if (item.traceObjectId) {
    associatedTraceIds.push(item.traceObjectId);
  }
  if (trace && !associatedTraceIds.includes(trace.id)) {
    associatedTraceIds.push(trace.id);
  }

  // Determine validation status safely
  let validationStatus: EvidenceValidationStatus = 'UNVALIDATED';
  if (item.verificationStatus === 'verified') {
    validationStatus = 'VALID';
  } else if (item.verificationStatus === 'observed') {
    validationStatus = 'UNVALIDATED';
  }

  // Clean URI / URL
  const originalUrl =
    item.uri && (item.uri.startsWith('http://') || item.uri.startsWith('https://'))
      ? item.uri
      : trace?.canonicalUrl || null;

  const originalFilename =
    item.mimeType && item.rawPayloadSummary?.includes('filename:')
      ? item.rawPayloadSummary.split('filename:')[1]?.trim()
      : trace?.name && trace.objectType === 'FILE'
        ? trace.name
        : null;

  return {
    evidenceId: item.id,
    evidenceType: item.evidenceType,
    associatedTraceObjectIds: associatedTraceIds,
    sourceId: item.sourceId,
    sourceEventId: item.externalRevisionId || null,
    originalSourceUrl: originalUrl,
    capturedAt: item.capturedAt,
    sourceTimestamp: item.eventTime || null,
    acquisitionMethod,
    originalFilename,
    contentType: item.mimeType || null,
    byteSize: item.byteSize || item.size || null,
    sha256: item.sha256 || item.hash || null,
    parentEvidenceIds: [],
    derivedEvidenceIds: [],
    permissionScope: 'read_public',
    authorizedAt: item.capturedAt,
    epistemicState: item.epistemicState || 'OBSERVED',
    validationStatus,
    classification,
    storageState,
    isDeleted: false,
    integrityNotice: SHA256_INTEGRITY_DISCLAIMER,
  };
}

/**
 * Filter evidence records deterministically.
 */
export interface EvidenceFilterOptions {
  searchQuery?: string;
  sourceId?: string;
  evidenceType?: string;
  classification?: EvidenceClassification | 'ALL';
  epistemicState?: string;
  validationStatus?: string;
  storageState?: ContentStorageState | 'ALL';
  sortBy?: 'capturedAt' | 'eventTime' | 'evidenceType' | 'id';
  sortDirection?: 'asc' | 'desc';
}

export function filterAndSortEvidence(
  items: EvidenceItem[],
  options: EvidenceFilterOptions
): EvidenceItem[] {
  let filtered = [...items];

  if (options.searchQuery && options.searchQuery.trim().length > 0) {
    const q = options.searchQuery.trim().toLowerCase();
    filtered = filtered.filter((item) => {
      return (
        item.id.toLowerCase().includes(q) ||
        (item.sourceName || '').toLowerCase().includes(q) ||
        (item.sourceId || '').toLowerCase().includes(q) ||
        (item.rawPayloadSummary || '').toLowerCase().includes(q) ||
        (item.sha256 || item.hash || '').toLowerCase().includes(q) ||
        (item.author || '').toLowerCase().includes(q) ||
        (item.comment || '').toLowerCase().includes(q)
      );
    });
  }

  if (options.sourceId && options.sourceId !== 'all') {
    filtered = filtered.filter((i) => i.sourceId === options.sourceId);
  }

  if (options.evidenceType && options.evidenceType !== 'all') {
    filtered = filtered.filter((i) => i.evidenceType === options.evidenceType);
  }

  if (options.classification && options.classification !== 'ALL') {
    filtered = filtered.filter((i) => classifyEvidenceRecord(i) === options.classification);
  }

  if (options.epistemicState && options.epistemicState !== 'all') {
    filtered = filtered.filter((i) => i.epistemicState === options.epistemicState);
  }

  if (options.storageState && options.storageState !== 'ALL') {
    filtered = filtered.filter((i) => determineContentStorageState(i) === options.storageState);
  }

  const sortBy = options.sortBy || 'capturedAt';
  const dir = options.sortDirection === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    let valA = '';
    let valB = '';

    if (sortBy === 'capturedAt') {
      valA = a.capturedAt || '';
      valB = b.capturedAt || '';
    } else if (sortBy === 'eventTime') {
      valA = a.eventTime || '';
      valB = b.eventTime || '';
    } else if (sortBy === 'evidenceType') {
      valA = a.evidenceType || '';
      valB = b.evidenceType || '';
    } else {
      valA = a.id || '';
      valB = b.id || '';
    }

    if (valA === valB) {
      return a.id.localeCompare(b.id) * dir;
    }
    return valA.localeCompare(valB) * dir;
  });

  return filtered;
}
