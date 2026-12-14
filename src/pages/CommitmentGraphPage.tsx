import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, GitFork, Plus, Trash2, Zap} from 'lucide-react';
import {pactApi} from '../services/api';
import type {
  Commitment,
  GraphEdgeType,
  GraphEdgeView,
  GraphNodeType,
  GraphNodeView,
  PropagationResult,
} from '../types/pact';
import {formatCurrency, formatShortDate} from '../utils/format';

interface CommitmentGraphPageProps {
  commitments: Commitment[];
  initialSimulateId?: string | null;
  onSelectCommitment: (id: string) => void;
  onMutated: () => Promise<void>;
}

const NODE_COLUMN: Record<GraphNodeType, number> = {
  Person: 0,
  Organization: 0,
  Evidence: 0,
  Deadline: 1,
  Commitment: 1,
  'Financial outcome': 2,
  'Dependent activity': 2,
  'Calendar event': 3,
};

const NODE_COLORS: Record<GraphNodeType, {bg: string; border: string; text: string}> = {
  Commitment: {bg: '#123D32', border: '#123D32', text: '#FFFFFF'},
  Person: {bg: '#FFFFFF', border: '#94ACA3', text: '#172B24'},
  Organization: {bg: '#FFFFFF', border: '#94ACA3', text: '#172B24'},
  Deadline: {bg: '#FEF3C7', border: '#D97706', text: '#92400E'},
  'Financial outcome': {bg: '#E4F7EE', border: '#15803D', text: '#123D32'},
  Evidence: {bg: '#F1F5F9', border: '#64748B', text: '#334155'},
  'Dependent activity': {bg: '#FFFFFF', border: '#123D32', text: '#172B24'},
  'Calendar event': {bg: '#EFF6FF', border: '#2563EB', text: '#1E3A8A'},
};

const EDGE_TYPES: GraphEdgeType[] = [
  'Depends on',
  'Promised by',
  'Owed to',
  'Supported by',
  'Triggered by',
  'Fulfilled by',
  'Superseded by',
];

