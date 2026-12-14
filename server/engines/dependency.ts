import type {
  Commitment,
  CustomGraphNode,
  DependencyEdge,
  EvidenceItem,
  GraphEdgeView,
  GraphNodeView,
  PropagationResult,
} from '../../src/types/pact.ts';

/**
 * Checks whether adding directed edge (source -> target) would create a cycle
 * using DFS from target looking for source.
 */
export function wouldCreateCycle(
  edges: Array<{sourceNodeId: string; targetNodeId: string}>,
  sourceNodeId: string,
  targetNodeId: string,
): boolean {
  if (sourceNodeId === targetNodeId) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.sourceNodeId) ?? [];
    list.push(edge.targetNodeId);
    adjacency.set(edge.sourceNodeId, list);
  }

  const visited = new Set<string>();
  const stack = [targetNodeId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === sourceNodeId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const next = adjacency.get(current) ?? [];
    for (const n of next) {
      if (!visited.has(n)) stack.push(n);
    }
  }
  return false;
}

/**
 * Builds the complete Personal Commitment Graph covering all 8 node types and 7 edge types.
 */
export function buildPersonalCommitmentGraph(params: {
  commitments: Commitment[];
  evidence: EvidenceItem[];
  customNodes: CustomGraphNode[];
  dependencies: DependencyEdge[];
  simulateDelayId?: string | null;
}): {
  nodes: GraphNodeView[];
  edges: GraphEdgeView[];
  propagation: PropagationResult | null;
} {
  const nodeMap = new Map<string, GraphNodeView>();
  const edges: GraphEdgeView[] = [];

  // 1. Add Commitments + inferred Person/Organization, Deadline, Financial outcome nodes
  for (const c of params.commitments) {
    const commitNodeId = `commitment:${c.id}`;
    nodeMap.set(commitNodeId, {
      id: commitNodeId,
      type: 'Commitment',
      label: c.title,
      subtitle: `${c.responsibleParty} · ${c.status.replace(/_/g, ' ')}`,
      status: c.status,
      riskScore: c.riskScore,
      riskCategory: c.riskCategory,
      amount: c.amount,
      date: c.deadline,
      entityId: c.id,
    });

    // Responsible party node (Person vs Organization heuristic)
    const isPerson = /\b(landlord|client|friend|doctor|teacher|mr\.|ms\.|sharma|verma|patel|rao|singh|khan)\b/i.test(
      c.responsibleParty,
    );
    const partySlug = c.responsibleParty.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const partyNodeId = `${isPerson ? 'person' : 'org'}:${partySlug}`;
    if (!nodeMap.has(partyNodeId)) {
      nodeMap.set(partyNodeId, {
        id: partyNodeId,
        type: isPerson ? 'Person' : 'Organization',
        label: c.responsibleParty,
        subtitle: isPerson ? 'Individual responsible party' : 'Business / Institution',
      });
    }
    edges.push({
      id: `edge-promised-${c.id}`,
      source: partyNodeId,
      target: commitNodeId,
      relationshipType: 'Promised by',
      confirmedByUser: true,
      isCustom: false,
    });

    // Financial outcome node when monetary
    if (c.amount !== null && c.amount > 0) {
      const finId = `finance:${c.id}`;
      nodeMap.set(finId, {
        id: finId,
        type: 'Financial outcome',
        label: `₹${c.amount.toLocaleString('en-IN')}`,
        subtitle:
          c.fulfilledAmount > 0
            ? `₹${c.fulfilledAmount.toLocaleString('en-IN')} confirmed`
            : c.expectedOutcome,
        amount: c.amount,
        entityId: c.id,
      });
      edges.push({
        id: `edge-owed-${c.id}`,
        source: commitNodeId,
        target: finId,
        relationshipType: 'Owed to',
        confirmedByUser: true,
        isCustom: false,
      });
    }

    // Deadline node when deadline exists
    if (c.deadline) {
      const dlId = `deadline:${c.id}`;
      nodeMap.set(dlId, {
        id: dlId,
        type: 'Deadline',
        label: c.deadline,
        subtitle: c.deadlineRule?.trigger
          ? `Trigger: ${c.deadlineRule.trigger}`
          : 'Expected fulfillment date',
        date: c.deadline,
        entityId: c.id,
      });
      edges.push({
        id: `edge-trigger-${c.id}`,
        source: dlId,
        target: commitNodeId,
        relationshipType: 'Triggered by',
        confirmedByUser: true,
        isCustom: false,
      });
    }
  }

  // 2. Evidence nodes
  for (const ev of params.evidence) {
    const evNodeId = `evidence:${ev.id}`;
    nodeMap.set(evNodeId, {
      id: evNodeId,
      type: 'Evidence',
      label: ev.sourceReference || `${ev.sourceType} evidence`,
      subtitle: ev.evidenceExcerpt.slice(0, 72) || ev.sourceType,
      date: ev.capturedAt.slice(0, 10),
      entityId: ev.id,
    });
    if (ev.commitmentId && nodeMap.has(`commitment:${ev.commitmentId}`)) {
      edges.push({
        id: `edge-ev-${ev.id}`,
        source: evNodeId,
        target: `commitment:${ev.commitmentId}`,
        relationshipType: ev.sourceType === 'payment_evidence' ? 'Fulfilled by' : 'Supported by',
        confirmedByUser: true,
        isCustom: false,
      });
    }
  }

  // 3. Custom dependent activities & calendar events
  for (const custom of params.customNodes) {
    nodeMap.set(custom.id, {
      id: custom.id,
      type: custom.type,
      label: custom.label,
      subtitle: custom.subtitle || custom.type,
      date: custom.date ?? null,
    });
  }

  // 4. User-created & demo dependency edges
  const resolveNodeId = (rawId: string): string => {
    if (nodeMap.has(rawId)) return rawId;
    if (nodeMap.has(`commitment:${rawId}`)) return `commitment:${rawId}`;
    return rawId;
  };

  for (const dep of params.dependencies) {
    const resolvedSource = resolveNodeId(dep.sourceNodeId);
    const resolvedTarget = resolveNodeId(dep.targetNodeId);
    if (nodeMap.has(resolvedSource) && nodeMap.has(resolvedTarget)) {
      edges.push({
        id: dep.id,
        source: resolvedSource,
        target: resolvedTarget,
        relationshipType: dep.relationshipType,
        confirmedByUser: dep.confirmedByUser,
        isCustom: true,
      });
    }
  }

  // 5. Propagation / delay cascade analysis
  let propagation: PropagationResult | null = null;
  if (params.simulateDelayId) {
    const originNodeId = params.simulateDelayId.startsWith('commitment:')
      ? params.simulateDelayId
      : `commitment:${params.simulateDelayId}`;
    propagation = analyzeDownstreamPropagation(originNodeId, nodeMap, edges);
    if (propagation) {
      const impactedIds = new Map(propagation.affectedNodes.map((n) => [n.id, n.depth]));
      const originNode = nodeMap.get(originNodeId);
      if (originNode) {
        originNode.isImpacted = true;
        originNode.impactDepth = 0;
      }
      for (const [id, depth] of impactedIds.entries()) {
        const node = nodeMap.get(id);
        if (node) {
          node.isImpacted = true;
          node.impactDepth = depth;
        }
      }
      for (const edge of edges) {
        if (
          (edge.source === originNodeId || impactedIds.has(edge.source)) &&
          impactedIds.has(edge.target)
        ) {
          edge.isPropagated = true;
        }
      }
    }
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges,
    propagation,
  };
}

