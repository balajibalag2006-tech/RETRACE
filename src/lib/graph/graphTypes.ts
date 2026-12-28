/**
 * RETRACE Trace Graph & Relationship Intelligence Engine
 *
 * Core Graph Data Model & Controlled Vocabulary.
 *
 * Epistemic Axiom:
 * "Every relationship must have a reason to exist."
 * If a relationship is not directly supported by available evidence,
 * DO NOT create it.
 */

import { EpistemicState } from '@/types/security';

/**
 * Controlled Graph Node Types
 * Minimum supported: TRACE_OBJECT, SOURCE, EVIDENCE, EVENT, REVISION, PERSON, WEBSITE, IDENTIFIER
 */
export type GraphNodeType =
  | 'TRACE_OBJECT'
  | 'SOURCE'
  | 'EVIDENCE'
  | 'EVENT'
  | 'REVISION'
  | 'PERSON'
  | 'WEBSITE'
  | 'IDENTIFIER'
  | 'IDENTITY';

/**
 * Controlled Relationship Vocabulary
 * Free-text relationship types are strictly forbidden.
 */
export type RelationshipType =
  | 'HAS_EVIDENCE'
  | 'HAS_EVENT'
  | 'HAS_REVISION'
  | 'EDITED_BY'
  | 'SUPPORTED_BY'
  | 'DERIVED_FROM'
  | 'OBSERVED_FROM'
  | 'REFERENCES'
  | 'HAS_IDENTIFIER';

export type GraphEpistemicState = EpistemicState;

/**
 * Normalized Graph Node
 */
export interface GraphNode {
  id: string;
  label: string;
  nodeType: GraphNodeType;
  type?: string; // legacy demo compat
  verificationStatus?: string; // legacy demo compat
  subtitle?: string;
  traceObjectId?: string;
  sourceId?: string;
  epistemicState: GraphEpistemicState;
  observedAt?: string;
  capturedAt?: string;
  eventTime?: string;
  isDemo: boolean;
  metadata?: Record<string, string | number | boolean | null | undefined>;

  // Forensic metadata properties
  author?: string;
  comment?: string;
  byteSize?: number;
  hash?: string;
  sha256?: string;
  externalId?: string;
  uri?: string;
  canonicalUrl?: string;
  evidenceCount?: number;
  eventCount?: number;
  relatedNodeCount?: number;

  // Topological Coordinates (SVG / Visual Canvas)
  x?: number;
  y?: number;
  depth?: number;
}

/**
 * Evidence-Backed Graph Edge
 * Every edge represents a provenance path backed by source evidence.
 */
export interface GraphEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  sourceNodeId?: string;
  targetNodeId?: string;
  relationshipType: RelationshipType;
  type?: string;
  sourceEvidenceIds: string[];
  epistemicState: GraphEpistemicState;
  createdAt: string;
  confidence?: number; // 0.0 - 1.0
  label?: string;
  isDemo: boolean;
  traceObjectId?: string;
  reason?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export interface TraceSubgraph {
  traceObjectId: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphStats {
  nodeCount: number;
  relationshipCount: number;
  evidenceBackedRelationshipCount: number;
}

export interface GraphFilterState {
  nodeType: 'ALL' | GraphNodeType;
  relationshipType: 'ALL' | RelationshipType;
  epistemicState: 'ALL' | GraphEpistemicState;
  maxDepth: number;
  searchQuery: string;
}
