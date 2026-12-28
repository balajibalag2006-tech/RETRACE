/**
 * RETRACE Graph Integrity & Invariant Validation Engine
 *
 * Enforces Section 18 Graph Integrity Rules:
 * 1. Every edge references existing nodes.
 * 2. Every evidence-backed edge references valid evidence.
 * 3. No duplicate edge IDs.
 * 4. No self-reference (fromNodeId !== toNodeId).
 * 5. No orphan edges.
 * 6. No orphan graph nodes after cascade deletion.
 * 7. Relationship type must belong to controlled vocabulary.
 * 8. Epistemic state must be valid.
 * 9. Demo graph data must never mix with real graph data.
 * 10. Real graph relationships must have provenance.
 */

import {
  GraphNode,
  GraphEdge,
  GraphNodeType,
  RelationshipType,
  GraphEpistemicState,
} from './graphTypes';

export const ALLOWED_NODE_TYPES: ReadonlySet<GraphNodeType> = new Set([
  'TRACE_OBJECT',
  'SOURCE',
  'EVIDENCE',
  'EVENT',
  'REVISION',
  'PERSON',
  'WEBSITE',
  'IDENTIFIER',
  'IDENTITY',
]);

export const ALLOWED_RELATIONSHIP_TYPES: ReadonlySet<RelationshipType> = new Set([
  'HAS_EVIDENCE',
  'HAS_EVENT',
  'HAS_REVISION',
  'EDITED_BY',
  'SUPPORTED_BY',
  'DERIVED_FROM',
  'OBSERVED_FROM',
  'REFERENCES',
  'HAS_IDENTIFIER',
]);

export const ALLOWED_EPISTEMIC_STATES: ReadonlySet<GraphEpistemicState> = new Set([
  'OBSERVED',
  'VERIFIED',
  'INFERRED',
  'UNKNOWN',
]);

export function isValidNodeType(type: string): type is GraphNodeType {
  return ALLOWED_NODE_TYPES.has(type as GraphNodeType);
}

export function isValidRelationshipType(type: string): type is RelationshipType {
  return ALLOWED_RELATIONSHIP_TYPES.has(type as RelationshipType);
}

export function isValidEpistemicState(state: string): state is GraphEpistemicState {
  return ALLOWED_EPISTEMIC_STATES.has(state as GraphEpistemicState);
}

export interface GraphValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates a single GraphNode against schema invariants.
 */
