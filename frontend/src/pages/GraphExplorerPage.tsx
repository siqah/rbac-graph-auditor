import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type EdgeMouseHandler,
  type NodeMouseHandler,
} from '@xyflow/react';
import {
  Info,
  LayoutGrid,
  ListFilter,
  Maximize2,
  RotateCcw,
  Tags,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  AccessEdge,
  type AccessEdgeGlow,
  type AccessEdgeRoute,
  type AccessFlowEdge,
} from '../components/graph/AccessEdge';
import {
  AccessNode,
  type AccessFlowNode,
  type AccessNodeVariant,
} from '../components/graph/AccessNode';
import { GraphFindingsPanel } from '../components/graph/GraphFindingsPanel';
import { GraphInspector } from '../components/graph/GraphInspector';
import { WhatIfPanel } from '../components/graph/WhatIfPanel';
import { NODE_TYPE_ICON } from '../components/graph/nodeIcons';
import { NoSnapshots } from '../components/NoSnapshots';
import { ErrorBlock, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { NODE_HEIGHT, NODE_WIDTH, layoutGraph } from '../lib/graphLayout';
import {
  FINDING_TYPE_META,
  NODE_TYPE_META,
  NODE_TYPE_ORDER,
  SENSITIVITY_META,
  SEVERITY_META,
  edgeTripleKey,
  edgeTypeLabel,
  nodeAccent,
} from '../lib/presentation';
import { useShell } from '../lib/shell';
import type {
  AnalysisResponse,
  Finding,
  GraphEdge,
  GraphNode,
  GraphResponse,
  Snapshot,
} from '../lib/types';
import { cn, errorMessage, pluralize } from '../lib/utils';

type HighlightMode = 'none' | 'finding' | 'node' | 'edge';
type DrawerTab = 'inspector' | 'whatif';

interface HighlightInfo {
  mode: HighlightMode;
  nodes: Set<string>;
  edges: Set<number>;
  color: string;
  selectedNodeId: string | null;
  chipTitle: string | null;
  chipSub: string | null;
}

const NODE_TYPES = { access: AccessNode };
const EDGE_TYPES = { access: AccessEdge };
const PRO_OPTIONS = { hideAttribution: true };

// Neutral chrome for node/edge inspection; finding paths carry their severity color.
const ACTIVE_ACCENT = '#94A3B8';
const EDGE_NORMAL = '#3A4659';
const EDGE_DIMMED_MARKER = 'rgba(58,70,89,0.22)';

/* -------------------------------------------------------------------------- */
/* Page entry: snapshot guards + React Flow provider                          */
/* -------------------------------------------------------------------------- */

function WorkbenchSkeleton({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-0 w-full bg-canvas" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div
        className="hidden w-[288px] shrink-0 flex-col border-r border-line bg-paper p-3 xl:w-[304px] lg:flex"
        aria-hidden="true"
      >
        <div className="skeleton h-3 w-20 rounded" />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="skeleton h-6 w-16 rounded-md" />
          ))}
        </div>
        <div className="skeleton mt-3 h-7 w-full rounded-md" />
        <div className="mt-3 space-y-1.5">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="rounded-md border border-line p-2.5">
              <div className="flex items-center gap-2">
                <div className="skeleton h-1.5 w-1.5 rounded-full" />
                <div className="skeleton h-2.5 w-20 rounded" />
                <div className="skeleton ml-auto h-4 w-12 rounded" />
              </div>
              <div className="skeleton mt-2 h-3 w-4/5 rounded" />
              <div className="skeleton mt-2 h-2.5 w-3/5 rounded opacity-70" />
            </div>
          ))}
        </div>
      </div>
      <div className="dot-grid relative min-w-0 flex-1 overflow-hidden" aria-hidden="true">
        <div className="flex h-10 items-center gap-2 border-b border-line bg-paper px-3">
          <div className="skeleton h-4 w-10 rounded" />
          <div className="skeleton h-3 w-32 rounded" />
          <div className="skeleton ml-auto h-6 w-20 rounded-md" />
        </div>
        <div className="absolute left-1/2 top-1/2 w-[min(360px,80%)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-paper/90 p-5 text-center">
          <div className="mx-auto flex w-fit items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-500">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-400" />
            {label}
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton h-12 w-24 rounded-md" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function GraphExplorerPage() {
  const { selectedSnapshot, snapshotsLoading, snapshotsError, refetchSnapshots } = useShell();
  const [, setSearchParams] = useSearchParams();
  const previousSnapshotRef = useRef<string | null>(selectedSnapshot?.id ?? null);

  // Clear selections from the previous graph whenever the active snapshot changes.
  useEffect(() => {
    const current = selectedSnapshot?.id ?? null;
    const previous = previousSnapshotRef.current;
    previousSnapshotRef.current = current;
    if (!previous || !current || previous === current) return;
    setSearchParams(
      (prev) => {
        if (!prev.has('finding') && !prev.has('node') && !prev.has('edge')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('finding');
        next.delete('node');
        next.delete('edge');
        return next;
      },
      { replace: true },
    );
  }, [selectedSnapshot?.id, setSearchParams]);

  if (snapshotsLoading && !selectedSnapshot) {
    return <WorkbenchSkeleton label="Loading snapshots…" />;
  }

  if (snapshotsError && !selectedSnapshot) {
    return (
      <div className="h-full overflow-y-auto p-4 sm:p-6">
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  if (!selectedSnapshot) {
    return (
      <div className="h-full overflow-y-auto p-4 sm:p-6">
        <NoSnapshots />
      </div>
    );
  }

  return (
    <ReactFlowProvider>
      <GraphExplorerLoader snapshot={selectedSnapshot} />
    </ReactFlowProvider>
  );
}

/* -------------------------------------------------------------------------- */
/* Data loading                                                               */
/* -------------------------------------------------------------------------- */

function GraphExplorerLoader({ snapshot }: { snapshot: Snapshot }) {
  const graphQuery = useQuery({
    queryKey: ['graph', snapshot.id],
    queryFn: () => api.getGraph(snapshot.id),
  });
  const analysisQuery = useQuery({
    queryKey: ['analysis', snapshot.id],
    queryFn: () => api.getAnalysis(snapshot.id),
  });

  if (graphQuery.isLoading || analysisQuery.isLoading) {
    return <WorkbenchSkeleton label={`Laying out ${snapshot.label}…`} />;
  }

  if (graphQuery.isError || analysisQuery.isError || !graphQuery.data || !analysisQuery.data) {
    const message = graphQuery.isError
      ? errorMessage(graphQuery.error)
      : analysisQuery.isError
        ? errorMessage(analysisQuery.error)
        : 'The snapshot data is unavailable right now.';
    return (
      <div className="h-full overflow-y-auto p-4 sm:p-6">
        <ErrorBlock
          title={`Could not load ${snapshot.label}`}
          message={message}
          onRetry={() => {
            if (graphQuery.isError) void graphQuery.refetch();
            if (analysisQuery.isError) void analysisQuery.refetch();
          }}
        />
      </div>
    );
  }

  return (
    <GraphExplorer
      key={snapshot.id}
      snapshot={snapshot}
      graph={graphQuery.data}
      analysis={analysisQuery.data}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Explorer                                                                   */
/* -------------------------------------------------------------------------- */

function ToolbarButton({
  icon: Icon,
  label,
  onClick,
  pressed,
  disabled,
  title,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={title ?? label}
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[10.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 disabled:cursor-not-allowed disabled:opacity-35',
        pressed
          ? 'bg-mist text-ink-950'
          : 'text-ink-600 hover:bg-mist hover:text-ink-950',
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden whitespace-nowrap sm:inline">{label}</span>
    </button>
  );
}

function GraphExplorer({
  snapshot,
  graph,
  analysis,
}: {
  snapshot: Snapshot;
  graph: GraphResponse;
  analysis: AnalysisResponse;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const findingParam = searchParams.get('finding');
  const nodeParam = searchParams.get('node');
  const edgeParam = searchParams.get('edge');

  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [legendOpen, setLegendOpen] = useState(false);
  const [showEdgeLabels, setShowEdgeLabels] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('inspector');
  const [drawerManualOpen, setDrawerManualOpen] = useState(false);
  const [mobileFindingsOpen, setMobileFindingsOpen] = useState(false);
  const [layoutRevision, setLayoutRevision] = useState(0);

  const { fitView } = useReactFlow();
  const nodesInitialized = useNodesInitialized();
  const lastFitKeyRef = useRef<string>('');
  const fitTimerRef = useRef<number | null>(null);

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          let changed = false;
          for (const [key, value] of Object.entries(updates)) {
            if (value === null || value === '') {
              if (next.has(key)) {
                next.delete(key);
                changed = true;
              }
            } else if (next.get(key) !== value) {
              next.set(key, value);
              changed = true;
            }
          }
          return changed ? next : previous;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  /* ------------------------------ Graph data ------------------------------ */

  const graphNodes = graph.nodes;
  const graphEdges = graph.edges;
  const nodeById = useMemo(
    () => new Map<string, GraphNode>(graphNodes.map((node) => [node.externalId, node])),
    [graphNodes],
  );
  const edgeById = useMemo(
    () => new Map<number, GraphEdge>(graphEdges.map((edge) => [edge.id, edge])),
    [graphEdges],
  );
  const layout = useMemo(() => layoutGraph(graphNodes, graphEdges), [graphNodes, graphEdges]);
  const blastByNode = useMemo(
    () => new Map(analysis.blastRadius.map((entry) => [entry.externalId, entry])),
    [analysis.blastRadius],
  );
  const blastScoreMax = useMemo(
    () =>
      Math.max(
        0,
        ...analysis.blastRadius.map(
          (entry) => entry.criticalResources * 3 + entry.reachableResources + entry.reachableRoles,
        ),
      ),
    [analysis.blastRadius],
  );

  /* ----------------------------- Simulation ------------------------------- */

  const sortedRemovedIds = useMemo(() => [...removedIds].sort((a, b) => a - b), [removedIds]);
  const removedKey = sortedRemovedIds.join(',');
  const simActive = removedIds.length > 0;
  const removedIdSet = useMemo(() => new Set(removedIds), [removedIds]);
  const visibleEdges = useMemo(
    () => graphEdges.filter((edge) => !removedIdSet.has(edge.id)),
    [graphEdges, removedIdSet],
  );

  const simQuery = useQuery({
    queryKey: ['simulate', snapshot.id, removedKey],
    queryFn: () => api.simulate(snapshot.id, { removedEdgeIds: sortedRemovedIds }),
    enabled: simActive,
  });
  // TanStack Query v5 clears `data` when the key changes, so `simulation` matches the current removed edge IDs.
  const simulation = simActive ? simQuery.data : undefined;
  const simulationLoading = simActive && simQuery.isFetching;
  const simulationError = simActive && simQuery.isError ? errorMessage(simQuery.error) : null;
  const activeFindings = simulation ? simulation.simulatedFindings : analysis.findings;
  const introducedKeys = useMemo(
    () => new Set((simulation?.introducedFindings ?? []).map((finding) => finding.key)),
    [simulation],
  );
  const removedEdges = useMemo(
    () =>
      removedIds
        .map((id) => edgeById.get(id))
        .filter((edge): edge is GraphEdge => Boolean(edge)),
    [removedIds, edgeById],
  );

  /* ----------------------------- Selection -------------------------------- */

  const selectedFinding = useMemo<Finding | null>(() => {
    if (!findingParam) return null;
    return activeFindings.find((finding) => finding.key === findingParam || finding.id === findingParam) ?? null;
  }, [findingParam, activeFindings]);

  const selectedNode = useMemo<GraphNode | null>(() => {
    if (findingParam || !nodeParam) return null;
    return nodeById.get(nodeParam) ?? null;
  }, [findingParam, nodeParam, nodeById]);

  const selectedEdge = useMemo<GraphEdge | null>(() => {
    if (findingParam || nodeParam || !edgeParam) return null;
    const id = Number(edgeParam);
    if (!Number.isFinite(id)) return null;
    // Removed edges stay inspectable so the inline before/after delta remains visible.
    return edgeById.get(id) ?? null;
  }, [findingParam, nodeParam, edgeParam, edgeById]);

  const hasSelection = Boolean(selectedFinding || selectedNode || selectedEdge);
  const drawerOpen = hasSelection || drawerManualOpen;
  const selectedBlastEntry = selectedNode ? blastByNode.get(selectedNode.externalId) ?? null : null;
  const selectedBlastChange = selectedNode
    ? simulation?.blastRadiusChanges.find((change) => change.externalId === selectedNode.externalId) ?? null
    : null;

  // Any selection arriving through the URL opens the inspector tab.
  useEffect(() => {
    if (findingParam || nodeParam || edgeParam) {
      setDrawerTab('inspector');
      setDrawerManualOpen(true);
    }
  }, [findingParam, nodeParam, edgeParam]);

  // Discard stale selections that no longer exist, such as findings resolved by a what-if simulation.
  useEffect(() => {
    if (findingParam) {
      if (simActive && !simulation) return;
      const exists = activeFindings.some(
        (finding) => finding.key === findingParam || finding.id === findingParam,
      );
      if (!exists) updateParams({ finding: null });
    } else if (nodeParam) {
      if (!nodeById.has(nodeParam)) updateParams({ node: null });
    } else if (edgeParam) {
      const id = Number(edgeParam);
      const exists = Number.isFinite(id) && edgeById.has(id);
      if (!exists) updateParams({ edge: null });
    }
  }, [
    findingParam,
    nodeParam,
    edgeParam,
    simActive,
    simulation,
    activeFindings,
    nodeById,
    edgeById,
    updateParams,
  ]);

  const selectFinding = useCallback(
    (finding: Finding) => {
      updateParams({ finding: finding.key, node: null, edge: null });
      setDrawerTab('inspector');
      setDrawerManualOpen(true);
      setMobileFindingsOpen(false);
    },
    [updateParams],
  );

  const selectNode = useCallback(
    (externalId: string) => {
      updateParams({ node: externalId, finding: null, edge: null });
      setDrawerTab('inspector');
      setDrawerManualOpen(true);
    },
    [updateParams],
  );

  const selectEdge = useCallback(
    (edge: GraphEdge) => {
      updateParams({ edge: String(edge.id), finding: null, node: null });
      setDrawerTab('inspector');
      setDrawerManualOpen(true);
    },
    [updateParams],
  );

  const clearSelection = useCallback(() => {
    updateParams({ finding: null, node: null, edge: null });
    setDrawerManualOpen(false);
    setDrawerTab('inspector');
  }, [updateParams]);

  const backToFindings = useCallback(() => {
    updateParams({ finding: null, node: null, edge: null });
    setDrawerManualOpen(false);
    setDrawerTab('inspector');
  }, [updateParams]);

  const handlePaneClick = useCallback(() => {
    if (findingParam || nodeParam || edgeParam) {
      updateParams({ finding: null, node: null, edge: null });
    }
    setDrawerManualOpen(false);
    setDrawerTab('inspector');
  }, [findingParam, nodeParam, edgeParam, updateParams]);

  const openWhatIfDrawer = useCallback(() => {
    setDrawerManualOpen(true);
    setDrawerTab('whatif');
  }, []);

  /* ----------------------------- What-if actions -------------------------- */

  const removeEdge = useCallback(
    (edge: GraphEdge) => {
      setRemovedIds((current) => (current.includes(edge.id) ? current : [...current, edge.id]));
      // Keep the edge selected so the inspector can show the inline before/after delta.
      updateParams({ edge: String(edge.id), finding: null, node: null });
      setDrawerTab('inspector');
      setDrawerManualOpen(true);
    },
    [updateParams],
  );

  const restoreEdge = useCallback(
    (edgeId: number) => {
      setRemovedIds((current) => current.filter((id) => id !== edgeId));
    },
    [],
  );

  const resetSimulation = useCallback(() => {
    setRemovedIds([]);
  }, []);

  /* ----------------------------- Highlighting ----------------------------- */

  const findingGlowTone = useMemo<AccessEdgeGlow>(() => {
    if (!selectedFinding) return null;
    if (selectedFinding.severity === 'CRITICAL') return 'critical';
    if (selectedFinding.severity === 'HIGH') return 'high';
    return 'neutral';
  }, [selectedFinding]);

  const highlight = useMemo<HighlightInfo>(() => {
    if (selectedFinding) {
      const tripleKeys = new Set(
        selectedFinding.path.edges.map((edge) => edgeTripleKey(edge.source, edge.target, edge.edgeType)),
      );
      const edgeIds = new Set<number>();
      for (const edge of visibleEdges) {
        if (tripleKeys.has(edgeTripleKey(edge.source, edge.target, edge.edgeType))) edgeIds.add(edge.id);
      }
      const nodeIds = new Set(selectedFinding.path.nodes.map((node) => node.externalId));
      const severityMeta = SEVERITY_META[selectedFinding.severity];
      const typeMeta = FINDING_TYPE_META[selectedFinding.findingType];
      return {
        mode: 'finding',
        nodes: nodeIds,
        edges: edgeIds,
        color: severityMeta.color,
        selectedNodeId: null,
        chipTitle: `${typeMeta.label} · ${severityMeta.label}`,
        chipSub: selectedFinding.title,
      };
    }

    if (selectedNode) {
      const nodeId = selectedNode.externalId;
      const edgeIds = new Set<number>();
      const nodeIds = new Set<string>([nodeId]);
      for (const edge of visibleEdges) {
        if (edge.source === nodeId || edge.target === nodeId) {
          edgeIds.add(edge.id);
          nodeIds.add(edge.source);
          nodeIds.add(edge.target);
        }
      }
      return {
        mode: 'node',
        nodes: nodeIds,
        edges: edgeIds,
        color: ACTIVE_ACCENT,
        selectedNodeId: nodeId,
        chipTitle: `Focused node · ${selectedNode.label}`,
        chipSub: `${NODE_TYPE_META[selectedNode.nodeType].label} · ${pluralize(edgeIds.size, 'incident edge')}`,
      };
    }

    if (selectedEdge) {
      const source = nodeById.get(selectedEdge.source);
      const target = nodeById.get(selectedEdge.target);
      const stillVisible = visibleEdges.some((edge) => edge.id === selectedEdge.id);
      return {
        mode: 'edge',
        nodes: new Set([selectedEdge.source, selectedEdge.target]),
        edges: stillVisible ? new Set([selectedEdge.id]) : new Set<number>(),
        color: ACTIVE_ACCENT,
        selectedNodeId: null,
        chipTitle: `Focused edge · ${edgeTypeLabel(selectedEdge.edgeType)}`,
        chipSub: `${source?.label ?? selectedEdge.source} → ${target?.label ?? selectedEdge.target}`,
      };
    }

    return {
      mode: 'none',
      nodes: new Set<string>(),
      edges: new Set<number>(),
      color: ACTIVE_ACCENT,
      selectedNodeId: null,
      chipTitle: null,
      chipSub: null,
    };
  }, [selectedFinding, selectedNode, selectedEdge, visibleEdges, nodeById]);

  /* ----------------------------- React Flow model ------------------------- */

  const flowNodes = useMemo<AccessFlowNode[]>(() => {
    return graphNodes.map((node) => {
      const baseAccent = nodeAccent(node);
      let variant: AccessNodeVariant = 'default';
      let accent = baseAccent;
      if (highlight.mode !== 'none') {
        if (highlight.selectedNodeId === node.externalId) {
          variant = 'selected';
          accent = ACTIVE_ACCENT;
        } else if (highlight.nodes.has(node.externalId)) {
          variant = 'highlight';
          accent = highlight.mode === 'node' ? baseAccent : highlight.color;
        } else {
          variant = 'dimmed';
        }
      }
      const blast = blastByNode.get(node.externalId);
      return {
        id: node.externalId,
        type: 'access' as const,
        position: layout.positions[node.externalId] ?? { x: 0, y: 0 },
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        draggable: false,
        selectable: false,
        connectable: false,
        focusable: false,
        zIndex: variant === 'selected' ? 3 : variant === 'highlight' ? 2 : 0,
        data: {
          node,
          variant,
          accent,
          blastRadius: blast
            ? {
                reachableResources: blast.reachableResources,
                criticalResources: blast.criticalResources,
              }
            : null,
        },
      };
    });
    // layoutRevision forces a deterministic re-application of layout positions on Auto-Layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphNodes, layout, highlight, blastByNode, layoutRevision]);

  const flowEdges = useMemo<AccessFlowEdge[]>(() => {
    const pairCounts = new Map<string, number>();
    const pairSeen = new Map<string, number>();
    for (const edge of visibleEdges) {
      const pairKey = `${edge.source}\u0000${edge.target}`;
      pairCounts.set(pairKey, (pairCounts.get(pairKey) ?? 0) + 1);
    }
    return visibleEdges.map((edge) => {
      const pairKey = `${edge.source}\u0000${edge.target}`;
      const parallelIndex = pairSeen.get(pairKey) ?? 0;
      pairSeen.set(pairKey, parallelIndex + 1);
      const parallelCount = pairCounts.get(pairKey) ?? 1;
      const isHighlighted = highlight.edges.has(edge.id);
      const isDimmed = highlight.mode !== 'none' && !isHighlighted;
      const color = isHighlighted ? highlight.color : EDGE_NORMAL;
      const markerColor = isDimmed ? EDGE_DIMMED_MARKER : color;
      const glowTone: AccessEdgeGlow = isHighlighted
        ? highlight.mode === 'finding'
          ? findingGlowTone
          : 'neutral'
        : null;
      // Semantic columns determine which hidden handles an edge connects: forward edges enter
      // from the left, backward edges (such as policy → role) cross right-to-left, and edges
      // within one column bow out from the right side.
      const sourceColumn = layout.columns[edge.source];
      const targetColumn = layout.columns[edge.target];
      const sameColumn = sourceColumn !== undefined && sourceColumn === targetColumn;
      const backward =
        sourceColumn !== undefined && targetColumn !== undefined && targetColumn < sourceColumn;
      const route: AccessEdgeRoute = sameColumn ? 'same-column' : backward ? 'backward' : 'forward';
      return {
        id: `edge-${edge.id}`,
        source: edge.source,
        target: edge.target,
        sourceHandle: backward && !sameColumn ? 'out-left' : 'out-right',
        targetHandle: sameColumn || backward ? 'in-right' : 'in-left',
        type: 'access' as const,
        selectable: false,
        focusable: false,
        zIndex: isHighlighted ? 20 : isDimmed ? 1 : 5,
        className: cn(
          'access-edge',
          isDimmed && 'access-edge--dimmed',
          isHighlighted && 'access-edge--show-tag',
          showEdgeLabels && 'access-edge--show-tag',
        ),
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: markerColor },
        data: {
          edgeId: edge.id,
          edgeType: edge.edgeType,
          label: edge.edgeType,
          color,
          highlighted: isHighlighted,
          dimmed: isDimmed,
          glowTone,
          parallelIndex,
          parallelCount,
          route,
        },
      };
    });
  }, [visibleEdges, highlight, layout, showEdgeLabels, findingGlowTone]);

  /* -------------------------------- Fit view ------------------------------ */

  useEffect(() => {
    if (!nodesInitialized) return;
    const selectionKey = selectedFinding
      ? `finding:${selectedFinding.key}`
      : selectedNode
        ? `node:${selectedNode.externalId}`
        : selectedEdge
          ? `edge:${selectedEdge.id}`
          : 'all';
    const fitKey = `${snapshot.id}|${selectionKey}|${drawerOpen ? 'drawer' : 'canvas'}`;
    if (lastFitKeyRef.current === fitKey) return;
    lastFitKeyRef.current = fitKey;

    if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
    fitTimerRef.current = window.setTimeout(() => {
      fitTimerRef.current = null;
      if (selectedFinding) {
        const ids = selectedFinding.path.nodes
          .map((node) => node.externalId)
          .filter((id) => nodeById.has(id));
        if (ids.length > 0) {
          void fitView({
            nodes: ids.map((id) => ({ id })),
            padding: 0.14,
            duration: 400,
            maxZoom: 0.95,
            minZoom: 0.3,
          });
        } else {
          void fitView({ padding: 0.1, duration: 300, maxZoom: 1.15 });
        }
      } else if (selectedNode) {
        void fitView({
          nodes: [{ id: selectedNode.externalId }],
          padding: 0.45,
          duration: 400,
          maxZoom: 1.2,
        });
      } else if (selectedEdge) {
        void fitView({
          nodes: [{ id: selectedEdge.source }, { id: selectedEdge.target }],
          padding: 0.4,
          duration: 400,
          maxZoom: 1.05,
        });
      } else {
        void fitView({ padding: 0.1, duration: 300, maxZoom: 1.15 });
      }
    }, 70);
  }, [
    nodesInitialized,
    snapshot.id,
    selectedFinding,
    selectedNode,
    selectedEdge,
    nodeById,
    fitView,
    drawerOpen,
  ]);

  // Cancel any pending fit when the explorer unmounts.
  useEffect(
    () => () => {
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    },
    [],
  );

  const fitCurrent = useCallback(() => {
    if (highlight.mode !== 'none' && highlight.nodes.size > 0) {
      const ids = [...highlight.nodes].filter((id) => nodeById.has(id));
      if (ids.length > 0) {
        void fitView({
          nodes: ids.map((id) => ({ id })),
          padding: highlight.mode === 'finding' ? 0.14 : 0.3,
          duration: 320,
          maxZoom: highlight.mode === 'node' ? 1.2 : 1.05,
        });
        return;
      }
    }
    void fitView({ padding: 0.1, duration: 320, maxZoom: 1.15 });
  }, [fitView, highlight, nodeById]);

  const applyAutoLayout = useCallback(() => {
    setLayoutRevision((value) => value + 1);
    window.setTimeout(() => {
      void fitView({ padding: 0.1, duration: 320, maxZoom: 1.15 });
    }, 0);
  }, [fitView]);

  /* ------------------------------ RF handlers ----------------------------- */

  const handleNodeClick: NodeMouseHandler<AccessFlowNode> = useCallback(
    (_event, node) => {
      selectNode(node.id);
    },
    [selectNode],
  );

  const handleEdgeClick: EdgeMouseHandler<AccessFlowEdge> = useCallback(
    (_event, edge) => {
      const edgeId = edge.data?.edgeId;
      if (edgeId === undefined) return;
      const graphEdge = edgeById.get(edgeId);
      if (graphEdge) selectEdge(graphEdge);
    },
    [edgeById, selectEdge],
  );

  /* --------------------------------- Render ------------------------------- */

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-canvas text-ink-800">
      {/* Mobile findings backdrop */}
      {mobileFindingsOpen ? (
        <div
          className="fixed inset-0 top-11 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileFindingsOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Left dock: findings & filters */}
      <aside
        className={cn(
          'fixed bottom-0 left-0 top-11 z-40 flex w-[300px] max-w-[88vw] flex-col border-r border-line bg-paper transition-transform duration-150 ease-out lg:static lg:inset-auto lg:z-auto lg:h-full lg:w-[288px] lg:max-w-none lg:shrink-0 lg:translate-x-0 xl:w-[304px]',
          mobileFindingsOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Findings"
      >
        <GraphFindingsPanel
          snapshotId={snapshot.id}
          findings={activeFindings}
          simulated={simActive}
          loadingSimulation={simulationLoading}
          selectedKey={selectedFinding?.key ?? null}
          onSelect={selectFinding}
          onResetSimulation={resetSimulation}
        />
      </aside>

      {/* Center canvas */}
      <section
        className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas"
        aria-label="Access graph"
      >
        <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line bg-paper px-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFindingsOpen(true)}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-raised px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-600 transition-colors hover:border-line-strong hover:text-ink-950 lg:hidden"
              aria-label="Open findings panel"
            >
              <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
              Findings
            </button>
            <span className="hidden shrink-0 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.1em] text-ink-500 sm:inline">
              Graph
            </span>
            <span
              className="max-w-[120px] truncate font-mono text-[11px] font-medium text-ink-900 sm:max-w-[240px]"
              title={snapshot.label}
            >
              {snapshot.label}
            </span>
            <span className="hidden shrink-0 font-mono text-[10px] text-ink-500 md:inline">
              {graphNodes.length} nodes · {pluralize(visibleEdges.length, 'edge')}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLegendOpen((open) => !open)}
              aria-expanded={legendOpen}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors',
                legendOpen
                  ? 'border-line-strong bg-mist text-ink-950'
                  : 'border-line bg-raised text-ink-600 hover:border-line-strong hover:text-ink-950',
              )}
            >
              <Info className="h-3 w-3" aria-hidden="true" />
              Legend
            </button>
            <button
              type="button"
              onClick={openWhatIfDrawer}
              aria-label="Open what-if simulation panel"
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors',
                simActive
                  ? 'border-high/40 bg-high/10 text-high hover:border-high/60'
                  : drawerOpen && drawerTab === 'whatif'
                    ? 'border-line-strong bg-mist text-ink-950'
                    : 'border-line bg-raised text-ink-600 hover:border-line-strong hover:text-ink-950',
              )}
            >
              What-if
              {removedIds.length > 0 ? (
                <span className="rounded border border-high/40 bg-high/15 px-1 py-0.5 font-mono text-[8.5px] leading-none text-high">
                  {removedIds.length}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {simActive ? (
          <div
            className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-high/25 bg-high/10 px-3 py-1.5 text-[11px] text-ink-700"
            data-testid="simulation-banner"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-high">
              {simulationLoading ? (
                <Spinner className="h-3 w-3 text-high" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-high" aria-hidden="true" />
              )}
              What-if active
            </span>
            <span className="text-ink-500">{pluralize(removedIds.length, 'edge')} removed</span>
            {simulationError ? (
              <>
                <span className="text-critical">{simulationError}</span>
                <button
                  type="button"
                  onClick={() => void simQuery.refetch()}
                  className="rounded border border-line-strong bg-raised px-2 py-0.5 text-[10px] font-medium text-ink-900 transition-colors hover:bg-mist"
                >
                  Retry
                </button>
              </>
            ) : simulation ? (
              <>
                <span className="font-mono text-[10.5px] text-ink-600">
                  findings {simulation.baseline.totalFindings} →{' '}
                  <span className="font-semibold text-ink-950">{simulation.simulated.totalFindings}</span>
                </span>
                <span className="font-mono text-[10px] text-safe">
                  −{simulation.resolvedFindings.length} resolved
                </span>
                <span
                  className={cn(
                    'font-mono text-[10px]',
                    simulation.introducedFindings.length > 0
                      ? 'font-semibold text-critical'
                      : 'text-ink-500',
                  )}
                >
                  +{simulation.introducedFindings.length} introduced
                </span>
              </>
            ) : simulationLoading ? (
              <span className="text-ink-500">Re-running analyzer…</span>
            ) : null}
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={openWhatIfDrawer}
                className="rounded border border-line-strong bg-raised px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-[0.06em] text-ink-700 transition-colors hover:bg-mist hover:text-ink-950"
              >
                View impact
              </button>
              <button
                type="button"
                onClick={resetSimulation}
                className="inline-flex items-center gap-1 rounded border border-line-strong bg-raised px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-[0.06em] text-ink-900 transition-colors hover:bg-mist"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>
        ) : null}

        <div className="relative min-h-0 flex-1 overflow-hidden bg-canvas">
          <ReactFlow<AccessFlowNode, AccessFlowEdge>
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={handlePaneClick}
            elementsSelectable={false}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            deleteKeyCode={null}
            minZoom={0.2}
            maxZoom={1.8}
            fitView={false}
            proOptions={PRO_OPTIONS}
          >
            <Background
              id="access-dots"
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.1}
              color="#1A202C"
            />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              className={drawerOpen ? '!hidden' : '!hidden xl:!block'}
              nodeColor={(node) => (node.data as { accent?: string }).accent ?? '#7A899F'}
              nodeStrokeColor="#0F131A"
              nodeStrokeWidth={2}
              nodeBorderRadius={2}
              maskColor="rgba(9,11,15,0.72)"
              bgColor="#0F131A"
            />
          </ReactFlow>

          {/* Highlight / hint chip */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] items-start gap-2">
            {highlight.mode !== 'none' && highlight.chipTitle ? (
              <div
                className="pointer-events-auto flex min-w-0 items-center gap-2.5 rounded-md border border-line-strong bg-paper/95 py-1.5 pl-2.5 pr-1.5 shadow-lg shadow-black/30 backdrop-blur"
                style={{ borderLeftWidth: 2, borderLeftColor: highlight.color }}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: highlight.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="truncate text-[11.5px] font-medium leading-tight text-ink-950">
                    {highlight.chipTitle}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[9.5px] leading-tight text-ink-500">
                    {highlight.chipSub}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="ml-1 shrink-0 rounded p-1 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950"
                  aria-label="Clear highlight"
                  title="Clear highlight"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 rounded-md border border-line bg-paper/90 px-2.5 py-1.5 text-[11px] text-ink-500 backdrop-blur md:flex">
                Click a finding, node or edge to trace permissions.
              </div>
            )}
          </div>

          {/* Legend */}
          {legendOpen ? (
            <div className="absolute right-3 top-3 z-20 w-[260px] rounded-lg border border-line-strong bg-paper p-3.5 shadow-xl shadow-black/40 animate-fade-in">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-500">
                  Node types
                </span>
                <button
                  type="button"
                  onClick={() => setLegendOpen(false)}
                  className="rounded p-1 text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Close legend"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2">
                {NODE_TYPE_ORDER.map((type) => {
                  const meta = NODE_TYPE_META[type];
                  const Icon = NODE_TYPE_ICON[type];
                  return (
                    <span key={type} className="flex items-center gap-1.5 text-[11px] text-ink-700">
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-line bg-raised"
                        style={{ color: meta.color }}
                        aria-hidden="true"
                      >
                        <Icon className="h-3 w-3" strokeWidth={1.8} />
                      </span>
                      {meta.label}
                    </span>
                  );
                })}
              </div>
              <div className="my-3 h-px bg-line" />
              <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-500">
                Sensitivity
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-ink-700">
                {(['CRITICAL', 'HIGH', 'MEDIUM'] as const).map((sensitivity) => (
                  <span key={sensitivity} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: SENSITIVITY_META[sensitivity].color }}
                      aria-hidden="true"
                    />
                    {SENSITIVITY_META[sensitivity].label}
                  </span>
                ))}
              </div>
              <p className="mt-2.5 text-[10.5px] leading-relaxed text-ink-500">
                Critical resources carry a crimson outline. Hover any edge to read its type; toggle Edge
                Labels in the toolbar to keep all edge tags visible.
              </p>
              <div className="my-3 h-px bg-line" />
              <div className="space-y-1.5 text-[10.5px] text-ink-500">
                <div className="flex items-center justify-between gap-2">
                  <span>Pick a finding</span>
                  <span className="font-mono text-ink-600">highlights proof</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Click node / edge</span>
                  <span className="font-mono text-ink-600">inspect details</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Click empty canvas</span>
                  <span className="font-mono text-ink-600">clear focus</span>
                </div>
              </div>
            </div>
          ) : null}

          {/* Floating bottom-center toolbar */}
          <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line-strong bg-paper/95 p-1 shadow-xl shadow-black/40 backdrop-blur">
            <ToolbarButton
              icon={Maximize2}
              label="Zoom to Fit"
              title="Zoom to fit highlighted nodes or the full graph"
              onClick={fitCurrent}
            />
            <ToolbarButton
              icon={LayoutGrid}
              label="Auto-Layout"
              title="Re-apply the layered left-to-right layout"
              onClick={applyAutoLayout}
            />
            <ToolbarButton
              icon={Tags}
              label="Toggle Edge Labels"
              pressed={showEdgeLabels}
              onClick={() => setShowEdgeLabels((value) => !value)}
            />
            <span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
            <ToolbarButton
              icon={RotateCcw}
              label="Reset Highlight"
              disabled={highlight.mode === 'none'}
              onClick={clearSelection}
            />
          </div>

          {graphNodes.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
              <div className="rounded-lg border border-line bg-paper px-5 py-4 text-center shadow-xl shadow-black/30">
                <div className="text-sm font-medium text-ink-900">This snapshot has no nodes</div>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-500">
                  Upload a JSON or CSV policy export with at least one node to explore it here.
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Right inspector / what-if drawer */}
      {drawerOpen ? (
        <aside
          className="fixed bottom-0 right-0 top-11 z-40 flex w-[320px] max-w-[92vw] flex-col overflow-hidden border-l border-line bg-paper shadow-2xl shadow-black/50 animate-slide-in-right xl:static xl:inset-auto xl:z-auto xl:h-full xl:max-w-none xl:shrink-0 xl:shadow-none"
          aria-label="Inspector drawer"
        >
          <div className="flex h-10 shrink-0 items-center justify-between gap-1 border-b border-line px-1.5">
            <div
              className="flex h-full items-center gap-0.5"
              role="tablist"
              aria-label="Inspector panel"
            >
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'inspector'}
                onClick={() => setDrawerTab('inspector')}
                className={cn(
                  'relative inline-flex h-full items-center gap-1.5 px-2.5 text-[11.5px] font-medium transition-colors',
                  drawerTab === 'inspector'
                    ? 'text-ink-950'
                    : 'text-ink-500 hover:text-ink-800',
                )}
              >
                Inspector
                {hasSelection ? (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: selectedFinding
                        ? SEVERITY_META[selectedFinding.severity].color
                        : ACTIVE_ACCENT,
                    }}
                    aria-hidden="true"
                  />
                ) : null}
                {drawerTab === 'inspector' ? (
                  <span className="absolute inset-x-2 bottom-0 h-[2px] bg-accent-500" aria-hidden="true" />
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'whatif'}
                onClick={() => setDrawerTab('whatif')}
                className={cn(
                  'relative inline-flex h-full items-center gap-1.5 px-2.5 text-[11.5px] font-medium transition-colors',
                  drawerTab === 'whatif' ? 'text-ink-950' : 'text-ink-500 hover:text-ink-800',
                )}
              >
                What-if
                {removedIds.length > 0 ? (
                  <span className="rounded border border-critical/40 bg-critical/10 px-1 py-0.5 font-mono text-[8.5px] leading-none text-critical">
                    {removedIds.length}
                  </span>
                ) : null}
                {drawerTab === 'whatif' ? (
                  <span className="absolute inset-x-2 bottom-0 h-[2px] bg-accent-500" aria-hidden="true" />
                ) : null}
              </button>
            </div>
            <button
              type="button"
              onClick={clearSelection}
              className="rounded p-1.5 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950"
              aria-label="Close inspector"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {drawerTab === 'inspector' ? (
              <GraphInspector
                finding={selectedFinding}
                node={selectedNode}
                edge={selectedEdge}
                findings={activeFindings}
                visibleEdges={visibleEdges}
                nodeById={nodeById}
                simulated={Boolean(simulation)}
                introducedKeys={introducedKeys}
                onBackToFindings={backToFindings}
                onClearSelection={clearSelection}
                onSelectFinding={selectFinding}
                onSelectNode={selectNode}
                onSelectEdge={selectEdge}
                onRemoveEdge={removeEdge}
                blastEntry={selectedBlastEntry}
                blastScoreMax={blastScoreMax}
                blastChange={selectedBlastChange}
                simulation={simulation}
                simulationLoading={simulationLoading}
                simulationError={simulationError}
                isEdgeRemoved={selectedEdge ? removedIdSet.has(selectedEdge.id) : false}
                onRestoreEdge={restoreEdge}
                onRetrySimulation={() => void simQuery.refetch()}
              />
            ) : (
              <WhatIfPanel
                active={simActive}
                removedEdges={removedEdges}
                nodeById={nodeById}
                simulation={simulation}
                loading={simulationLoading}
                error={simulationError}
                selectedKey={selectedFinding?.key ?? null}
                onRetry={() => void simQuery.refetch()}
                onRestoreEdge={restoreEdge}
                onSelectFinding={selectFinding}
                onSelectNode={selectNode}
              />
            )}
          </div>
        </aside>
      ) : null}
    </div>
  );
}
