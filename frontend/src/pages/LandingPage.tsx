import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo, LogoMark } from '../components/Logo';
import { Button, Notice, buttonClass } from '../components/ui';
import { useAuth } from '../lib/auth';
import {
  NODE_TYPE_META,
  NODE_TYPE_ORDER,
  SEMANTIC_COLORS,
  edgeTypeLabel,
} from '../lib/presentation';
import type { EdgeType, NodeType } from '../lib/types';
import { cn } from '../lib/utils';

/* -------------------------------------------------------------------------- */
/* Static content                                                             */
/* -------------------------------------------------------------------------- */

const HERO_CHAIN: Array<{
  label: string;
  id: string;
  type: NodeType;
  badge?: string;
}> = [
  { label: 'Tom Becker', id: 'user:qa_tom', type: 'USER', badge: 'start' },
  { label: 'Quality Assurance', id: 'group:qa', type: 'GROUP' },
  { label: 'Staging Operations', id: 'role:staging_ops', type: 'ROLE' },
  { label: 'Assume Prod DB Admin', id: 'policy:AssumeRole', type: 'POLICY' },
  { label: 'Production DB Admin', id: 'role:prod_db_admin', type: 'ROLE', badge: 'target' },
];
const HERO_EDGES: EdgeType[] = ['MEMBER_OF', 'MEMBER_OF', 'GRANTS', 'ASSUMES'];

const PILLARS: Array<{
  index: string;
  title: string;
  copy: string;
  complexity: string;
  algorithm: string;
}> = [
  {
    index: '01',
    title: 'Privilege escalation paths',
    copy: 'A breadth-first search from every identity proves the shortest chain to each privileged role and sensitive resource — an ordered list of edges you can hand to an auditor, not a vague risk score.',
    complexity: 'O(U · (V + E))',
    algorithm: 'BFS per identity',
  },
  {
    index: '02',
    title: 'Circular inheritance',
    copy: 'Tarjan’s strongly connected components find roles that assume each other, including self-loops. Naive policy evaluators can loop forever while permissions silently compound around the cycle.',
    complexity: 'O(V + E)',
    algorithm: 'Tarjan SCC',
  },
  {
    index: '03',
    title: 'Shadow admins & blast radius',
    copy: 'Depth-first reachability ranks every identity by the resources it can touch, breaks exposure down by sensitivity, and flags shadow admins who reach at least 60% of all critical resources.',
    complexity: 'O(U · (V + E))',
    algorithm: 'DFS reachability',
  },
];

const STEPS: Array<{
  number: string;
  title: string;
  copy: string;
  tags: string[];
}> = [
  {
    number: '01',
    title: 'Ingest the raw export',
    copy: 'Drop in JSON or CSV up to 5 MB. Typed ids infer node types, missing endpoints are auto-created with warnings, and duplicates are skipped — never silently merged.',
    tags: ['JSON', 'CSV', 'Validation', 'Warnings'],
  },
  {
    number: '02',
    title: 'Run the graph analyzer',
    copy: 'BFS finds shortest escalation proofs, Tarjan SCC flags circular inheritance, DFS ranks blast radius, and the shadow-admin rule runs on the same traversal with zero external services.',
    tags: ['BFS', 'Tarjan SCC', 'DFS', 'Shadow admins'],
  },
  {
    number: '03',
    title: 'Test a fix before you ship it',
    copy: 'Pick any edge and remove it in memory. The full analysis re-runs instantly: resolved and introduced findings, plus per-identity blast-radius deltas. Nothing is persisted.',
    tags: ['What-if', 'No writes', 'Blast-radius deltas'],
  },
  {
    number: '04',
    title: 'Diff snapshots for drift',
    copy: 'Compare any two snapshots. Every new finding is paired with the added edges on its proof path; every resolved finding with the edge that was removed. Matching is by hashed finding keys.',
    tags: ['Added edges', 'Removed edges', 'New vs resolved'],
  },
];