export function validateGraphNode(node: GraphNode): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!node.id || typeof node.id !== 'string') {
    errors.push(`Node missing valid string id: ${JSON.stringify(node)}`);
  }
  if (!node.label || typeof node.label !== 'string') {
    errors.push(`Node '${node.id}' missing valid string label.`);
  }
  if (!isValidNodeType(node.nodeType)) {
    errors.push(`Node '${node.id}' has invalid nodeType: '${node.nodeType}'. Allowed: ${Array.from(ALLOWED_NODE_TYPES).join(', ')}`);
  }
  if (!isValidEpistemicState(node.epistemicState)) {
    errors.push(`Node '${node.id}' has invalid epistemicState: '${node.epistemicState}'.`);
  }
  if (typeof node.isDemo !== 'boolean') {
    errors.push(`Node '${node.id}' missing explicit isDemo boolean flag.`);
  }

  // Identity safety rule: If PERSON node, author must be non-empty and not UNKNOWN
  if (node.nodeType === 'PERSON') {
    if (!node.label || node.label === 'UNKNOWN' || node.label.trim() === '') {
      errors.push(`Identity safety violation: PERSON node created with invalid or UNKNOWN label: '${node.label}'.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates a single GraphEdge against schema and provenance invariants.
 */
export function validateGraphEdge(
  edge: GraphEdge,
  nodeMap: Map<string, GraphNode>,
  availableEvidenceIds?: Set<string>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Invariant 3: Edge ID
  if (!edge.id || typeof edge.id !== 'string') {
    errors.push(`Edge missing valid string id.`);
  }

  // Invariant 7: Controlled relationship vocabulary
  if (!isValidRelationshipType(edge.relationshipType)) {
    errors.push(
      `Edge '${edge.id}' has rejected relationshipType '${edge.relationshipType}'. Must belong to controlled vocabulary: ${Array.from(
        ALLOWED_RELATIONSHIP_TYPES
      ).join(', ')}`
    );
  }

  // Invariant 8: Valid epistemic state
  if (!isValidEpistemicState(edge.epistemicState)) {
    errors.push(`Edge '${edge.id}' has invalid epistemicState '${edge.epistemicState}'.`);
  }

  // Invariant 4: No self-references unless explicitly allowed
  if (edge.fromNodeId === edge.toNodeId) {
    errors.push(`Edge '${edge.id}' has invalid self-reference: fromNodeId '${edge.fromNodeId}' === toNodeId '${edge.toNodeId}'.`);
  }

  // Invariant 1 & 5: Referenced endpoints must exist
  const fromNode = nodeMap.get(edge.fromNodeId);
  const toNode = nodeMap.get(edge.toNodeId);

  if (!fromNode) {
    errors.push(`Edge '${edge.id}' references non-existent fromNodeId '${edge.fromNodeId}'.`);
  }
  if (!toNode) {
    errors.push(`Edge '${edge.id}' references non-existent toNodeId '${edge.toNodeId}'.`);
  }

  // Invariant 9: Demo data never mixes with real data
  if (fromNode && toNode) {
    if (fromNode.isDemo !== edge.isDemo || toNode.isDemo !== edge.isDemo) {
      errors.push(
        `Edge '${edge.id}' crosses data partitions! Edge isDemo=${edge.isDemo}, fromNode isDemo=${fromNode.isDemo}, toNode isDemo=${toNode.isDemo}.`
      );
    }
  }

  // Invariant 10: Real graph relationships must have provenance
  if (!edge.isDemo) {
    if (!edge.sourceEvidenceIds || !Array.isArray(edge.sourceEvidenceIds) || edge.sourceEvidenceIds.length === 0) {
      errors.push(
        `Provenance violation: Real edge '${edge.id}' (${edge.relationshipType}) has no sourceEvidenceIds backing it. Every connection must have provenance.`
      );
    } else if (availableEvidenceIds) {
      // Invariant 2: Referenced evidence must be valid
      for (const evId of edge.sourceEvidenceIds) {
        if (!availableEvidenceIds.has(evId)) {
          errors.push(`Edge '${edge.id}' references non-existent evidence '${evId}'.`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates an entire graph topology against all Section 18 invariants.
 */
export function validateGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
  availableEvidenceIds?: Set<string>
): GraphValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const nodeMap = new Map<string, GraphNode>();
  const edgeIdSet = new Set<string>();

  // 1. Validate Nodes and detect duplicate node IDs
  for (const node of nodes) {
    if (nodeMap.has(node.id)) {
      errors.push(`Duplicate node id detected: '${node.id}'.`);
    } else {
      nodeMap.set(node.id, node);
    }
    const nodeVal = validateGraphNode(node);
    if (!nodeVal.valid) {
      errors.push(...nodeVal.errors);
    }
  }

  // 2. Validate Edges and detect duplicate edge IDs
  for (const edge of edges) {
    if (edgeIdSet.has(edge.id)) {
      errors.push(`Duplicate edge id detected: '${edge.id}'.`);
    } else {
      edgeIdSet.add(edge.id);
    }

    const edgeVal = validateGraphEdge(edge, nodeMap, availableEvidenceIds);
    if (!edgeVal.valid) {
      errors.push(...edgeVal.errors);
    }
  }

  // 3. Check for orphan nodes (except root trace objects or standalone sources)
  // Non-fatal warning if isolated nodes exist
  const connectedNodeIds = new Set<string>();
  for (const edge of edges) {
    connectedNodeIds.add(edge.fromNodeId);
    connectedNodeIds.add(edge.toNodeId);
  }

  for (const node of nodes) {
    if (!connectedNodeIds.has(node.id) && nodes.length > 1) {
      warnings.push(`Isolated node with no connected edges: '${node.id}' (${node.label}).`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
