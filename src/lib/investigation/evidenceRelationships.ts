/**
 * RETRACE Evidence Relationships Engine
 *
 * Manages relationships between evidence items, claims, and trace objects:
 * SUPPORTS, CONTRADICTS, DERIVED_FROM, CORROBORATES, REFERENCES, RELATED_TO.
 *
 * Epistemic Guard:
 * Two records sharing the same underlying source ID or origin cannot be counted
 * as independent corroboration.
 */

import { EvidenceItem } from '@/types';
import {
  EvidenceRelationship,
  EvidenceRelationshipType,
  CorroborationCheckResult,
  RelationshipOrigin,
} from './investigationTypes';

/**
 * Checks whether two evidence records provide independent corroboration.
 * Records deriving from the same source (e.g. multiple edits by the same Wikipedia page,
 * or two commits in the same GitHub repo) are not independent.
 */
export function checkIndependentCorroboration(
  evA: EvidenceItem,
  evB: EvidenceItem
): CorroborationCheckResult {
  if (evA.id === evB.id) {
    return {
      isIndependent: false,
      sharedSourceId: evA.sourceId,
      reason: 'Identical evidence item cannot corroborate itself.',
      sourceA: evA.sourceId,
      sourceB: evB.sourceId,
    };
  }

  // Normalized source comparison
  const srcA = (evA.sourceId || '').toUpperCase().trim();
  const srcB = (evB.sourceId || '').toUpperCase().trim();

  if (srcA === srcB && srcA.length > 0) {
    return {
      isIndependent: false,
      sharedSourceId: evA.sourceId,
      reason: `Both records originate from the same source (${evA.sourceId}). Intra-source repetition is not independent corroboration.`,
      sourceA: evA.sourceId,
      sourceB: evB.sourceId,
    };
  }

  // Check external identifiers if present (e.g., same repository or same page)
  if (evA.uri && evB.uri && evA.uri === evB.uri) {
    return {
      isIndependent: false,
      sharedSourceId: evA.uri,
      reason: `Both records point to the exact same URI (${evA.uri}).`,
      sourceA: evA.sourceId,
      sourceB: evB.sourceId,
    };
  }

  return {
    isIndependent: true,
    sharedSourceId: null,
    reason: `Independent sources: ${evA.sourceId} vs ${evB.sourceId}.`,
    sourceA: evA.sourceId,
    sourceB: evB.sourceId,
  };
}

/**
 * Creates an evidence relationship.
 */
export function createEvidenceRelationship(params: {
  id?: string;
  sourceId: string;
  sourceType: 'evidence' | 'claim' | 'trace';
  targetId: string;
  targetType: 'evidence' | 'claim' | 'trace';
  relationshipType: EvidenceRelationshipType;
  supportingEvidenceIds?: string[];
  provenance?: string[];
  epistemicState?: 'OBSERVED' | 'VERIFIED' | 'INFERRED' | 'UNKNOWN';
  origin?: RelationshipOrigin;
  derivationRule?: string;
  userExplanation?: string;
  isDemo?: boolean;
}): EvidenceRelationship {
  const origin = params.origin || 'USER_ASSERTION';
  // User assertions default to INFERRED or OBSERVED unless independently verified
  const epistemicState =
    params.epistemicState || (origin === 'USER_ASSERTION' ? 'INFERRED' : 'OBSERVED');

  return {
    id: params.id || `rel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sourceId: params.sourceId,
    sourceType: params.sourceType,
    targetId: params.targetId,
    targetType: params.targetType,
    relationshipType: params.relationshipType,
    supportingEvidenceIds: params.supportingEvidenceIds || [],
    provenance: params.provenance || [`Relationship created as ${origin}`],
    epistemicState,
    origin,
    derivationRule: params.derivationRule,
    userExplanation: params.userExplanation,
    createdAt: new Date().toISOString(),
    isDemo: params.isDemo || false,
  };
}

/**
 * Validates relationship integrity to prevent orphaned relationships.
 */
export function validateEvidenceRelationship(
  rel: EvidenceRelationship,
  validIds: Set<string>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!rel.sourceId || !validIds.has(rel.sourceId)) {
    errors.push(`Orphaned relationship: source ID '${rel.sourceId}' does not exist.`);
  }

  if (!rel.targetId || !validIds.has(rel.targetId)) {
    errors.push(`Orphaned relationship: target ID '${rel.targetId}' does not exist.`);
  }

  if (rel.sourceId === rel.targetId) {
    errors.push(`Invalid self-referencing relationship: source and target are identical ('${rel.sourceId}').`);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Filters out orphaned relationships when a target entity is deleted.
 */
export function pruneOrphanedRelationships(
  relationships: EvidenceRelationship[],
  deletedId: string
): EvidenceRelationship[] {
  return relationships.filter(
    (rel) =>
      rel.sourceId !== deletedId &&
      rel.targetId !== deletedId &&
      !rel.supportingEvidenceIds.includes(deletedId)
  );
}