const STACK: Array<{ layer: string; tech: string; copy: string }> = [
  {
    layer: 'Graph engine',
    tech: 'Custom Java · BFS · Tarjan SCC · DFS',
    copy: 'Dependency-free analyzer with deterministic ordering and documented complexity bounds.',
  },
  {
    layer: 'API',
    tech: 'Java 21 · Spring Boot 3.5',
    copy: 'HttpOnly cookie sessions with rotating refresh tokens, workspace-scoped tenancy and strict validation on every ingest.',
  },
  {
    layer: 'Storage',
    tech: 'PostgreSQL · Flyway · JSONB',
    copy: 'Snapshots, typed edges and persisted proof paths; stable finding keys power drift and simulation.',
  },
  {
    layer: 'Interface',
    tech: 'React 18 · React Flow · TanStack Query · Zustand',
    copy: 'Layered graph explorer with click-to-highlight proofs, what-if edge removal and snapshot diffs.',
  },
];

const DEMO_ADDED_EDGES: Array<{ from: string; to: string; type: EdgeType }> = [
  { from: 'group:qa', to: 'role:deployer', type: 'MEMBER_OF' },
  { from: 'role:deployer', to: 'policy:BreakGlass', type: 'GRANTS' },
  { from: 'role:billing_read', to: 'role:billing_write', type: 'ASSUMES' },
];
const DEMO_REMOVED_EDGE = { from: 'role:staging_ops', to: 'role:deployer', type: 'ASSUMES' as EdgeType };

const DEMO_STATS: Array<{ value: string; label: string; sub: string; tone?: string }> = [
  {
    value: '+20',
    label: 'new critical escalation paths',
    sub: '0 new high paths',
    tone: 'text-critical',
  },
  {
    value: '65',
    label: 'critical escalation paths',
    sub: '45 in the baseline',
  },
  {
    value: '−1',
    label: 'circular inheritance resolved',
    sub: 'staging_ops ⇄ deployer',
    tone: 'text-safe',
  },
  {
    value: '9',
    label: 'shadow admins',
    sub: 'reach ≥ 3 of 5 critical resources',
    tone: 'text-high',
  },
  {
    value: '110',
    label: 'findings persist unchanged',
    sub: 'of 130 in the post-change snapshot',
  },
  {
    value: '60 · 68',
    label: 'nodes · edges',
    sub: '14 identities · 16 resources',
  },
];

/* -------------------------------------------------------------------------- */
/* Hero proof sheet                                                           */
/* -------------------------------------------------------------------------- */

function HeroChainNode({
  node,
  last,
}: {
  node: (typeof HERO_CHAIN)[number];
  last: boolean;
}) {
  const meta = NODE_TYPE_META[node.type];
  const isTarget = node.badge === 'target';
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded border px-3 py-2.5',
        isTarget ? 'border-critical/40 bg-critical/[0.06]' : 'border-line bg-canvas',
      )}
    >
      <span
        className="flex h-7 w-8 shrink-0 items-center justify-center rounded-sm border border-line bg-paper font-mono text-[9px] font-semibold tracking-[0.06em]"
        style={{ color: isTarget ? SEMANTIC_COLORS.critical : meta.color }}
        aria-hidden="true"
      >
        {meta.code}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[12.5px] font-medium leading-tight text-ink-950">
            {node.label}
          </span>
          {node.badge === 'start' ? (
            <span className="shrink-0 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-400">
              start
            </span>
          ) : null}
        </div>
        <div className="mt-1 truncate font-mono text-[10px] leading-none text-ink-400">
          {node.id}
        </div>
      </div>
      {isTarget ? (
        <span className="shrink-0 rounded border border-critical/40 bg-critical/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase leading-none tracking-[0.1em] text-critical">
          Critical
        </span>
      ) : (
        <span className="hidden shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-400 sm:inline">
          {last ? 'sink' : meta.label}
        </span>
      )}
    </div>
  );
}

