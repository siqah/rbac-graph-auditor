import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type EdgeMouseHandler,
  type NodeMouseHandler,
} from '@xyflow/react';
import {
  AccessEdge,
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
import { NoSnapshots } from '../components/NoSnapshots';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  Spinner,
} from '../components/ui';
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

type PanelTab = 'findings' | 'details' | 'whatif';

type HighlightMode = 'none' | 'finding' | 'node' | 'edge';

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

// The single semantic accent is reserved for active selections; severity and proof paths stay in ink.
const ACTIVE_ACCENT = '#B23A14';
const EDGE_NORMAL = '#9A9486';
const EDGE_DIMMED = '#CFCABE';

/* -------------------------------------------------------------------------- */
/* Page entry: snapshot guards + React Flow provider                          */
/* -------------------------------------------------------------------------- */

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
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Graph explorer" title="Graph explorer" description="Loading your workspace…" />
        <LoadingBlock label="Loading snapshots…" />
      </div>
    );
  }

  if (snapshotsError && !selectedSnapshot) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Graph explorer" title="Graph explorer" />
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  if (!selectedSnapshot) {
    return <NoSnapshots />;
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
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Graph explorer"
          title="Graph explorer"
          description={`Loading ${snapshot.label}…`}
        />
        <LoadingBlock label="Laying out the access graph…" />
      </div>
    );
  }

  if (graphQuery.isError || analysisQuery.isError || !graphQuery.data || !analysisQuery.data) {
    const message = graphQuery.isError
      ? errorMessage(graphQuery.error)
      : analysisQuery.isError
        ? errorMessage(analysisQuery.error)
        : 'The snapshot data is unavailable right now.';
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Graph explorer" title="Graph explorer" description={snapshot.label} />
        <ErrorBlock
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

  const [panelTab, setPanelTab] = useState<PanelTab>(() =>
    findingParam || nodeParam || edgeParam ? 'details' : 'findings',
  );
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [legendOpen, setLegendOpen] = useState(false);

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
  const simulationError =
    simActive && simQuery.isError ? errorMessage(simQuery.error) : null;
  const activeFindings = simulation ? simulation.simulatedFindings : analysis.findings;
  const activeSummary = simulation ? simulation.simulated : analysis.summary;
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
    return visibleEdges.find((edge) => edge.id === id) ?? null;
  }, [findingParam, nodeParam, edgeParam, visibleEdges]);

  // Any selection arriving through the URL opens the Details tab.
  useEffect(() => {
    if (findingParam || nodeParam || edgeParam) setPanelTab('details');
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
      const exists = Number.isFinite(id) && visibleEdges.some((edge) => edge.id === id);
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
    visibleEdges,
    updateParams,
  ]);

  const selectFinding = useCallback(
    (finding: Finding) => {
      updateParams({ finding: finding.key, node: null, edge: null });
      setPanelTab('details');
    },
    [updateParams],
  );

  const selectNode = useCallback(
    (externalId: string) => {
      updateParams({ node: externalId, finding: null, edge: null });
      setPanelTab('details');
    },
    [updateParams],
  );

  const selectEdge = useCallback(
    (edge: GraphEdge) => {
      updateParams({ edge: String(edge.id), finding: null, node: null });
      setPanelTab('details');
    },
    [updateParams],
  );

  const clearSelection = useCallback(() => {
    updateParams({ finding: null, node: null, edge: null });
    setPanelTab((tab) => (tab === 'details' ? 'findings' : tab));
  }, [updateParams]);

  const backToFindings = useCallback(() => {
    updateParams({ finding: null, node: null, edge: null });
    setPanelTab('findings');
  }, [updateParams]);

  const handlePaneClick = useCallback(() => {
    if (findingParam || nodeParam || edgeParam) {
      updateParams({ finding: null, node: null, edge: null });
    }
    if (panelTab === 'details') setPanelTab('findings');
  }, [findingParam, nodeParam, edgeParam, panelTab, updateParams]);

  /* ----------------------------- What-if actions -------------------------- */

  const removeEdge = useCallback(
    (edge: GraphEdge) => {
      setRemovedIds((current) => (current.includes(edge.id) ? current : [...current, edge.id]));
      updateParams({ finding: null, node: null, edge: null });
      setPanelTab('whatif');
    },
    [updateParams],
  );

  const restoreEdge = useCallback(
    (edgeId: number) => {
      const next = removedIds.filter((id) => id !== edgeId);
      setRemovedIds(next);
      if (next.length === 0) setPanelTab('findings');
    },
    [removedIds],
  );

  const resetSimulation = useCallback(() => {
    setRemovedIds([]);
    setPanelTab('findings');
  }, []);

  /* ----------------------------- Highlighting ----------------------------- */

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
      return {
        mode: 'edge',
        nodes: new Set([selectedEdge.source, selectedEdge.target]),
        edges: new Set([selectedEdge.id]),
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
        data: { node, variant, accent },
      };
    });
  }, [graphNodes, layout, highlight]);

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
      const markerColor = isDimmed ? EDGE_DIMMED : color;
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
        ),
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: markerColor },
        data: {
          edgeId: edge.id,
          edgeType: edge.edgeType,
          label: edge.edgeType,
          color,
          highlighted: isHighlighted,
          dimmed: isDimmed,
          parallelIndex,
          parallelCount,
          route,
        },
      };
    });
  }, [visibleEdges, highlight, layout]);

  /* -------------------------------- Fit view ------------------------------ */

  // The pending fit timer is stored in a ref and replaced only when a new fit target is scheduled.
  // Clearing it during effect cleanup would allow unrelated re-renders (tab switches, URL updates,
  // or StrictMode double-invocation) to cancel a fit that is about to run, while the key guard
  // prevents rescheduling.
  useEffect(() => {
    if (!nodesInitialized) return;
    const selectionKey = selectedFinding
      ? `finding:${selectedFinding.key}`
      : selectedNode
        ? `node:${selectedNode.externalId}`
        : selectedEdge
          ? `edge:${selectedEdge.id}`
          : 'all';
    const fitKey = `${snapshot.id}|${selectionKey}`;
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
            padding: 0.1,
            duration: 450,
            maxZoom: 0.95,
            minZoom: 0.3,
          });
        } else {
          void fitView({ padding: 0.07, duration: 350, maxZoom: 1.2 });
        }
      } else if (selectedNode) {
        void fitView({
          nodes: [{ id: selectedNode.externalId }],
          padding: 0.45,
          duration: 450,
          maxZoom: 1.25,
        });
      } else if (selectedEdge) {
        void fitView({
          nodes: [{ id: selectedEdge.source }, { id: selectedEdge.target }],
          padding: 0.4,
          duration: 450,
          maxZoom: 1.05,
        });
      } else {
        void fitView({ padding: 0.07, duration: 350, maxZoom: 1.2 });
      }
    }, 60);
  }, [nodesInitialized, snapshot.id, selectedFinding, selectedNode, selectedEdge, nodeById, fitView]);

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
          padding: highlight.mode === 'finding' ? 0.1 : 0.3,
          duration: 350,
          maxZoom: highlight.mode === 'node' ? 1.25 : 1.05,
        });
        return;
      }
    }
    void fitView({ padding: 0.07, duration: 350, maxZoom: 1.2 });
  }, [fitView, highlight, nodeById]);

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

  const detailDot = selectedFinding
    ? SEVERITY_META[selectedFinding.severity].color
    : selectedNode || selectedEdge
      ? ACTIVE_ACCENT
      : null;

  const tabs: Array<{
    id: PanelTab;
    label: string;
    badge?: ReactNode;
    dot?: string | null;
  }> = [
    {
      id: 'findings',
      label: 'Findings',
      badge: (
        <span className="font-mono text-[10px] leading-none text-ink-400">
          {activeSummary.totalFindings}
        </span>
      ),
    },
    { id: 'details', label: 'Details', dot: detailDot },
    {
      id: 'whatif',
      label: 'What-if',
      badge:
        removedIds.length > 0 ? (
          <span className="rounded-sm border border-accent-600 bg-accent-50 px-1 py-0.5 font-mono text-[9.5px] leading-none text-accent-800">
            {removedIds.length}
          </span>
        ) : undefined,
    },
  ];

  return (
    <div className="flex flex-col gap-3 lg:h-[calc(100vh-7rem)] lg:min-h-[560px] lg:flex-row lg:gap-4">
      {/* ------------------------------ Graph canvas ------------------------- */}
      <section
        className="panel relative flex h-[58vh] min-h-[380px] max-h-[640px] min-w-0 shrink-0 flex-col overflow-hidden lg:h-auto lg:max-h-none lg:min-h-0 lg:flex-1"
        aria-label="Access graph"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden shrink-0 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500 sm:inline">
              Graph
            </span>
            <span
              className="max-w-[150px] truncate font-mono text-[11.5px] font-medium text-ink-950 sm:max-w-[260px]"
              title={snapshot.label}
            >
              {snapshot.label}
            </span>
            <span className="hidden shrink-0 font-mono text-[10px] text-ink-400 md:inline">
              {graphNodes.length} nodes · {pluralize(visibleEdges.length, 'edge')}
            </span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLegendOpen((open) => !open)}
              aria-expanded={legendOpen}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-colors',
                legendOpen
                  ? 'border-ink-950 bg-ink-950 text-paper'
                  : 'border-line bg-paper text-ink-700 hover:border-line-strong hover:bg-mist hover:text-ink-950',
              )}
            >
              Legend
            </button>
            <button
              type="button"
              onClick={fitCurrent}
              title={highlight.mode !== 'none' ? 'Fit highlighted nodes' : 'Fit graph to view'}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-line bg-paper px-2.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-700 transition-colors hover:border-line-strong hover:bg-mist hover:text-ink-950"
            >
              Fit
            </button>
          </div>
        </div>

        {simActive ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line border-l-2 border-l-accent-600 bg-accent-50/60 px-3 py-2 text-[11.5px] text-ink-700">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-950">
              {simulationLoading ? <Spinner className="h-3 w-3 text-ink-700" /> : null}
              What-if active
            </span>
            <span className="text-ink-600">{pluralize(removedIds.length, 'edge')} removed</span>
            {simulationError ? (
              <>
                <span className="text-accent-800">{simulationError}</span>
                <button
                  type="button"
                  onClick={() => void simQuery.refetch()}
                  className="rounded-sm border border-line-strong bg-paper px-2 py-0.5 text-[10.5px] font-medium text-ink-900 transition-colors hover:bg-mist"
                >
                  Retry
                </button>
              </>
            ) : simulation ? (
              <>
                <span className="font-mono text-[11px]">
                  findings {simulation.baseline.totalFindings} →{' '}
                  <span className="font-semibold text-ink-950">{simulation.simulated.totalFindings}</span>
                </span>
                <span className="font-mono text-[10.5px] text-ink-700">
                  −{simulation.resolvedFindings.length} resolved
                </span>
                <span
                  className={cn(
                    'font-mono text-[10.5px]',
                    simulation.introducedFindings.length > 0
                      ? 'font-medium text-accent-800'
                      : 'text-ink-500',
                  )}
                >
                  +{simulation.introducedFindings.length} introduced
                </span>
              </>
            ) : simulationLoading ? (
              <span className="text-ink-500">Re-running analyzer…</span>
            ) : null}
            <button
              type="button"
              onClick={resetSimulation}
              className="ml-auto inline-flex items-center gap-1 rounded-sm border border-line-strong bg-paper px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.08em] font-medium text-ink-900 transition-colors hover:bg-mist"
            >
              Reset
            </button>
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
            minZoom={0.25}
            maxZoom={1.8}
            fitView={false}
            proOptions={PRO_OPTIONS}
          >
            <Background
              id="access-dots"
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1.1}
              color="rgba(23,21,15,0.14)"
            />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              className="!hidden sm:!block"
              nodeColor={(node) => (node.data as { accent?: string }).accent ?? '#777164'}
              nodeStrokeColor="#FAF9F6"
              nodeStrokeWidth={3}
              nodeBorderRadius={2}
              maskColor="rgba(242,240,234,0.72)"
              bgColor="#FAF9F6"
            />
          </ReactFlow>

          {/* Highlight / hint chip */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] items-start gap-2">
            {highlight.mode !== 'none' && highlight.chipTitle ? (
              <div
                className="pointer-events-auto flex min-w-0 items-center gap-2.5 rounded border border-line bg-raised py-1.5 pl-2.5 pr-1.5"
                style={{ borderLeftWidth: 2, borderLeftColor: highlight.color }}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-[1px]"
                  style={{ backgroundColor: highlight.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="truncate text-[11.5px] font-medium leading-tight text-ink-950">
                    {highlight.chipTitle}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] leading-tight text-ink-400">
                    {highlight.chipSub}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="ml-1 shrink-0 rounded-sm px-1.5 py-1 font-mono text-[11px] leading-none text-ink-400 transition-colors hover:bg-mist hover:text-ink-950"
                  aria-label="Clear highlight"
                  title="Clear highlight"
                >
                  ×
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 rounded border border-line bg-paper/95 px-2.5 py-1.5 text-[11px] text-ink-500 md:flex">
                Click a finding, node or edge to trace permissions.
              </div>
            )}
          </div>

          {/* Legend */}
          {legendOpen ? (
            <div className="absolute left-3 top-14 z-20 w-[250px] rounded border border-line bg-raised p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-500">
                  Node types
                </span>
                <button
                  type="button"
                  onClick={() => setLegendOpen(false)}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] leading-none text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Close legend"
                >
                  ×
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                {NODE_TYPE_ORDER.map((type) => {
                  const meta = NODE_TYPE_META[type];
                  return (
                    <span
                      key={type}
                      className="flex items-center gap-1.5 text-[11px] text-ink-700"
                    >
                      <span
                        className="inline-flex h-4 w-6 shrink-0 items-center justify-center rounded-[2px] border border-line bg-canvas font-mono text-[7.5px] font-semibold tracking-[0.04em]"
                        style={{ color: meta.color }}
                        aria-hidden="true"
                      >
                        {meta.code}
                      </span>
                      {meta.label}
                    </span>
                  );
                })}
              </div>
              <div className="my-2.5 h-px bg-line" />
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-500">
                Sensitivity
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-ink-700">
                {(['CRITICAL', 'HIGH', 'MEDIUM'] as const).map((sensitivity) => (
                  <span key={sensitivity} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-[1px]"
                      style={{ backgroundColor: SENSITIVITY_META[sensitivity].color }}
                      aria-hidden="true"
                    />
                    {SENSITIVITY_META[sensitivity].label}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
                Sensitive roles and resources carry a marker. Hover any edge to read its type; highlighted
                edges keep their label visible.
              </p>
              <div className="my-2.5 h-px bg-line" />
              <div className="space-y-1 text-[10.5px] text-ink-400">
                <div className="flex items-center justify-between gap-2">
                  <span>Pick a finding</span>
                  <span className="font-mono text-ink-500">highlights proof</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Click node / edge</span>
                  <span className="font-mono text-ink-500">inspect details</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Click empty canvas</span>
                  <span className="font-mono text-ink-500">clear focus</span>
                </div>
              </div>
            </div>
          ) : null}

          {graphNodes.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
              <div className="rounded border border-line bg-raised px-5 py-4 text-center">
                <div className="text-sm font-medium text-ink-900">This snapshot has no nodes</div>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-500">
                  Upload a JSON or CSV policy export with at least one node to explore it here.
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* ------------------------------ Side panel --------------------------- */}
      <aside
        className="panel flex h-[560px] min-w-0 shrink-0 flex-col overflow-hidden sm:h-[600px] lg:h-auto lg:w-[400px] xl:w-[440px]"
        aria-label="Explorer details"
      >
        <div
          className="flex items-center gap-0 border-b border-line px-2 pt-1"
          role="tablist"
          aria-label="Explorer panel"
        >
          {tabs.map((tab) => {
            const active = panelTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPanelTab(tab.id)}
                className={cn(
                  'relative inline-flex items-center gap-1.5 px-2.5 py-2.5 text-[12.5px] font-medium transition-colors sm:px-3',
                  active ? 'text-ink-950' : 'text-ink-400 hover:text-ink-800',
                )}
              >
                {tab.label}
                {tab.badge}
                {tab.dot ? (
                  <span
                    className="h-1.5 w-1.5 rounded-[1px]"
                    style={{ backgroundColor: tab.dot }}
                    aria-hidden="true"
                  />
                ) : null}
                {active ? (
                  <span
                    className="absolute inset-x-2 bottom-0 h-[2px] bg-accent-600"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className={cn('flex min-h-0 flex-1 flex-col', panelTab === 'findings' ? 'flex' : 'hidden')}>
            <GraphFindingsPanel
              snapshotId={snapshot.id}
              findings={activeFindings}
              simulated={simActive}
              loadingSimulation={simulationLoading}
              selectedKey={selectedFinding?.key ?? null}
              onSelect={selectFinding}
              onResetSimulation={resetSimulation}
            />
          </div>
          <div className={cn('min-h-0 flex-1 overflow-y-auto', panelTab === 'details' ? 'block' : 'hidden')}>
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
            />
          </div>
          <div className={cn('min-h-0 flex-1 overflow-y-auto', panelTab === 'whatif' ? 'block' : 'hidden')}>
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
          </div>
        </div>
      </aside>
    </div>
  );
}