export const CommitmentGraphPage: React.FC<CommitmentGraphPageProps> = ({
  commitments,
  initialSimulateId = null,
  onSelectCommitment,
  onMutated,
}) => {
  const [nodes, setNodes] = useState<GraphNodeView[]>([]);
  const [edges, setEdges] = useState<GraphEdgeView[]>([]);
  const [propagation, setPropagation] = useState<PropagationResult | null>(null);
  const [simulateDelayId, setSimulateDelayId] = useState<string>(initialSimulateId ?? '');
  const [viewMode, setViewMode] = useState<'dependencies' | 'full'>('dependencies');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add Dependency Form State
  const [sourceNodeId, setSourceNodeId] = useState('');
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [existingTargetId, setExistingTargetId] = useState('');
  const [newNodeType, setNewNodeType] = useState<GraphNodeType>('Dependent activity');
  const [newNodeLabel, setNewNodeLabel] = useState('');
  const [newNodeDate, setNewNodeDate] = useState('');
  const [relationshipType, setRelationshipType] = useState<GraphEdgeType>('Depends on');

  const loadGraph = async (simId: string | null) => {
    setError(null);
    try {
      const data = await pactApi.getGraph(simId || null);
      setNodes(data.nodes);
      setEdges(data.edges);
      setPropagation(data.propagation);
      if (!sourceNodeId && data.nodes.length > 0) {
        const firstCommit = data.nodes.find((n) => n.type === 'Commitment');
        if (firstCommit) setSourceNodeId(firstCommit.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load graph.');
    }
  };

  useEffect(() => {
    if (initialSimulateId) {
      setSimulateDelayId(initialSimulateId);
    }
  }, [initialSimulateId]);

  useEffect(() => {
    void loadGraph(simulateDelayId || null);
  }, [simulateDelayId]);

  // Filter nodes/edges in "dependencies" focus mode vs "full" 8-type graph
  const visibleData = useMemo(() => {
    if (viewMode === 'full') {
      return {nodes, edges};
    }
    const focusTypes = new Set<GraphNodeType>([
      'Commitment',
      'Dependent activity',
      'Calendar event',
      'Financial outcome',
    ]);
    const keptNodes = nodes.filter((n) => focusTypes.has(n.type) || n.isImpacted);
    const keptIds = new Set(keptNodes.map((n) => n.id));
    const keptEdges = edges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
    return {nodes: keptNodes, edges: keptEdges};
  }, [nodes, edges, viewMode]);

  // Deterministic clean layered layout (no overlapping labels)
  const layout = useMemo(() => {
    const columns: Record<number, GraphNodeView[]> = {0: [], 1: [], 2: [], 3: []};
    for (const node of visibleData.nodes) {
      let col = NODE_COLUMN[node.type] ?? 1;
      // Push multi-hop impacted nodes progressively rightward so cascades read left-to-right
      if (node.isImpacted && typeof node.impactDepth === 'number' && node.impactDepth > 0) {
        col = Math.min(3, 1 + node.impactDepth);
      }
      columns[col].push(node);
    }

    const colX = [30, 310, 610, 910];
    const nodeW = 224;
    const nodeH = 70;
    const rowGap = 24;
    const positions = new Map<string, {x: number; y: number}>();
    let maxHeight = 420;

    ([0, 1, 2, 3] as const).forEach((colIdx) => {
      const list = columns[colIdx];
      list.forEach((node, rowIdx) => {
        const y = 36 + rowIdx * (nodeH + rowGap);
        positions.set(node.id, {x: colX[colIdx], y});
        if (y + nodeH + 40 > maxHeight) maxHeight = y + nodeH + 40;
      });
    });

    return {positions, width: 1180, height: maxHeight, nodeW, nodeH};
  }, [visibleData.nodes]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  const selectedNodeEdges = useMemo(
    () => edges.filter((e) => e.source === selectedNodeId || e.target === selectedNodeId),
    [edges, selectedNodeId],
  );

  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!sourceNodeId) return;
    try {
      await pactApi.createDependency({
        sourceNodeId,
        targetNodeId: targetMode === 'existing' ? existingTargetId : 'pending-new',
        relationshipType,
        confirmedByUser: true,
        newTargetNode:
          targetMode === 'new'
            ? {
                type: newNodeType,
                label: newNodeLabel.trim(),
                date: newNodeDate || null,
              }
            : undefined,
      });
      setNewNodeLabel('');
      setNewNodeDate('');
      setShowAddForm(false);
      await loadGraph(simulateDelayId || null);
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create dependency.');
    }
  };

  const handleDeleteEdge = async (edgeId: string) => {
    await pactApi.deleteDependency(edgeId);
    await loadGraph(simulateDelayId || null);
    await onMutated();
  };

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] border border-[#E2EAE6] dark:border-[#1F352E]">
            <button
              onClick={() => setViewMode('dependencies')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'dependencies'
                  ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                  : 'text-[#445B53] dark:text-[#A4B8B0]'
              }`}
            >
              Dependency focus
            </button>
            <button
              onClick={() => setViewMode('full')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'full'
                  ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                  : 'text-[#445B53] dark:text-[#A4B8B0]'
              }`}
            >
              Full graph ({nodes.length} nodes)
            </button>
          </div>

          <button
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Link dependency</span>
          </button>
        </div>

        {/* Delay Cascade Simulator */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#DC2626]" />
            <span>Simulate delay:</span>
          </label>
          <select
            value={simulateDelayId}
            onChange={(e) => setSimulateDelayId(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs font-medium max-w-[240px]"
          >
            <option value="">Off (Normal view)</option>
            {commitments.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs text-[#DC2626] dark:text-red-300">
          {error}
        </div>
      )}

      {/* Add Dependency Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddDependency}
          className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#123D32] dark:border-[#79D8AE] p-5 space-y-4"
        >
          <h3 className="font-display text-sm font-bold">
            Create directed dependency (circular loops are automatically blocked)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Upstream node (Source)</label>
              <select
                value={sourceNodeId}
                onChange={(e) => setSourceNodeId(e.target.value)}
                required
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs"
              >
                <option value="">Select source node...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    [{n.type}] {n.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Relationship type</label>
              <select
                value={relationshipType}
                onChange={(e) => setRelationshipType(e.target.value as GraphEdgeType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs"
              >
                {EDGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Target mode</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTargetMode('new')}
                  className={`flex-1 min-h-[42px] rounded-xl text-xs font-semibold border ${
                    targetMode === 'new'
                      ? 'bg-[#E4F7EE] dark:bg-[#1A352C] border-[#123D32] text-[#123D32] dark:text-[#79D8AE]'
                      : 'border-[#DCE4DF] dark:border-[#243E35]'
                  }`}
                >
                  New activity/event
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('existing')}
                  className={`flex-1 min-h-[42px] rounded-xl text-xs font-semibold border ${
                    targetMode === 'existing'
                      ? 'bg-[#E4F7EE] dark:bg-[#1A352C] border-[#123D32] text-[#123D32] dark:text-[#79D8AE]'
                      : 'border-[#DCE4DF] dark:border-[#243E35]'
                  }`}
                >
                  Existing node
                </button>
              </div>
            </div>
          </div>

          {targetMode === 'new' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={newNodeType}
                onChange={(e) => setNewNodeType(e.target.value as GraphNodeType)}
                className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs"
              >
                <option value="Dependent activity">Dependent activity</option>
                <option value="Calendar event">Calendar event</option>
                <option value="Person">Person</option>
                <option value="Organization">Organization</option>
              </select>
              <input
                type="text"
                required
                value={newNodeLabel}
                onChange={(e) => setNewNodeLabel(e.target.value)}
                placeholder="Downstream activity (e.g., Semester Exam)"
                className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs"
              />
              <input
                type="date"
                value={newNodeDate}
                onChange={(e) => setNewNodeDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs font-mono"
              />
            </div>
          ) : (
            <select
              value={existingTargetId}
              onChange={(e) => setExistingTargetId(e.target.value)}
              required
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs"
            >
              <option value="">Select existing downstream node...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  [{n.type}] {n.label}
                </option>
              ))}
            </select>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-[#64748B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-xl bg-[#123D32] text-white text-xs font-semibold"
            >
              Add dependency edge
            </button>
          </div>
        </form>
      )}

      {/* Propagation Alert Panel */}
      {propagation && (
        <section className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#DC2626] dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#991B1B] dark:text-red-300">
                  Delay propagation simulation: {propagation.originTitle}
                </h3>
                <p className="mt-1 text-xs text-[#7F1D1D] dark:text-red-200">
                  {propagation.explanation}
                </p>
              </div>
            </div>
            <button
              onClick={() => setSimulateDelayId('')}
              className="text-xs font-semibold text-[#991B1B] dark:text-red-300 underline shrink-0"
            >
              Clear
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-red-200/70 dark:border-red-900/70 text-xs">
            <div>
              <p className="font-semibold text-[#991B1B] dark:text-red-300">Affected downstream nodes</p>
              {propagation.affectedNodes.length === 0 ? (
                <p className="mt-1 text-[#7F1D1D] dark:text-red-200">No downstream dependencies linked yet.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-[#7F1D1D] dark:text-red-200">
                  {propagation.affectedNodes.map((n) => (
                    <li key={n.id}>
                      • Depth {n.depth}: <strong>{n.label}</strong> ({n.type})
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="font-semibold text-[#991B1B] dark:text-red-300">
                Suggested preventive alternatives (never auto-executed)
              </p>
              <ul className="mt-1 space-y-1 text-[#7F1D1D] dark:text-red-200">
                {propagation.suggestedAlternatives.map((alt, i) => (
                  <li key={i}>• {alt}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Interactive Graph Canvas + Node Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-4 overflow-x-auto">
          {visibleData.nodes.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#64748B]">
              <GitFork className="w-7 h-7 mx-auto mb-2 opacity-60" />
              No nodes in graph yet. Capture a commitment or load demo data to inspect relationships.
            </div>
          ) : (
            <svg
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="block select-none"
            >
              <defs>
                <marker id="arrow-normal" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 Z" fill="#94ACA3" />
                </marker>
                <marker id="arrow-impact" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
                  <path d="M0,0 L9,4.5 L0,9 Z" fill="#DC2626" />
                </marker>
              </defs>

              {/* Edges */}
              {visibleData.edges.map((edge) => {
                const src = layout.positions.get(edge.source);
                const tgt = layout.positions.get(edge.target);
                if (!src || !tgt) return null;
                const x1 = src.x + layout.nodeW;
                const y1 = src.y + layout.nodeH / 2;
                const x2 = tgt.x;
                const y2 = tgt.y + layout.nodeH / 2;
                const midX = (x1 + x2) / 2;
                const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
                return (
                  <g key={edge.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke={edge.isPropagated ? '#DC2626' : '#94ACA3'}
                      strokeWidth={edge.isPropagated ? 2.6 : 1.4}
                      strokeDasharray={edge.confirmedByUser ? undefined : '5 4'}
                      markerEnd={edge.isPropagated ? 'url(#arrow-impact)' : 'url(#arrow-normal)'}
                    />
                    <text
                      x={midX}
                      y={(y1 + y2) / 2 - 5}
                      textAnchor="middle"
                      fontSize="10"
                      fill={edge.isPropagated ? '#DC2626' : '#64748B'}
                      fontWeight={edge.isPropagated ? '700' : '500'}
                    >
                      {edge.relationshipType}
                    </text>
                  </g>
                );
              })}

              {/* Nodes */}
              {visibleData.nodes.map((node) => {
                const pos = layout.positions.get(node.id);
                if (!pos) return null;
                const palette = NODE_COLORS[node.type];
                const isSelected = node.id === selectedNodeId;
                const borderCol = node.isImpacted ? '#DC2626' : isSelected ? '#79D8AE' : palette.border;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      width={layout.nodeW}
                      height={layout.nodeH}
                      rx="14"
                      fill={node.isImpacted && node.type !== 'Commitment' ? '#FEF2F2' : palette.bg}
                      stroke={borderCol}
                      strokeWidth={node.isImpacted || isSelected ? 2.5 : 1.2}
                    />
                    <text
                      x="14"
                      y="22"
                      fontSize="10"
                      fontWeight="600"
                      fill={node.type === 'Commitment' ? '#A3E5C8' : '#64748B'}
                    >
                      {node.type}
                      {node.isImpacted ? ' · IMPACTED' : ''}
                    </text>
                    <text
                      x="14"
                      y="42"
                      fontSize="13"
                      fontWeight="700"
                      fill={node.isImpacted && node.type !== 'Commitment' ? '#991B1B' : palette.text}
                    >
                      {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                    </text>
                    <text
                      x="14"
                      y="58"
                      fontSize="10.5"
                      fill={node.type === 'Commitment' ? '#D7EAE1' : '#64748B'}
                    >
                      {node.subtitle.length > 31 ? `${node.subtitle.slice(0, 30)}…` : node.subtitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Side Inspector Drawer */}
        <aside className="xl:col-span-4 rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4">
          <h3 className="font-display text-sm font-bold">Node inspector</h3>
          {!selectedNode ? (
            <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
              Click any node in the Commitment Graph to inspect its metadata, linked edges, or run a delay cascade simulation.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <p className="text-[#64748B]">{selectedNode.type}</p>
                <p className="mt-0.5 font-display text-base font-bold text-[#172B24] dark:text-[#ECF3F0]">
                  {selectedNode.label}
                </p>
                <p className="mt-1 text-[#445B53] dark:text-[#A4B8B0]">{selectedNode.subtitle}</p>
                {selectedNode.date && (
                  <p className="mt-1 font-mono text-[#64748B]">Date: {formatShortDate(selectedNode.date)}</p>
                )}
                {selectedNode.amount !== undefined && selectedNode.amount !== null && (
                  <p className="mt-1 font-mono font-semibold text-[#123D32] dark:text-[#79D8AE]">
                    Value: {formatCurrency(selectedNode.amount)}
                  </p>
                )}
              </div>

              {selectedNode.type === 'Commitment' && selectedNode.entityId && (
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => onSelectCommitment(selectedNode.entityId!)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#123D32] text-white text-xs font-semibold"
                  >
                    Open commitment details
                  </button>
                  <button
                    onClick={() => setSimulateDelayId(selectedNode.entityId!)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-[#DC2626] dark:text-red-300 text-xs font-semibold"
                  >
                    Simulate delay
                  </button>
                </div>
              )}

              <div className="pt-3 border-t border-[#EDF2EF] dark:border-[#1E332C] space-y-2">
                <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                  Connected relationships ({selectedNodeEdges.length})
                </p>
                {selectedNodeEdges.map((e) => {
                  const otherId = e.source === selectedNode.id ? e.target : e.source;
                  const otherNode = nodes.find((n) => n.id === otherId);
                  return (
                    <div
                      key={e.id}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F2F6F3] dark:border-[#1E332C] last:border-0"
                    >
                      <span className="text-[#445B53] dark:text-[#A4B8B0] truncate">
                        <strong>{e.relationshipType}</strong> · {otherNode?.label ?? otherId}
                      </span>
                      {e.isCustom && (
                        <button
                          onClick={() => void handleDeleteEdge(e.id)}
                          aria-label="Remove dependency"
                          className="text-[#DC2626] hover:opacity-80 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