function HeroVisual() {
  return (
    <div className="w-full">
      <figure className="panel overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <span className="truncate font-mono text-[10px] text-ink-400">
            prod-2026-12-27 (post-change)
          </span>
          <span className="shrink-0 rounded border border-critical/40 bg-critical/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase leading-none tracking-[0.1em] text-critical">
            Critical
          </span>
        </div>

        <div className="px-4 py-5 sm:px-5">
          <figcaption>
            <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.16em] text-ink-400">
              Shortest escalation proof
            </div>
            <div className="mt-1.5 text-[18px] font-semibold leading-snug tracking-[-0.02em] text-ink-950">
              Tom Becker <span className="font-normal text-ink-400">→</span> Production DB Admin
            </div>
          </figcaption>

          <div className="mt-4">
            {HERO_CHAIN.map((node, index) => (
              <div key={node.id}>
                <HeroChainNode node={node} last={index === HERO_CHAIN.length - 1} />
                {index < HERO_EDGES.length ? (
                  <div className="flex items-center gap-2.5 py-1.5 pl-4">
                    <span className="h-3.5 w-px bg-line-strong" aria-hidden="true" />
                    <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] text-ink-700">
                      {HERO_EDGES[index]}
                    </span>
                    <span className="text-[11px] text-ink-400">
                      {edgeTypeLabel(HERO_EDGES[index])}
                    </span>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-canvas/60 px-4 py-2.5 font-mono text-[10px] text-ink-400">
          <span>4 hops · BFS shortest path</span>
          <span className="truncate">key · ESCALATION_PATH:7f3a…</span>
        </div>
      </figure>

      <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line">
        {[
          { value: '−1', label: 'cycle resolved', sub: 'Tarjan SCC', tone: 'text-safe' },
          { value: '9', label: 'shadow admins', sub: '≥ 60% critical reach', tone: 'text-high' },
          { value: '+20', label: 'new critical paths', sub: '3 added edges', tone: 'text-critical' },
        ].map((item) => (
          <div key={item.label} className="min-w-0 bg-paper px-3 py-3 sm:px-4">
            <div
              className={cn(
                'font-mono text-[19px] font-semibold leading-none tracking-[-0.02em]',
                item.tone,
              )}
            >
              {item.value}
            </div>
            <div className="mt-2 text-[11px] font-medium leading-tight text-ink-700">
              {item.label}
            </div>
            <div className="mt-1 hidden truncate font-mono text-[9px] text-ink-400 sm:block">
              {item.sub}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export function LandingPage() {
  const { status, startDemo, demoEnabled } = useAuth();
  const navigate = useNavigate();
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const authenticated = status === 'authenticated';

  const handleLaunch = async () => {
    if (authenticated) {
      navigate('/app');
      return;
    }
    if (!demoEnabled) {
      navigate('/register');
      return;
    }
    setLaunching(true);
    setError(null);
    try {
      await startDemo();
      navigate('/app');
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not start the demo workspace. Please try again.',
      );
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link to="/" className="rounded" aria-label="RBAC Graph Auditor home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-8 md:flex" aria-label="Landing sections">
            <a
              href="#method"
              className="text-[12.5px] font-medium text-ink-500 transition-colors hover:text-ink-950"
            >
              Method
            </a>
            <a
              href="#workflow"
              className="text-[12.5px] font-medium text-ink-500 transition-colors hover:text-ink-950"
            >
              Workflow
            </a>
            <a
              href="#demo"
              className="text-[12.5px] font-medium text-ink-500 transition-colors hover:text-ink-950"
            >
              Demo dataset
            </a>
            <a
              href="#stack"
              className="text-[12.5px] font-medium text-ink-500 transition-colors hover:text-ink-950"
            >
              Architecture
            </a>
          </nav>
          <div className="flex items-center gap-2">
            {authenticated ? (
              <Link to="/app" className={buttonClass('primary', 'sm')}>
                Open console
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className={buttonClass('ghost', 'sm', 'hidden sm:inline-flex')}
                >
                  Sign in
                </Link>
                {demoEnabled ? (
                  <Button size="sm" loading={launching} onClick={handleLaunch}>
                    {launching ? 'Building…' : 'Launch demo'}
                  </Button>
                ) : (
                  <Link to="/register" className={buttonClass('primary', 'sm')}>
                    Create account
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="line-grid border-b border-line bg-canvas">
          <div className="mx-auto grid max-w-[1280px] items-start gap-12 px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-14 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:gap-14 lg:pt-16 xl:gap-16">
            <div>
              <div className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-500">
                <span className="h-px w-8 bg-ink-950" aria-hidden="true" />
                <span className="sm:hidden">RBAC graph auditor</span>
                <span className="hidden sm:inline">
                  Continuous access control · RBAC graph auditor
                </span>
              </div>

              <h1 className="mt-6 text-[40px] font-semibold leading-[1.02] tracking-[-0.04em] text-ink-950 sm:text-[54px] lg:text-[58px] xl:text-[64px]">
                See every hidden
                <br />
                path to <span className="text-critical">privilege.</span>
              </h1>

              <p className="mt-5 max-w-[540px] text-[14.5px] leading-[1.7] text-ink-500 sm:text-[15.5px]">
                Upload an IAM export. In under a second, deterministic graph analysis proves who can
                reach your most sensitive systems, why circular inheritance hides access, and exactly
                which edge removal collapses the blast radius.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                {!authenticated && !demoEnabled ? (
                  <Link to="/register" className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}>
                    Create a workspace
                  </Link>
                ) : (
                  <Button
                    size="lg"
                    loading={launching}
                    onClick={handleLaunch}
                    className="w-full sm:w-auto"
                  >
                    {launching
                      ? 'Building 60-node workspace…'
                      : authenticated
                        ? 'Open your console'
                        : 'Launch live demo — 60 nodes'}
                  </Button>
                )}
                <a
                  href="#method"
                  className={buttonClass('secondary', 'lg', 'w-full sm:w-auto')}
                >
                  See the method
                  <span aria-hidden="true">↓</span>
                </a>
              </div>
              <div className="mt-3.5 max-w-[540px] text-[12.5px] leading-relaxed text-ink-400">
                {authenticated
                  ? 'Your session is active. Pick up where you left off.'
                  : demoEnabled
                    ? 'No signup required. Every demo session gets a private, isolated workspace with two snapshots.'
                    : 'Sign in or create a workspace to upload and analyze your own IAM exports.'}
              </div>

              {error ? (
                <Notice tone="error" className="mt-5 max-w-[540px]">
                  {error}
                </Notice>
              ) : null}

              <dl className="mt-10 grid max-w-[600px] grid-cols-1 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-3">
                <div className="min-w-0 bg-paper px-4 py-3.5">
                  <dt className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
                    Demo dataset
                  </dt>
                  <dd className="mt-1.5 whitespace-nowrap font-mono text-[13.5px] font-medium tracking-[-0.01em] text-ink-950">
                    60 nodes · 68 edges
                  </dd>
                </div>
                <div className="min-w-0 bg-paper px-4 py-3.5">
                  <dt className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
                    Traversal budget
                  </dt>
                  <dd className="mt-1.5 font-mono text-[13.5px] font-medium tracking-[-0.01em] text-ink-950">
                    O(U · (V + E))
                  </dd>
                </div>
                <div className="min-w-0 bg-paper px-4 py-3.5">
                  <dt className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
                    Proof loop
                  </dt>
                  <dd className="mt-1.5 font-mono text-[13.5px] font-medium tracking-[-0.01em] text-ink-950">
                    0 LLM calls
                  </dd>
                </div>
              </dl>
            </div>

            <div className="lg:pt-2">
              <HeroVisual />
            </div>
          </div>
        </section>

        {/* Method */}
        <section id="method" className="scroll-mt-16 border-b border-line bg-paper">
          <div className="mx-auto max-w-[1280px] px-5 py-14 sm:px-8 sm:py-20">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
              <div>
                <div className="eyebrow">The hidden attack surface</div>
                <h2 className="mt-3 text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink-950 sm:text-[34px]">
                  Three graph questions every IAM export should answer.
                </h2>
              </div>
              <p className="max-w-xl text-[15px] leading-[1.7] text-ink-600 lg:pt-8">
                Access is transitive. A single membership edge can chain through groups, roles and
                policies until an intern reaches production. These are the three traversals that make
                that chain visible.
              </p>
            </div>

            <div className="mt-12 border-t border-line">
              {PILLARS.map((pillar) => (
                <article
                  key={pillar.index}
                  className="grid gap-3 border-b border-line py-7 md:grid-cols-[56px_minmax(0,1fr)_200px] md:gap-8"
                >
                  <span className="font-mono text-[11px] font-medium leading-6 text-ink-400">
                    {pillar.index}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.015em] text-ink-950">
                      {pillar.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-[13.5px] leading-[1.75] text-ink-500">
                      {pillar.copy}
                    </p>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 md:flex-col md:items-end md:justify-start md:gap-1.5 md:border-l md:border-line md:pl-5 md:text-right">
                    <span className="text-[12px] font-medium text-ink-900">
                      {pillar.algorithm}
                    </span>
                    <span className="font-mono text-[10.5px] text-ink-400">
                      {pillar.complexity}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="scroll-mt-16 border-b border-line bg-canvas">
          <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
            <div>
              <div className="eyebrow">From export to proof</div>
              <h2 className="mt-3 text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink-950 sm:text-[34px]">
                Four moves from raw IAM export to defensible proof.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-[1.7] text-ink-600">
                No agents, no graph database, no opaque scoring. Just parsing, four deterministic graph
                passes and a diff engine that matches findings by content fingerprint.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button loading={launching} onClick={handleLaunch}>
                  {authenticated ? 'Open the console' : demoEnabled ? 'Try it on the demo' : 'Create a workspace'}
                </Button>
                <Link to="/register" className={buttonClass('ghost', 'md')}>
                  Create a workspace
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>

              <div className="mt-9 border-t border-line pt-4">
                <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-400">
                  Node types
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {NODE_TYPE_ORDER.map((type) => (
                    <span
                      key={type}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-paper px-2 py-1 font-mono text-[10px] text-ink-700"
                    >
                      <span
                        className="font-semibold"
                        style={{ color: NODE_TYPE_META[type].color }}
                      >
                        {NODE_TYPE_META[type].code}
                      </span>
                      {type}
                    </span>
                  ))}
                </div>
                <p className="mt-3 max-w-md text-[12px] leading-relaxed text-ink-400">
                  Node kinds are encoded by a muted identity hue and a three-letter monospace code —
                  never by colour alone.
                </p>
              </div>
            </div>

            <ol className="border-t border-line">
              {STEPS.map((step) => (
                <li
                  key={step.number}
                  className="grid grid-cols-[40px_minmax(0,1fr)] gap-3 border-b border-line py-6 sm:gap-5"
                >
                  <span className="pt-0.5 font-mono text-[11px] font-medium leading-6 text-ink-400">
                    {step.number}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.015em] text-ink-950">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 max-w-xl text-[13.5px] leading-[1.75] text-ink-500">
                      {step.copy}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-400">
                      {step.tags.map((tag, index) => (
                        <span key={tag} className="inline-flex items-center gap-2">
                          {index > 0 ? (
                            <span className="text-ink-500" aria-hidden="true">
                              /
                            </span>
                          ) : null}
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Demo dataset */}
        <section id="demo" className="scroll-mt-16 border-b border-line bg-paper">
          <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16">
            <div>
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-400">
                Enterprise demo dataset
              </div>
              <h2 className="mt-3 text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink-950 sm:text-[34px]">
                Northwind Logistics · Cloud IAM
              </h2>
              <p className="mt-4 max-w-xl text-[14px] leading-[1.75] text-ink-500">
                A realistic 60-node cloud access graph — 14 identities, 8 groups, 11 roles, 11 policies
                and 16 resources. Between the baseline and the post-change snapshot, three
                innocent-looking edges were added and one circular inheritance edge was removed.
              </p>

              <div className="mt-7 border-t border-line">
                {DEMO_ADDED_EDGES.map((edge) => (
                  <div
                    key={`${edge.from}-${edge.to}`}
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-line py-2.5 font-mono text-[11px]"
                  >
                    <span className="w-[68px] shrink-0 rounded border border-safe/40 bg-safe/10 px-1.5 py-0.5 text-center text-[9.5px] font-semibold uppercase tracking-[0.06em] text-safe">
                      + added
                    </span>
                    <span className="text-ink-900">{edge.from}</span>
                    <span className="text-ink-400" aria-hidden="true">
                      →
                    </span>
                    <span className="text-ink-900">{edge.to}</span>
                    <span className="text-ink-400">{edge.type}</span>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-line py-2.5 font-mono text-[11px]">
                  <span className="w-[68px] shrink-0 rounded border border-critical/40 bg-critical/10 px-1.5 py-0.5 text-center text-[9.5px] font-semibold uppercase tracking-[0.06em] text-critical">
                    − removed
                  </span>
                  <span className="text-ink-900">{DEMO_REMOVED_EDGE.from}</span>
                  <span className="text-ink-400" aria-hidden="true">
                    →
                  </span>
                  <span className="text-ink-900">{DEMO_REMOVED_EDGE.to}</span>
                  <span className="text-ink-400">{DEMO_REMOVED_EDGE.type}</span>
                </div>
              </div>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                {demoEnabled ? (
                  <Button size="lg" loading={launching} onClick={handleLaunch}>
                    {authenticated ? 'Open the demo in your console' : 'Load the demo workspace'}
                  </Button>
                ) : (
                  <Link to="/register" className={buttonClass('primary', 'lg')}>
                    Create a workspace
                  </Link>
                )}
                <span className="text-[12px] leading-relaxed text-ink-400">
                  {authenticated
                    ? 'Uses your active workspace.'
                    : demoEnabled
                      ? 'Creates a fresh workspace · under a second'
                      : 'Demo mode is disabled on this deployment.'}
                </span>
              </div>
              {error ? (
                <Notice tone="error" className="mt-4 max-w-xl">
                  {error}
                </Notice>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-px self-start overflow-hidden rounded-md border border-line bg-line">
              {DEMO_STATS.map((stat) => (
                <div key={stat.label} className="min-w-0 bg-paper p-4 sm:p-5">
                  <div
                    className={cn(
                      'font-mono text-[28px] font-medium leading-none tracking-[-0.03em] sm:text-[32px]',
                      stat.tone ?? 'text-ink-950',
                    )}
                  >
                    {stat.value}
                  </div>
                  <div className="mt-2.5 text-[12px] font-medium leading-snug text-ink-700">
                    {stat.label}
                  </div>
                  <div className="mt-1 font-mono text-[10px] leading-snug text-ink-400">
                    {stat.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Architecture */}
        <section id="stack" className="scroll-mt-16 border-b border-line bg-canvas">
          <div className="mx-auto max-w-[1280px] px-5 py-14 sm:px-8 sm:py-20">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
              <div>
                <div className="eyebrow">Architecture</div>
                <h2 className="mt-3 text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink-950 sm:text-[34px]">
                  Evidence-grade engineering underneath.
                </h2>
              </div>
              <p className="max-w-xl text-[14.5px] leading-[1.75] text-ink-600 lg:pt-8">
                Every finding is stored with its proof path and a stable content fingerprint, so drift
                and what-if analysis compare like with like.
              </p>
            </div>

            <dl className="mt-12 border-t border-line">
              {STACK.map((item) => (
                <div
                  key={item.layer}
                  className="grid gap-2 border-b border-line py-6 md:grid-cols-[160px_minmax(0,260px)_minmax(0,1fr)] md:items-baseline md:gap-8"
                >
                  <dt className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-400">
                    {item.layer}
                  </dt>
                  <dd className="text-[14px] font-semibold tracking-[-0.01em] text-ink-950">
                    {item.tech}
                  </dd>
                  <dd className="max-w-xl text-[13px] leading-[1.75] text-ink-500">{item.copy}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className="bg-canvas">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-5 px-5 py-8 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-3">
            <LogoMark className="h-8 w-8" />
            <div>
              <div className="text-[13px] font-semibold tracking-[-0.01em] text-ink-900">
                RBAC Graph Auditor
              </div>
              <div className="mt-0.5 text-[11.5px] text-ink-400">
                Deterministic access control analysis · no LLMs in the proof loop.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-ink-500">
            <a href="#method" className="transition-colors hover:text-ink-950">
              Method
            </a>
            <a href="#workflow" className="transition-colors hover:text-ink-950">
              Workflow
            </a>
            <Link to="/login" className="transition-colors hover:text-ink-950">
              Sign in
            </Link>
            <Link to="/register" className="transition-colors hover:text-ink-950">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