export function analyzeDownstreamPropagation(
  originNodeId: string,
  nodeMap: Map<string, GraphNodeView>,
  edges: GraphEdgeView[],
): PropagationResult | null {
  const origin = nodeMap.get(originNodeId);
  if (!origin) return null;

  // Traverse downstream along Depends on / Owed to / Superseded by / Triggered by edges
  // Direction: if A -> B with "Depends on" (B depends on A, or A unlocks B), propagate A -> B
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    if (
      edge.relationshipType === 'Depends on' ||
      edge.relationshipType === 'Owed to' ||
      edge.relationshipType === 'Triggered by' ||
      edge.relationshipType === 'Superseded by'
    ) {
      const list = adjacency.get(edge.source) ?? [];
      list.push(edge.target);
      adjacency.set(edge.source, list);
    }
  }

  const visited = new Set<string>([originNodeId]);
  const queue: Array<{id: string; depth: number; path: string[]}> = [
    {id: originNodeId, depth: 0, path: [origin.label]},
  ];
  const affectedNodes: PropagationResult['affectedNodes'] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = adjacency.get(current.id) ?? [];
    for (const nextId of neighbors) {
      if (visited.has(nextId)) continue;
      visited.add(nextId);
      const nextNode = nodeMap.get(nextId);
      if (!nextNode) continue;
      const nextPath = [...current.path, nextNode.label];
      affectedNodes.push({
        id: nextNode.id,
        label: nextNode.label,
        type: nextNode.type,
        depth: current.depth + 1,
        path: nextPath,
      });
      queue.push({id: nextId, depth: current.depth + 1, path: nextPath});
    }
  }

  const explanation =
    affectedNodes.length > 0
      ? `A delay in "${origin.label}" propagates across ${affectedNodes.length} downstream node(s): ${affectedNodes
          .map((n) => n.path.join(' → '))
          .join('; ')}.`
      : `"${origin.label}" currently has no linked downstream activities. Link a calendar event or activity to model cascading risks.`;

  const suggestedAlternatives = [
    `Contact the responsible party immediately to confirm revised delivery or fulfillment timing.`,
    `Request expedited processing or escalation referencing your stored evidence.`,
    affectedNodes.length > 0
      ? `Arrange temporary backup or contingency resources before "${affectedNodes[0].label}".`
      : `Link upcoming deadlines or events to track downstream exposure.`,
    affectedNodes.length > 0
      ? `Proactively notify stakeholders for "${affectedNodes[affectedNodes.length - 1].label}" if slippage exceeds 24 hours.`
      : `Set an advance reminder 48 hours before the deadline.`,
  ];

  return {
    originId: origin.entityId ?? origin.id,
    originTitle: origin.label,
    affectedNodes,
    explanation,
    suggestedAlternatives,
  };
}

export function getDownstreamActivityLabelsForCommitment(
  commitmentId: string,
  dependencies: DependencyEdge[],
  customNodes: CustomGraphNode[],
  commitments: Commitment[],
): string[] {
  const origin = `commitment:${commitmentId}`;
  const customMap = new Map(customNodes.map((n) => [n.id, n.label]));
  const commitMap = new Map(commitments.map((c) => [`commitment:${c.id}`, c.title]));

  const adjacency = new Map<string, string[]>();
  for (const dep of dependencies) {
    const list = adjacency.get(dep.sourceNodeId) ?? [];
    list.push(dep.targetNodeId);
    adjacency.set(dep.sourceNodeId, list);
  }

  const visited = new Set<string>([origin]);
  const queue = [origin];
  const labels: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const nextId of adjacency.get(current) ?? []) {
      if (visited.has(nextId)) continue;
      visited.add(nextId);
      const label = customMap.get(nextId) ?? commitMap.get(nextId);
      if (label) labels.push(label);
      queue.push(nextId);
    }
  }
  return labels;
}
