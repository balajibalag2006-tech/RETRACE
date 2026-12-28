'use client';

import React, { useState, useEffect, useRef, useMemo, Suspense, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Share2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sparkles,
  FileCode,
  Radio,
  User,
  Globe,
  Binary,
  ShieldCheck,
  Shield,
  Clock,
  ExternalLink,
  SlidersHorizontal,
  Plus,
  Eye,
  Info,
  Maximize2,
  Focus,
  BookOpen,
  FileText,
  Search,
  CheckCircle2,
  ChevronRight,
} from 'lucide-react';
import { DemoBadge } from '@/components/ui/DemoBadge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { traceStore } from '@/lib/storage/traceStore';
import { graphStore } from '@/lib/graph/graphStore';
import {
  GraphNode,
  GraphEdge,
  GraphNodeType,
  RelationshipType,
  GraphEpistemicState,
} from '@/lib/graph/graphTypes';
import {
  DEMO_CANONICAL_NODES,
  DEMO_CANONICAL_EDGES,
} from '@/lib/graph/demoGraph';
import { TraceObject, EvidenceItem, TraceEvent } from '@/types';
import { formatObservedDate, formatBytes } from '@/lib/utils';
import { AddTraceModal } from '@/components/modals/AddTraceModal';

function GraphWorkspaceContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const urlTraceId = searchParams.get('traceId');
  const urlNodeId = searchParams.get('nodeId');

  // Real store data
  const [realTraces, setRealTraces] = useState<TraceObject[]>([]);
  const [realNodes, setRealNodes] = useState<GraphNode[]>([]);
  const [realEdges, setRealEdges] = useState<GraphEdge[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);

  // Partition mode
  const [dataMode, setDataMode] = useState<'real' | 'demo'>('real');
  const [selectedTraceId, setSelectedTraceId] = useState<string>(() => urlTraceId || 'all');

  // Interaction & Canvas state
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Selection state
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(() => urlNodeId || null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [inspectEvidenceItem, setInspectEvidenceItem] = useState<EvidenceItem | null>(null);
  const [inspectRevisionEvent, setInspectRevisionEvent] = useState<TraceEvent | null>(null);
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);

  // Filter state
  const [selectedNodeTypeFilter, setSelectedNodeTypeFilter] = useState<'ALL' | GraphNodeType>('ALL');
  const [selectedRelFilter, setSelectedRelFilter] = useState<'ALL' | RelationshipType>('ALL');
  const [selectedEpistemicFilter, setSelectedEpistemicFilter] = useState<'ALL' | GraphEpistemicState>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [traversalDepth, setTraversalDepth] = useState<number>(2);

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Load Real Data
  const loadVaultData = useCallback(async () => {
    try {
      await traceStore.initDb();
      await graphStore.initDb();

      const traces = await traceStore.getAllTraces();
      const nodes = await graphStore.getAllNodes(false);
      const edges = await graphStore.getAllEdges(false);

      setRealTraces(traces);
      setRealNodes(nodes);
      setRealEdges(edges);
    } catch (err) {
      console.warn('[RETRACE_GRAPH_PAGE] Vault data fetch notice:', err);
    } finally {
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        await traceStore.initDb();
        await graphStore.initDb();

        const traces = await traceStore.getAllTraces();
        const nodes = await graphStore.getAllNodes(false);
        const edges = await graphStore.getAllEdges(false);

        if (isMounted) {
          setRealTraces(traces);
          setRealNodes(nodes);
          setRealEdges(edges);
          setHasLoaded(true);
        }
      } catch (err) {
        console.warn('[RETRACE_GRAPH_PAGE] Vault data fetch notice:', err);
        if (isMounted) {
          setHasLoaded(true);
        }
      }
    })();

    const unsubTrace = traceStore.subscribe(() => {
      loadVaultData();
    });
    const unsubGraph = graphStore.subscribe(() => {
      loadVaultData();
    });

    return () => {
      isMounted = false;
      unsubTrace();
      unsubGraph();
    };
  }, [loadVaultData]);

  // Active dataset partition based on dataMode (Strictly separated; never mixed)
  const isReal = dataMode === 'real';
  const rawNodes = isReal ? realNodes : DEMO_CANONICAL_NODES;
  const rawEdges = isReal ? realEdges : DEMO_CANONICAL_EDGES;

  // Filtered nodes & edges
  const { visibleNodes, visibleEdges, activeNodeMap } = useMemo(() => {
    // 1. Filter by traceObjectId if specific trace selected
    let baseNodes = rawNodes;
    let baseEdges = rawEdges;

    if (isReal && selectedTraceId !== 'all') {
      baseNodes = rawNodes.filter((n) => !n.traceObjectId || n.traceObjectId === selectedTraceId);
      baseEdges = rawEdges.filter((e) => !e.traceObjectId || e.traceObjectId === selectedTraceId);
    }

    // 2. Traversal Depth bounding from root TraceObject
    if (selectedTraceId !== 'all' && traversalDepth < 4) {
      const rootId = `node-trace-${selectedTraceId}`;
      const visited = new Set<string>([rootId]);
      let frontier = [rootId];
      let depth = 0;

      const adj = new Map<string, string[]>();
      for (const edge of baseEdges) {
        if (!adj.has(edge.fromNodeId)) adj.set(edge.fromNodeId, []);
        if (!adj.has(edge.toNodeId)) adj.set(edge.toNodeId, []);
        adj.get(edge.fromNodeId)!.push(edge.toNodeId);
        adj.get(edge.toNodeId)!.push(edge.fromNodeId);
      }

      while (frontier.length > 0 && depth < traversalDepth) {
        const nextFrontier: string[] = [];
        for (const curr of frontier) {
          for (const neighbor of adj.get(curr) || []) {
            if (!visited.has(neighbor)) {
              visited.add(neighbor);
              nextFrontier.push(neighbor);
            }
          }
        }
        frontier = nextFrontier;
        depth++;
      }

      baseNodes = baseNodes.filter((n) => visited.has(n.id));
    }

    // 3. User Filters: Node Type, Relationship, Epistemic State, Search
    const filteredNodes = baseNodes.filter((node) => {
      if (selectedNodeTypeFilter !== 'ALL' && node.nodeType !== selectedNodeTypeFilter) {
        return false;
      }
      if (selectedEpistemicFilter !== 'ALL' && node.epistemicState !== selectedEpistemicFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          node.label.toLowerCase().includes(q) ||
          (node.subtitle || '').toLowerCase().includes(q) ||
          (node.author || '').toLowerCase().includes(q) ||
          (node.hash || '').toLowerCase().includes(q) ||
          node.nodeType.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });

    const activeIds = new Set(filteredNodes.map((n) => n.id));
    const nodeMap = new Map<string, GraphNode>();
    filteredNodes.forEach((n) => nodeMap.set(n.id, n));

    const filteredEdges = baseEdges.filter((edge) => {
      if (!activeIds.has(edge.fromNodeId) || !activeIds.has(edge.toNodeId)) {
        return false;
      }
      if (selectedRelFilter !== 'ALL' && edge.relationshipType !== selectedRelFilter) {
        return false;
      }
      if (selectedEpistemicFilter !== 'ALL' && edge.epistemicState !== selectedEpistemicFilter) {
        return false;
      }
      return true;
    });

    return {
      visibleNodes: filteredNodes,
      visibleEdges: filteredEdges,
      activeNodeMap: nodeMap,
    };
  }, [
    rawNodes,
    rawEdges,
    isReal,
    selectedTraceId,
    traversalDepth,
    selectedNodeTypeFilter,
    selectedEpistemicFilter,
    selectedRelFilter,
    searchQuery,
  ]);

  // Active Selected Node & Edge derivation
  const selectedNode = useMemo(() => {
    const targetId = selectedNodeId || urlNodeId;
    if (targetId) {
      const found = visibleNodes.find((n) => n.id === targetId);
      if (found) return found;
    }
    return visibleNodes.length > 0 ? visibleNodes[0] : null;
  }, [selectedNodeId, urlNodeId, visibleNodes]);

  const selectedEdge = useMemo(() => {
    if (!selectedEdgeId) return null;
    return visibleEdges.find((e) => e.id === selectedEdgeId) || null;
  }, [selectedEdgeId, visibleEdges]);

  const setSelectedNode = useCallback((node: GraphNode | null) => {
    setSelectedNodeId(node ? node.id : null);
    if (node) setSelectedEdgeId(null);
  }, []);

  const setSelectedEdge = useCallback((edge: GraphEdge | null) => {
    setSelectedEdgeId(edge ? edge.id : null);
    if (edge) setSelectedNodeId(null);
  }, []);

  // Pan & Zoom controls
  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => Math.min(Math.max(Number((prev + delta).toFixed(2)), 0.4), 2.5));
  };

  const handleResetView = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleFitGraph = () => {
    if (visibleNodes.length === 0) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of visibleNodes) {
      const x = n.x ?? 425;
      const y = n.y ?? 280;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const padding = 80;
    const width = Math.max(maxX - minX + padding * 2, 400);
    const height = Math.max(maxY - minY + padding * 2, 300);
    const scaleX = 850 / width;
    const scaleY = 560 / height;
    const fitScale = Math.min(Math.max(Math.min(scaleX, scaleY), 0.5), 1.4);

    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    setZoomLevel(Number(fitScale.toFixed(2)));
    setPanOffset({
      x: Math.round(425 - midX),
      y: Math.round(280 - midY),
    });
  };

  const handleFocusSelected = () => {
    if (!selectedNode || selectedNode.x === undefined || selectedNode.y === undefined) return;
    setPanOffset({
      x: Math.round(425 - selectedNode.x),
      y: Math.round(280 - selectedNode.y),
    });
    setZoomLevel(1.2);
  };

  // Drag-to-pan handlers
  const onMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).tagName === 'svg' || (e.target as HTMLElement).tagName === 'rect') {
      setIsPanning(true);
      setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
    }
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    setPanOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const onMouseUp = () => {
    setIsPanning(false);
  };

  // Node Icons
  const getNodeIcon = (type: GraphNodeType) => {
    switch (type) {
      case 'TRACE_OBJECT':
        return FileText;
      case 'SOURCE':
        return Radio;
      case 'EVIDENCE':
        return Shield;
      case 'EVENT':
        return Clock;
      case 'REVISION':
        return BookOpen;
      case 'PERSON':
        return User;
      case 'WEBSITE':
        return Globe;
      case 'IDENTIFIER':
        return Binary;
      default:
        return FileCode;
    }
  };

  // Node Colors by Type
  const getNodeColorClass = (type: GraphNodeType, isSelected: boolean) => {
    if (isSelected) {
      return 'fill-[#10141f] stroke-emerald-400 stroke-2 filter drop-shadow-[0_0_12px_rgba(16,185,129,0.5)]';
    }
    switch (type) {
      case 'TRACE_OBJECT':
        return 'fill-[#121624] stroke-sky-400/80 stroke-2';
      case 'SOURCE':
        return 'fill-[#111827] stroke-indigo-400/70 stroke-1.5';
      case 'EVIDENCE':
        return 'fill-[#091e16] stroke-emerald-400/80 stroke-1.5';
      case 'EVENT':
        return 'fill-[#1c1917] stroke-amber-400/70 stroke-1.5';
      case 'REVISION':
        return 'fill-[#0c1a2e] stroke-sky-400/70 stroke-1.5';
      case 'PERSON':
        return 'fill-[#1e1329] stroke-purple-400/70 stroke-1.5';
      case 'IDENTIFIER':
        return 'fill-[#1b1c20] stroke-teal-400/70 stroke-1.5';
      case 'WEBSITE':
        return 'fill-[#0b1b1b] stroke-cyan-400/70 stroke-1.5';
      default:
        return 'fill-[#0f1117] stroke-white/20 stroke-1';
    }
  };

  const getNodeIconColor = (type: GraphNodeType) => {
    switch (type) {
      case 'TRACE_OBJECT':
        return 'text-sky-400';
      case 'SOURCE':
        return 'text-indigo-400';
      case 'EVIDENCE':
        return 'text-emerald-400';
      case 'EVENT':
        return 'text-amber-400';
      case 'REVISION':
        return 'text-sky-300';
      case 'PERSON':
        return 'text-purple-300';
      case 'IDENTIFIER':
        return 'text-teal-300';
      case 'WEBSITE':
        return 'text-cyan-300';
      default:
        return 'text-zinc-400';
    }
  };

  // Inspect Evidence Action Helper
  const handleInspectEvidence = async (evidenceId: string) => {
    try {
      const allEv = await traceStore.getAllEvidence();
      const cleanId = evidenceId.replace(/^node-evidence-/, '').trim();
      const match = allEv.find((e) => e.id === cleanId || e.id === evidenceId);
      if (match) {
        setInspectEvidenceItem(match);
      } else {
        router.push(`/app/evidence?traceId=${selectedTraceId !== 'all' ? selectedTraceId : ''}`);
      }
    } catch {
      router.push('/app/evidence');
    }
  };

  // Inspect Revision Action Helper
  const handleInspectRevision = async (node: GraphNode) => {
    try {
      const allEvts = await traceStore.getAllEvents();
      const revId = node.externalId || node.id.replace(/^node-rev-/, '');
      const match = allEvts.find((e) => e.revisionId === revId || e.id === node.id);
      if (match) {
        setInspectRevisionEvent(match);
      } else {
        router.push(`/app/timeline?traceId=${node.traceObjectId || ''}`);
      }
    } catch {
      router.push('/app/timeline');
    }
  };

  if (!hasLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center p-12">
        <div className="text-center font-mono text-xs text-zinc-500">
          Initializing deterministic relationship matrix...
        </div>
      </div>
    );
  }

  // Section 22 Empty State Check: If real mode and no traces exist
  const hasNoRealTraces = isReal && realTraces.length === 0 && realNodes.length === 0;

  return (
    <div className="flex-1 p-6 md:p-8 max-w-[1750px] mx-auto w-full flex flex-col space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/5">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-white font-mono flex items-center gap-2">
              <Share2 size={22} className="text-emerald-400" />
              <span>Trace Graph</span>
            </h1>

            {isReal ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                REAL USER GRAPH ({realNodes.length} NODES • {realEdges.length} EDGES)
              </span>
            ) : (
              <DemoBadge label="Demo Graph Topology (Synthetic Model)" />
            )}
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Forensic relationship intelligence mapping observed trace objects, revisions, signers, and provenance chains.
          </p>
        </div>

        {/* Partition Switcher & Add Trace */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center p-1 bg-zinc-900 rounded-xl border border-white/5 text-xs font-mono">
            <button
              onClick={() => {
                setDataMode('real');
                setSelectedNode(null);
                setSelectedEdge(null);
              }}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                isReal
                  ? 'bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/30'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Real User Graph ({realNodes.length})
            </button>
            <button
              onClick={() => {
                setDataMode('demo');
                setSelectedNode(null);
                setSelectedEdge(null);
              }}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                !isReal
                  ? 'bg-amber-500/10 text-amber-300 font-semibold border border-amber-500/30'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Demo Graph ({DEMO_CANONICAL_NODES.length})
            </button>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsAddTraceOpen(true)}
            className="text-xs flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>Add Trace</span>
          </Button>
        </div>
      </div>

      {/* Mode Status Banner */}
      {!isReal ? (
        <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-xs text-amber-300/90 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Sparkles size={16} className="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold text-amber-300">Demo Reference Topology:</span> The nodes and relational connections below demonstrate RETRACE graph modeling with synthetic sample items. They do not represent real user data.
            </div>
          </div>
          {realNodes.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDataMode('real')}
              className="text-xs shrink-0 text-amber-300 border-amber-500/30"
            >
              Switch to Real Graph
            </Button>
          )}
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-300/90 flex items-start gap-3">
          <ShieldCheck size={16} className="text-emerald-400 mt-0.5 shrink-0" />
          <div className="leading-relaxed">
            <span className="font-semibold text-emerald-300">Evidence-Backed Real Graph:</span> Every relationship in this graph has an authorized provenance record. RETRACE never invents connections without source evidence.
          </div>
        </div>
      )}

      {/* Trace Selector & Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          {/* Target Trace Selector (when multiple real traces exist) */}
          {isReal && realTraces.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono text-zinc-500 uppercase">Focus Trace:</span>
              <button
                onClick={() => setSelectedTraceId('all')}
                className={`text-xs px-2.5 py-1 rounded-lg font-mono transition-colors ${
                  selectedTraceId === 'all'
                    ? 'bg-zinc-800 text-white border border-white/10'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                All Traces ({realTraces.length})
              </button>
              {realTraces.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedTraceId(t.id)}
                  className={`text-xs px-2.5 py-1 rounded-lg font-mono truncate max-w-xs transition-colors ${
                    selectedTraceId === t.id
                      ? 'bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/30'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                  title={t.name}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}

          {/* Quick Search */}
          <div className="relative min-w-[240px]">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Search nodes, authors, hashes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg pl-8 pr-3 py-1 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50 font-mono"
            />
          </div>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-white/5 text-xs">
          {/* 1. Node Type Filter */}
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-zinc-500 uppercase block">Node Type:</span>
            <select
              value={selectedNodeTypeFilter}
              onChange={(e) => setSelectedNodeTypeFilter(e.target.value as 'ALL' | GraphNodeType)}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-emerald-500/40"
            >
              <option value="ALL">All Node Types</option>
              <option value="TRACE_OBJECT">Trace Objects</option>
              <option value="SOURCE">Sources</option>
              <option value="EVIDENCE">Evidence</option>
              <option value="EVENT">Events</option>
              <option value="REVISION">Revisions</option>
              <option value="PERSON">People / Authors</option>
              <option value="IDENTIFIER">Identifiers (Hashes)</option>
              <option value="WEBSITE">Websites</option>
            </select>
          </div>

          {/* 2. Relationship Filter */}
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-zinc-500 uppercase block">Relationship:</span>
            <select
              value={selectedRelFilter}
              onChange={(e) => setSelectedRelFilter(e.target.value as 'ALL' | RelationshipType)}
              className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-emerald-500/40"
            >
              <option value="ALL">All Relationships</option>
              <option value="HAS_EVIDENCE">HAS_EVIDENCE</option>
              <option value="HAS_EVENT">HAS_EVENT</option>
              <option value="HAS_REVISION">HAS_REVISION</option>
              <option value="EDITED_BY">EDITED_BY</option>
              <option value="SUPPORTED_BY">SUPPORTED_BY</option>
              <option value="DERIVED_FROM">DERIVED_FROM</option>
              <option value="OBSERVED_FROM">OBSERVED_FROM</option>
              <option value="REFERENCES">REFERENCES</option>
              <option value="HAS_IDENTIFIER">HAS_IDENTIFIER</option>
            </select>
          </div>

          {/* 3. Epistemic State & Depth Filter */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[10px] font-mono text-zinc-500 uppercase block">Epistemic State:</span>
              <select
                value={selectedEpistemicFilter}
                onChange={(e) => setSelectedEpistemicFilter(e.target.value as 'ALL' | GraphEpistemicState)}
                className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-emerald-500/40"
              >
                <option value="ALL">All States</option>
                <option value="OBSERVED">OBSERVED</option>
                <option value="VERIFIED">VERIFIED</option>
                <option value="INFERRED">INFERRED</option>
                <option value="UNKNOWN">UNKNOWN</option>
              </select>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-mono text-zinc-500 uppercase block">Graph Depth:</span>
              <select
                value={traversalDepth}
                onChange={(e) => setTraversalDepth(Number(e.target.value))}
                className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-emerald-500/40"
              >
                <option value="1">Depth 1 (Direct)</option>
                <option value="2">Depth 2 (Standard)</option>
                <option value="3">Depth 3 (Extended)</option>
                <option value="5">Full Neighborhood</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main Canvas & Inspector Section */}
      {hasNoRealTraces ? (
        // SECTION 22 REQUIRED EMPTY STATE
        <div className="p-16 text-center rounded-3xl bg-zinc-950/60 border border-white/10 space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center mx-auto text-zinc-500">
            <Share2 size={26} className="text-zinc-400" />
          </div>
          <h2 className="text-lg font-bold text-white font-mono">
            No trace graph available.
          </h2>
          <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
            Create a trace or connect an authorized source to build your investigation graph.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsAddTraceOpen(true)}
              className="text-xs"
            >
              <Plus size={14} className="mr-1" />
              <span>Add Trace or Ingest Wikipedia</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDataMode('demo')}
              className="text-xs border-amber-500/30 text-amber-300"
            >
              <span>Explore Demo Graph Topology</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main SVG Interactive Canvas (lg:col-span-8 or 9) */}
          <div className="lg:col-span-8 xl:col-span-9 rounded-3xl bg-[#07090e] border border-white/10 relative overflow-hidden h-[660px] flex flex-col shadow-2xl">
            {/* Canvas Toolbar overlay */}
            <div className="absolute top-4 left-4 z-20 flex items-center gap-1.5 p-1.5 rounded-xl bg-zinc-900/90 backdrop-blur-md border border-white/10 shadow-lg text-xs font-mono">
              <button
                onClick={() => handleZoom(0.15)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
                title="Zoom In"
              >
                <ZoomIn size={16} />
              </button>
              <button
                onClick={() => handleZoom(-0.15)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
                title="Zoom Out"
              >
                <ZoomOut size={16} />
              </button>
              <button
                onClick={handleResetView}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
                title="Reset View (100%)"
              >
                <RotateCcw size={16} />
              </button>
              <button
                onClick={handleFitGraph}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
                title="Fit Graph to View"
              >
                <Maximize2 size={16} />
              </button>
              {selectedNode && (
                <button
                  onClick={handleFocusSelected}
                  className="p-1.5 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                  title="Focus Selected Node"
                >
                  <Focus size={16} />
                </button>
              )}
              <div className="h-4 w-px bg-white/10 mx-1" />
              <span className="font-mono text-[10px] text-zinc-400 px-1">
                {Math.round(zoomLevel * 100)}%
              </span>
            </div>

            {/* Canvas Status & Counter Badge */}
            <div className="absolute top-4 right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900/85 backdrop-blur-md border border-white/5 text-[11px] font-mono text-zinc-400">
              <span className="text-sky-400">NODES: {visibleNodes.length}</span>
              <span className="text-zinc-600">•</span>
              <span className="text-emerald-400">EDGES: {visibleEdges.length}</span>
            </div>

            {/* Interactive SVG Canvas */}
            <div
              className="w-full h-full overflow-hidden flex items-center justify-center relative cursor-grab active:cursor-grabbing select-none"
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
            >
              <svg
                ref={svgRef}
                className="w-full h-full"
                viewBox="0 0 850 560"
              >
                <defs>
                  {/* Forensic Background Grid */}
                  <pattern id="forensicGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#182030" strokeWidth="0.6" strokeOpacity="0.4" />
                    <circle cx="0" cy="0" r="1" fill="#334155" opacity="0.6" />
                  </pattern>

                  {/* Edge Arrow Markers */}
                  <marker
                    id="arrow-observed"
                    markerWidth="8"
                    markerHeight="6"
                    refX="24"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3, 0 6" fill="#38bdf8" opacity="0.8" />
                  </marker>
                  <marker
                    id="arrow-verified"
                    markerWidth="8"
                    markerHeight="6"
                    refX="24"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3, 0 6" fill="#10b981" opacity="0.9" />
                  </marker>
                  <marker
                    id="arrow-inferred"
                    markerWidth="8"
                    markerHeight="6"
                    refX="24"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3, 0 6" fill="#c084fc" opacity="0.8" />
                  </marker>
                </defs>

                {/* Background Grid Rect */}
                <rect width="850" height="560" fill="#07090e" />
                <rect width="850" height="560" fill="url(#forensicGrid)" />

                {/* Transform container for Pan & Zoom */}
                <g
                  transform={`translate(${panOffset.x}, ${panOffset.y}) scale(${zoomLevel})`}
                  style={{ transformOrigin: '425px 280px', transition: isPanning ? 'none' : 'transform 0.15s ease-out' }}
                >
                  {/* Forensic Radar Orbit Rings */}
                  <circle cx="425" cy="280" r="160" fill="none" stroke="#1e293b" strokeWidth="1" strokeDasharray="4 6" opacity="0.5" />
                  <circle cx="425" cy="280" r="270" fill="none" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="3 8" opacity="0.4" />

                  {/* 1. RENDER EDGES */}
                  {visibleEdges.map((edge) => {
                    const source = activeNodeMap.get(edge.fromNodeId);
                    const target = activeNodeMap.get(edge.toNodeId);
                    if (!source || !target || source.x === undefined || target.x === undefined || source.y === undefined || target.y === undefined) {
                      return null;
                    }

                    const isSelected = selectedEdge?.id === edge.id;
                    const isConnectedToSelectedNode =
                      selectedNode && (selectedNode.id === source.id || selectedNode.id === target.id);

                    const strokeColor = isSelected
                      ? '#10b981'
                      : isConnectedToSelectedNode
                      ? '#38bdf8'
                      : edge.epistemicState === 'VERIFIED'
                      ? '#059669'
                      : edge.epistemicState === 'INFERRED'
                      ? '#a855f7'
                      : '#334155';

                    const strokeWidth = isSelected ? 2.5 : isConnectedToSelectedNode ? 2 : 1.2;
                    const strokeDash = edge.epistemicState === 'INFERRED' ? '4 3' : 'none';

                    const midX = (source.x + target.x) / 2;
                    const midY = (source.y + target.y) / 2;

                    const markerId =
                      edge.epistemicState === 'VERIFIED'
                        ? 'url(#arrow-verified)'
                        : edge.epistemicState === 'INFERRED'
                        ? 'url(#arrow-inferred)'
                        : 'url(#arrow-observed)';

                    return (
                      <g
                        key={edge.id}
                        className="cursor-pointer group"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEdge(edge);
                          setSelectedNode(null);
                        }}
                      >
                        {/* Hidden thick click target */}
                        <line
                          x1={source.x}
                          y1={source.y}
                          x2={target.x}
                          y2={target.y}
                          stroke="transparent"
                          strokeWidth="14"
                        />

                        {/* Visible Edge Line */}
                        <line
                          x1={source.x}
                          y1={source.y}
                          x2={target.x}
                          y2={target.y}
                          stroke={strokeColor}
                          strokeWidth={strokeWidth}
                          strokeDasharray={strokeDash}
                          markerEnd={markerId}
                          opacity={isSelected || isConnectedToSelectedNode ? 1 : 0.6}
                          className="transition-all"
                        />

                        {/* Edge Label Badge */}
                        <g transform={`translate(${midX}, ${midY - 8})`}>
                          <rect
                            x="-34"
                            y="-8"
                            width="68"
                            height="15"
                            rx="4"
                            fill="#0b0f19"
                            stroke={isSelected ? '#10b981' : '#1e293b'}
                            strokeWidth="1"
                            opacity="0.9"
                          />
                          <text
                            x="0"
                            y="2.5"
                            fill={isSelected ? '#34d399' : '#94a3b8'}
                            fontSize="8"
                            fontFamily="monospace"
                            fontWeight="600"
                            textAnchor="middle"
                            className="pointer-events-none select-none uppercase tracking-wider"
                          >
                            {edge.relationshipType.length > 12 ? edge.relationshipType.slice(0, 11) + '…' : edge.relationshipType}
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {/* 2. RENDER NODES */}
                  {visibleNodes.map((node) => {
                    const Icon = getNodeIcon(node.nodeType);
                    const isSelected = selectedNode?.id === node.id;
                    const isRoot = node.nodeType === 'TRACE_OBJECT';
                    const radius = isRoot ? 26 : 21;

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${node.x || 0}, ${node.y || 0})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNode(node);
                          setSelectedEdge(null);
                        }}
                        className="cursor-pointer group"
                      >
                        {/* Radar Pulse / Selection Halo */}
                        {isSelected && (
                          <circle
                            r={radius + 10}
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="1.5"
                            strokeDasharray="4 3"
                            className="animate-spin-slow opacity-80"
                          />
                        )}

                        {/* Node Surface */}
                        <circle
                          r={radius}
                          className={`transition-all ${getNodeColorClass(node.nodeType, isSelected)}`}
                        />

                        {/* Node Icon */}
                        <foreignObject
                          x="-10"
                          y="-10"
                          width="20"
                          height="20"
                          className="pointer-events-none"
                        >
                          <div className={`w-full h-full flex items-center justify-center ${getNodeIconColor(node.nodeType)}`}>
                            <Icon size={isRoot ? 16 : 13} />
                          </div>
                        </foreignObject>

                        {/* Epistemic Indicator Pip */}
                        <circle
                          cx={radius - 4}
                          cy={-radius + 4}
                          r="4"
                          className={
                            node.epistemicState === 'VERIFIED'
                              ? 'fill-emerald-400 stroke-[#07090e] stroke-1'
                              : node.epistemicState === 'INFERRED'
                              ? 'fill-purple-400 stroke-[#07090e] stroke-1'
                              : 'fill-sky-400 stroke-[#07090e] stroke-1'
                          }
                        />

                        {/* Node Label */}
                        <text
                          y={radius + 14}
                          textAnchor="middle"
                          fill={isSelected ? '#ffffff' : '#e2e8f0'}
                          fontSize={isRoot ? '10' : '9'}
                          fontWeight={isSelected || isRoot ? '600' : '400'}
                          fontFamily="monospace"
                          className="pointer-events-none select-none tracking-tight"
                        >
                          {node.label.length > 20 ? node.label.slice(0, 19) + '…' : node.label}
                        </text>

                        {/* Subtitle / Type Tag */}
                        {node.subtitle && (
                          <text
                            y={radius + 24}
                            textAnchor="middle"
                            fill="#64748b"
                            fontSize="7.5"
                            fontFamily="sans-serif"
                            className="pointer-events-none select-none"
                          >
                            {node.subtitle.length > 24 ? node.subtitle.slice(0, 23) + '…' : node.subtitle}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>

            {/* Bottom Canvas Help text */}
            <div className="p-3 border-t border-white/5 bg-[#05070b]/95 text-[11px] font-mono text-zinc-500 flex flex-wrap items-center justify-between px-6 gap-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-emerald-400" />
                <span>Evidence-driven graph: Every edge represents proven source relationships</span>
              </span>
              <span>FORENSIC MATRIX VIEW</span>
            </div>
          </div>

          {/* Right Inspector Panel (lg:col-span-4 or 3) */}
          <div className="lg:col-span-4 xl:col-span-3 rounded-3xl bg-zinc-950/80 border border-white/10 p-6 space-y-5 shadow-2xl">
            {/* Inspector Header */}
            <div className="flex items-center justify-between border-b border-white/5 pb-4">
              <div className="flex items-center gap-2">
                <Share2 size={16} className="text-emerald-400" />
                <h2 className="text-sm font-semibold text-white font-mono">
                  {selectedEdge ? 'Relationship Inspector' : 'Node Inspector'}
                </h2>
              </div>
              {selectedNode && (
                <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-white/5 uppercase">
                  {selectedNode.nodeType}
                </span>
              )}
              {selectedEdge && (
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 uppercase">
                  EDGE
                </span>
              )}
            </div>

            {/* A. If Node Selected (Section 10) */}
            {selectedNode && (
              <div className="space-y-4 text-xs">
                <div>
                  <div className="text-[10px] font-mono text-zinc-500 uppercase">
                    {selectedNode.nodeType} IDENTIFIER
                  </div>
                  <h3 className="text-sm font-bold text-white font-mono break-all mt-0.5">
                    {selectedNode.label}
                  </h3>
                  {selectedNode.subtitle && (
                    <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">{selectedNode.subtitle}</div>
                  )}
                </div>

                {/* Epistemic State Banner */}
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex items-center justify-between">
                  <span className="text-zinc-400 font-mono text-[11px]">Epistemic State</span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                      selectedNode.epistemicState === 'VERIFIED'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                        : selectedNode.epistemicState === 'INFERRED'
                        ? 'bg-purple-500/10 text-purple-300 border border-purple-500/30'
                        : 'bg-sky-500/10 text-sky-400 border border-sky-500/30'
                    }`}
                  >
                    {selectedNode.epistemicState}
                  </span>
                </div>

                {/* Node Metadata by Type */}
                <div className="space-y-2 p-3 rounded-xl bg-black/40 border border-white/5 font-mono text-[11px]">
                  {selectedNode.nodeType === 'TRACE_OBJECT' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Source:</span>
                        <span className="text-zinc-300">{selectedNode.sourceId || 'USER_PROVIDED'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">First Observed:</span>
                        <span className="text-zinc-300">{formatObservedDate(selectedNode.observedAt)}</span>
                      </div>
                      {selectedNode.evidenceCount !== undefined && (
                        <div className="flex justify-between">
                          <span className="text-zinc-500">Evidence Records:</span>
                          <span className="text-emerald-400 font-bold">{selectedNode.evidenceCount}</span>
                        </div>
                      )}
                      {selectedNode.eventCount !== undefined && (
                        <div className="flex justify-between">
                          <span className="text-zinc-500">Timeline Events:</span>
                          <span className="text-sky-400 font-bold">{selectedNode.eventCount}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Connected Nodes:</span>
                        <span className="text-white font-bold">{selectedNode.relatedNodeCount || 0}</span>
                      </div>
                    </>
                  )}

                  {selectedNode.nodeType === 'EVIDENCE' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Evidence ID:</span>
                        <span className="text-emerald-400 font-bold">{selectedNode.id.replace('node-evidence-', '')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Source:</span>
                        <span className="text-zinc-300">{selectedNode.sourceId || 'Local Vault'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Captured At:</span>
                        <span className="text-zinc-300">{formatObservedDate(selectedNode.capturedAt)}</span>
                      </div>
                      {selectedNode.hash && (
                        <div className="space-y-1 pt-1">
                          <span className="text-zinc-500 block text-[10px]">INTEGRITY DIGEST:</span>
                          <span className="text-emerald-300 block break-all text-[10px]">
                            {selectedNode.hash}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {selectedNode.nodeType === 'EVENT' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Historical Time:</span>
                        <span className="text-amber-300">{formatObservedDate(selectedNode.eventTime)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Observation Time:</span>
                        <span className="text-emerald-400">{formatObservedDate(selectedNode.observedAt)}</span>
                      </div>
                      {selectedNode.author && (
                        <div className="flex justify-between">
                          <span className="text-zinc-500">Actor / Author:</span>
                          <span className="text-white">{selectedNode.author}</span>
                        </div>
                      )}
                      {selectedNode.comment && (
                        <div className="space-y-0.5 pt-1 text-[11px] font-sans">
                          <span className="text-[10px] font-mono text-zinc-500 uppercase block">Description:</span>
                          <span className="text-zinc-300">{selectedNode.comment}</span>
                        </div>
                      )}
                    </>
                  )}

                  {selectedNode.nodeType === 'REVISION' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Revision ID:</span>
                        <span className="text-sky-300 font-bold">{selectedNode.externalId || selectedNode.id}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Historical Time:</span>
                        <span className="text-amber-300">{formatObservedDate(selectedNode.eventTime)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Author:</span>
                        <span className="text-white">{selectedNode.author || 'UNKNOWN'}</span>
                      </div>
                      {selectedNode.byteSize !== undefined && (
                        <div className="flex justify-between">
                          <span className="text-zinc-500">Byte Size:</span>
                          <span className="text-zinc-300">{formatBytes(selectedNode.byteSize)}</span>
                        </div>
                      )}
                      {selectedNode.comment && (
                        <div className="space-y-0.5 pt-1 text-[11px] font-sans">
                          <span className="text-[10px] font-mono text-zinc-500 uppercase block">Edit Summary:</span>
                          <span className="text-zinc-300">{selectedNode.comment}</span>
                        </div>
                      )}
                    </>
                  )}

                  {selectedNode.nodeType === 'PERSON' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Observed Identity:</span>
                        <span className="text-purple-300 font-bold">{selectedNode.label}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Evidence Source:</span>
                        <span className="text-zinc-300">{selectedNode.sourceId || 'Wikipedia Revisions'}</span>
                      </div>
                      <div className="text-[10px] text-zinc-500 pt-1 leading-relaxed">
                        Identity safety invariant: RETRACE reflects only the exact author signature observed in source evidence. No secondary persona or personal data is inferred.
                      </div>
                    </>
                  )}

                  {selectedNode.nodeType === 'IDENTIFIER' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Type:</span>
                        <span className="text-teal-300 font-bold">SHA-256 Bitstream Hash</span>
                      </div>
                      {selectedNode.sha256 && (
                        <div className="space-y-0.5 pt-1">
                          <span className="text-[10px] text-zinc-500 uppercase block">Digest:</span>
                          <span className="text-emerald-300 block break-all text-[10px] select-all">
                            {selectedNode.sha256}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Section 14: Action Navigation Links */}
                <div className="pt-2 border-t border-white/5 space-y-2">
                  {selectedNode.nodeType === 'TRACE_OBJECT' && (
                    <Link href={`/app/trace?id=${selectedNode.traceObjectId || selectedNode.id.replace('node-trace-', '')}`}>
                      <Button variant="primary" size="sm" className="w-full text-xs flex items-center justify-center gap-1.5">
                        <FileText size={13} />
                        <span>Open Trace</span>
                      </Button>
                    </Link>
                  )}

                  {selectedNode.nodeType === 'EVIDENCE' && (
                    <button
                      onClick={() => handleInspectEvidence(selectedNode.id)}
                      className="w-full"
                    >
                      <Button variant="primary" size="sm" className="w-full text-xs flex items-center justify-center gap-1.5">
                        <Shield size={13} />
                        <span>View Evidence</span>
                      </Button>
                    </button>
                  )}

                  {selectedNode.nodeType === 'EVENT' && (
                    <Link href={`/app/timeline?traceId=${selectedNode.traceObjectId || ''}`}>
                      <Button variant="primary" size="sm" className="w-full text-xs flex items-center justify-center gap-1.5">
                        <Clock size={13} />
                        <span>View Timeline Event</span>
                      </Button>
                    </Link>
                  )}

                  {selectedNode.nodeType === 'REVISION' && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleInspectRevision(selectedNode)}
                      className="w-full text-xs flex items-center justify-center gap-1.5"
                    >
                      <BookOpen size={13} />
                      <span>Inspect Revision</span>
                    </Button>
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleFocusSelected}
                    className="w-full text-xs flex items-center justify-center gap-1.5 border-white/10"
                  >
                    <Focus size={13} />
                    <span>Center in Canvas</span>
                  </Button>
                </div>
              </div>
            )}

            {/* B. If Edge Selected (Section 11) */}
            {selectedEdge && (
              <div className="space-y-4 text-xs font-mono">
                <div>
                  <div className="text-[10px] font-mono text-emerald-400 uppercase">
                    RELATIONSHIP PROVENANCE
                  </div>
                  <h3 className="text-base font-bold text-white font-mono mt-0.5">
                    {selectedEdge.relationshipType}
                  </h3>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {selectedEdge.reason || 'Evidence-backed cryptographic relationship.'}
                  </div>
                </div>

                {/* From / To Node Badges */}
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-500 text-[10px]">FROM NODE:</span>
                    <button
                      onClick={() => {
                        const target = activeNodeMap.get(selectedEdge.fromNodeId);
                        if (target) {
                          setSelectedNode(target);
                          setSelectedEdge(null);
                        }
                      }}
                      className="text-white hover:text-emerald-400 font-bold text-xs truncate max-w-[150px]"
                    >
                      {activeNodeMap.get(selectedEdge.fromNodeId)?.label || selectedEdge.fromNodeId}
                    </button>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-500 text-[10px]">TO NODE:</span>
                    <button
                      onClick={() => {
                        const target = activeNodeMap.get(selectedEdge.toNodeId);
                        if (target) {
                          setSelectedNode(target);
                          setSelectedEdge(null);
                        }
                      }}
                      className="text-white hover:text-emerald-400 font-bold text-xs truncate max-w-[150px]"
                    >
                      {activeNodeMap.get(selectedEdge.toNodeId)?.label || selectedEdge.toNodeId}
                    </button>
                  </div>
                </div>

                {/* Epistemic State */}
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex items-center justify-between">
                  <span className="text-zinc-400">Epistemic State</span>
                  <span className="text-sky-400 font-bold">{selectedEdge.epistemicState}</span>
                </div>

                {/* Provenance Evidence */}
                <div className="space-y-2">
                  <div className="text-[10px] font-mono text-zinc-500 uppercase">
                    Backing Evidence ({selectedEdge.sourceEvidenceIds.length})
                  </div>
                  <div className="space-y-1.5">
                    {selectedEdge.sourceEvidenceIds.map((evId) => (
                      <div
                        key={evId}
                        className="p-2 rounded-lg bg-zinc-900/70 border border-white/5 flex items-center justify-between text-[11px]"
                      >
                        <span className="text-emerald-400 truncate">{evId}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleInspectEvidence(evId)}
                          className="h-6 text-[10px] px-2 text-zinc-300 hover:text-white"
                        >
                          <span>Inspect Evidence</span>
                          <ChevronRight size={11} className="ml-0.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/40 border border-white/5 text-[11px] text-zinc-400 leading-relaxed font-sans">
                  Notice: The edge never appears stronger than its underlying evidence.
                </div>
              </div>
            )}

            {/* C. Empty Selection Prompt */}
            {!selectedNode && !selectedEdge && (
              <div className="p-8 text-center text-xs text-zinc-500 font-mono">
                Click any node or relationship edge in the canvas to inspect provenance dependencies.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 13: GRAPH LEGEND */}
      <div className="p-4 rounded-2xl bg-zinc-950/70 border border-white/5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
          <SlidersHorizontal size={14} className="text-emerald-400" />
          <span className="uppercase font-semibold tracking-wider">GRAPH LEGEND & VOCABULARY</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px] font-mono">
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <FileText size={13} className="text-sky-400 shrink-0" />
            <span className="text-zinc-300 truncate">TRACE OBJECT</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <Radio size={13} className="text-indigo-400 shrink-0" />
            <span className="text-zinc-300 truncate">SOURCE</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <Shield size={13} className="text-emerald-400 shrink-0" />
            <span className="text-zinc-300 truncate">EVIDENCE</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <Clock size={13} className="text-amber-400 shrink-0" />
            <span className="text-zinc-300 truncate">EVENT</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <BookOpen size={13} className="text-sky-300 shrink-0" />
            <span className="text-zinc-300 truncate">REVISION</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <User size={13} className="text-purple-300 shrink-0" />
            <span className="text-zinc-300 truncate">PERSON</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <Binary size={13} className="text-teal-300 shrink-0" />
            <span className="text-zinc-300 truncate">IDENTIFIER</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-zinc-900/50 border border-white/5">
            <Globe size={13} className="text-cyan-300 shrink-0" />
            <span className="text-zinc-300 truncate">WEBSITE</span>
          </div>
        </div>

        {/* Epistemic Labels Legend */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/5 text-[11px] font-mono text-zinc-400">
          <span className="text-zinc-500 uppercase">Epistemic States:</span>
          <div className="flex items-center gap-1 text-sky-400">
            <Eye size={12} />
            <span>OBSERVED (Directly captured from source)</span>
          </div>
          <div className="flex items-center gap-1 text-emerald-400">
            <ShieldCheck size={12} />
            <span>VERIFIED (Cryptographic proof / witness)</span>
          </div>
          <div className="flex items-center gap-1 text-purple-400">
            <Sparkles size={12} />
            <span>INFERRED (Derived from evidence)</span>
          </div>
          <div className="flex items-center gap-1 text-zinc-500">
            <Info size={12} />
            <span>UNKNOWN (Information unavailable)</span>
          </div>
        </div>
      </div>

      {/* INSPECT EVIDENCE MODAL */}
      {inspectEvidenceItem && (
        <Modal
          isOpen={true}
          onClose={() => setInspectEvidenceItem(null)}
          maxWidth="lg"
          title={
            <div className="flex items-center gap-2 font-mono text-emerald-400">
              <ShieldCheck size={18} />
              <span>Evidence Provenance: {inspectEvidenceItem.id}</span>
            </div>
          }
          description="Cryptographic evidence record anchoring graph relationship."
        >
          <div className="space-y-4 text-xs font-mono">
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
              <span className="text-[10px] text-zinc-500 uppercase">SHA-256 DIGEST:</span>
              <div className="text-emerald-400 break-all select-all">
                {inspectEvidenceItem.sha256 || inspectEvidenceItem.hash}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">SOURCE</span>
                <span className="text-white mt-0.5 block">{inspectEvidenceItem.sourceName}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">EPISTEMIC STATE</span>
                <span className="text-sky-400 font-bold mt-0.5 block">{inspectEvidenceItem.epistemicState || 'OBSERVED'}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">CAPTURED TIME</span>
                <span className="text-zinc-200 mt-0.5 block">{formatObservedDate(inspectEvidenceItem.capturedAt)}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">EVIDENCE TYPE</span>
                <span className="text-zinc-300 mt-0.5 block">{inspectEvidenceItem.evidenceType}</span>
              </div>
            </div>

            {inspectEvidenceItem.provenanceChain && (
              <div className="space-y-1.5">
                <span className="text-[10px] text-zinc-500 uppercase">Provenance Chain:</span>
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1 text-zinc-300 text-[11px]">
                  {inspectEvidenceItem.provenanceChain.map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-emerald-400 text-[10px]">{idx + 1}.</span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Link
                href={`/app/evidence${inspectEvidenceItem.traceObjectId ? `?traceId=${inspectEvidenceItem.traceObjectId}` : ''}`}
                onClick={() => setInspectEvidenceItem(null)}
              >
                <Button variant="outline" size="sm" className="text-xs">
                  <span>Open in Evidence Vault</span>
                  <ExternalLink size={12} className="ml-1" />
                </Button>
              </Link>
              <Button variant="secondary" size="sm" onClick={() => setInspectEvidenceItem(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* INSPECT REVISION MODAL */}
      {inspectRevisionEvent && (
        <Modal
          isOpen={true}
          onClose={() => setInspectRevisionEvent(null)}
          maxWidth="lg"
          title={
            <div className="flex items-center gap-2 font-mono text-sky-400">
              <BookOpen size={18} />
              <span>Revision #{inspectRevisionEvent.revisionId || inspectRevisionEvent.id}</span>
            </div>
          }
          description="Public MediaWiki historical revision recorded in trace graph."
        >
          <div className="space-y-4 text-xs font-mono">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">HISTORICAL EVENT TIME</span>
                <span className="text-amber-300 font-semibold mt-0.5 block">
                  {formatObservedDate(inspectRevisionEvent.historicalTimestamp || inspectRevisionEvent.timestamp)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">OBSERVED BY RETRACE</span>
                <span className="text-emerald-400 mt-0.5 block">{formatObservedDate(inspectRevisionEvent.observedAt)}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">AUTHOR / EDITOR</span>
                <span className="text-white mt-0.5 block">{inspectRevisionEvent.author || 'UNKNOWN'}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
                <span className="text-zinc-500 text-[10px] block">EPISTEMIC STATE</span>
                <span className="text-sky-400 font-bold mt-0.5 block">{inspectRevisionEvent.epistemicState || 'OBSERVED'}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-900/40 border border-white/5 space-y-1">
              <span className="text-[10px] text-zinc-500 uppercase">Edit Summary:</span>
              <p className="text-zinc-300 font-sans text-xs">
                {inspectRevisionEvent.comment || inspectRevisionEvent.description}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Link
                href={`/app/timeline?traceId=${inspectRevisionEvent.objectId || ''}`}
                onClick={() => setInspectRevisionEvent(null)}
              >
                <Button variant="outline" size="sm" className="text-xs">
                  <span>View in Timeline</span>
                  <ExternalLink size={12} className="ml-1" />
                </Button>
              </Link>
              <Button variant="secondary" size="sm" onClick={() => setInspectRevisionEvent(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add Trace Modal */}
      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
        onTraceCreated={() => {
          loadVaultData();
          setDataMode('real');
        }}
      />
    </div>
  );
}

export default function GraphWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="text-center font-mono text-xs text-zinc-500">
            Loading investigation graph...
          </div>
        </div>
      }
    >
      <GraphWorkspaceContent />
    </Suspense>
  );
}
