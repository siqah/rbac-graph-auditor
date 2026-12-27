import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Crown,
  Database,
  FileJson,
  FlaskConical,
  GitBranch,
  GitCompareArrows,
  Layers,
  Network,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { Logo, LogoMark } from '../components/Logo';
import { Button, Notice, buttonClass } from '../components/ui';
import { useAuth } from '../lib/auth';
import {
  NODE_TYPE_META,
  SEVERITY_META,
  edgeTypeLabel,
} from '../lib/presentation';
import type { EdgeType, NodeType, Sensitivity } from '../lib/types';
import { cn } from '../lib/utils';

/* -------------------------------------------------------------------------- */
/* Static content                                                             */
/* -------------------------------------------------------------------------- */

const HERO_CHAIN: Array<{
  label: string;
  id: string;
  type: NodeType;
  sensitivity: Sensitivity;
  badge?: string;
}> = [
  { label: 'Tom Becker', id: 'user:qa_tom', type: 'USER', sensitivity: 'LOW', badge: 'start' },
  { label: 'Quality Assurance', id: 'group:qa', type: 'GROUP', sensitivity: 'LOW' },
  { label: 'Staging Operations', id: 'role:staging_ops', type: 'ROLE', sensitivity: 'MEDIUM' },
  { label: 'Assume Prod DB Admin', id: 'policy:AssumeRole', type: 'POLICY', sensitivity: 'MEDIUM' },
  { label: 'Production DB Admin', id: 'role:prod_db_admin', type: 'ROLE', sensitivity: 'CRITICAL', badge: 'target' },
];
const HERO_EDGES: EdgeType[] = ['MEMBER_OF', 'MEMBER_OF', 'GRANTS', 'ASSUMES'];

interface Pillar {
  index: string;
  icon: LucideIcon;
  color: string;
  soft: string;
  title: string;
  copy: string;
  complexity: string;
  algorithm: string;
}

const PILLARS: Pillar[] = [
  {
    index: '01',
    icon: GitBranch,
    color: '#22d3ee',
    soft: 'rgba(34,211,238,0.12)',
    title: 'Privilege escalation paths',
    copy: 'A breadth-first search from every identity proves the shortest chain to each privileged role and sensitive resource — an ordered list of edges you can hand to an auditor, not a vague risk score.',
    complexity: 'O(U · (V + E))',
    algorithm: 'BFS per identity',
  },
  {
    index: '02',
    icon: RefreshCw,
    color: '#fbbf24',
    soft: 'rgba(251,191,36,0.12)',
    title: 'Circular inheritance',
    copy: 'Tarjan’s strongly connected components find roles that assume each other, including self-loops. Naive policy evaluators can loop forever while permissions silently compound around the cycle.',
    complexity: 'O(V + E)',
    algorithm: 'Tarjan SCC',
  },
  {
    index: '03',
    icon: Crown,
    color: '#a78bfa',
    soft: 'rgba(167,139,250,0.12)',
    title: 'Shadow admins & blast radius',
    copy: 'Depth-first reachability ranks every identity by the resources it can touch, breaks exposure down by sensitivity, and flags shadow admins who reach at least 60% of all critical resources.',
    complexity: 'O(U · (V + E))',
    algorithm: 'DFS reachability',
  },
];

interface Step {
  number: string;
  icon: LucideIcon;
  title: string;
  copy: string;
  tags: string[];
}

const STEPS: Step[] = [
  {
    number: '01',
    icon: Upload,
    title: 'Ingest the raw export',
    copy: 'Drop in JSON or CSV up to 5 MB. Typed ids infer node types, missing endpoints are auto-created with warnings, and duplicates are skipped — never silently merged.',
    tags: ['JSON', 'CSV', 'Validation', 'Warnings'],
  },
  {
    number: '02',
    icon: Radar,
    title: 'Run the graph analyzer',
    copy: 'BFS finds shortest escalation proofs, Tarjan SCC flags circular inheritance, DFS ranks blast radius, and the shadow-admin rule runs on the same traversal with zero external services.',
    tags: ['BFS', 'Tarjan SCC', 'DFS', 'Shadow admins'],
  },
  {
    number: '03',
    icon: FlaskConical,
    title: 'Test a fix before you ship it',
    copy: 'Pick any edge and remove it in memory. The full analysis re-runs instantly: resolved and introduced findings, plus per-identity blast-radius deltas. Nothing is persisted.',
    tags: ['What-if', 'No writes', 'Blast-radius deltas'],
  },
  {
    number: '04',
    icon: GitCompareArrows,
    title: 'Diff snapshots for drift',
    copy: 'Compare any two snapshots. Every new finding is paired with the added edges on its proof path; every resolved finding with the edge that was removed. Matching is by hashed finding keys.',
    tags: ['Added edges', 'Removed edges', 'New vs resolved'],
  },
];

const STACK: Array<{ icon: LucideIcon; layer: string; tech: string; copy: string; color: string; soft: string }> = [
  {
    icon: Network,
    layer: 'Graph engine',
    tech: 'Custom Java · BFS · Tarjan SCC · DFS',
    copy: 'Dependency-free analyzer with deterministic ordering and documented complexity bounds.',
    color: '#22d3ee',
    soft: 'rgba(34,211,238,0.12)',
  },
  {
    icon: Layers,
    layer: 'API',
    tech: 'Java 21 · Spring Boot 3.5',
    copy: 'Stateless JWT auth, workspace-scoped tenancy and strict validation on every ingest.',
    color: '#a78bfa',
    soft: 'rgba(167,139,250,0.12)',
  },
  {
    icon: Database,
    layer: 'Storage',
    tech: 'PostgreSQL · Flyway · JSONB',
    copy: 'Snapshots, typed edges and persisted proof paths; stable finding keys power drift and simulation.',
    color: '#34d399',
    soft: 'rgba(52,211,153,0.12)',
  },
  {
    icon: Boxes,
    layer: 'Interface',
    tech: 'React 18 · React Flow · TanStack Query',
    copy: 'Dagre-layered graph explorer with click-to-highlight proofs, what-if edge removal and snapshot diffs.',
    color: '#fb7185',
    soft: 'rgba(251,113,133,0.12)',
  },
];

const DEMO_ADDED_EDGES: Array<{ from: string; to: string; type: EdgeType }> = [
  { from: 'group:qa', to: 'role:deployer', type: 'MEMBER_OF' },
  { from: 'role:deployer', to: 'policy:BreakGlass', type: 'GRANTS' },
  { from: 'role:billing_read', to: 'role:billing_write', type: 'ASSUMES' },
];
const DEMO_REMOVED_EDGE = { from: 'role:staging_ops', to: 'role:deployer', type: 'ASSUMES' as EdgeType };

/* -------------------------------------------------------------------------- */
/* Hero visual                                                                */
/* -------------------------------------------------------------------------- */

function HeroChainNode({ node }: { node: (typeof HERO_CHAIN)[number] }) {
  const meta = NODE_TYPE_META[node.type];
  const Icon = meta.icon;
  const isTarget = node.badge === 'target';
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-xl border bg-ink-850/90 px-2.5 py-2 transition sm:px-3',
        isTarget ? 'border-rose-400/35 shadow-[0_0_28px_-12px_rgba(251,113,133,0.55)]' : 'border-white/[0.07]',
      )}
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.05]"
        style={{ backgroundColor: meta.soft, color: meta.color }}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[12.5px] font-medium text-slate-100">{node.label}</span>
          {node.badge ? (
            <span
              className={cn(
                'hidden shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-wider sm:inline',
                isTarget
                  ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                  : 'border-white/10 bg-white/[0.05] text-slate-300',
              )}
            >
              {node.badge}
            </span>
          ) : null}
        </div>
        <div className="truncate font-mono text-[10px] text-slate-500">{node.id}</div>
      </div>
      <span className="hidden shrink-0 font-mono text-[9px] uppercase tracking-wider text-slate-500 sm:inline">
        {meta.label}
      </span>
    </div>
  );
}

function HeroVisual() {
  const criticalColor = SEVERITY_META.CRITICAL.color;
  return (
    <div className="relative mx-auto w-full max-w-[480px] px-2 py-7 sm:px-6">
      <div
        className="pointer-events-none absolute inset-6 rounded-full bg-accent-400/[0.12] blur-3xl"
        aria-hidden="true"
      />

      <div className="relative rounded-[26px] border border-white/10 bg-ink-900/85 p-4 shadow-panel backdrop-blur-xl sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex gap-1" aria-hidden="true">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
              <span className="h-1.5 w-1.5 rounded-full bg-accent-400/70" />
            </span>
            <span className="truncate font-mono text-[10px] text-slate-500">prod-2026-12-27 (post-change)</span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wider text-rose-300">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
            Critical
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-accent-300/80">
              Shortest escalation proof
            </div>
            <div className="mt-0.5 text-[15px] font-semibold tracking-tight text-white">
              Tom Becker → Production DB Admin
            </div>
          </div>
          <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-400/25 bg-rose-500/10 text-rose-300 sm:flex">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-4">
          {HERO_CHAIN.map((node, index) => (
            <div key={node.id}>
              <HeroChainNode node={node} />
              {index < HERO_EDGES.length ? (
                <div className="flex items-center gap-2 py-1 pl-3.5">
                  <ArrowDown className="h-3 w-3 text-slate-600" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/15 bg-rose-500/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-rose-200/90">
                    {HERO_EDGES[index]}
                    <span className="font-sans text-[10px] text-rose-200/50">{edgeTypeLabel(HERO_EDGES[index])}</span>
                  </span>
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3 text-[10.5px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-300/80" aria-hidden="true" />
            4 hops · BFS shortest path
          </span>
          <span className="font-mono text-slate-600">key · ESCALATION_PATH:7f3a…</span>
        </div>
      </div>

      {/* Floating insight cards */}
      <div className="animate-float-soft absolute -top-2 right-0 z-10 hidden items-center gap-2.5 rounded-2xl border border-emerald-400/25 bg-ink-850/95 px-3 py-2 shadow-panel backdrop-blur sm:flex md:-right-5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div>
          <div className="text-[11.5px] font-medium text-emerald-200">1 cycle resolved</div>
          <div className="font-mono text-[9.5px] text-slate-500">Tarjan SCC · staging_ops ⇄ deployer</div>
        </div>
      </div>

      <div
        className="animate-float-soft absolute bottom-[18%] -left-1 z-10 hidden items-center gap-2.5 rounded-2xl border border-violet-400/25 bg-ink-850/95 px-3 py-2 shadow-panel backdrop-blur sm:flex md:-left-6"
        style={{ animationDelay: '1.2s' }}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
          <Crown className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div>
          <div className="text-[11.5px] font-medium text-violet-200">9 shadow admins</div>
          <div className="font-mono text-[9.5px] text-slate-500">each reaches ≥ 60% of critical resources</div>
        </div>
      </div>

      <div
        className="animate-float-soft absolute -bottom-2 right-1 z-10 hidden items-center gap-2.5 rounded-2xl border border-rose-400/25 bg-ink-850/95 px-3 py-2 shadow-panel backdrop-blur sm:flex md:right-4"
        style={{ animationDelay: '2.1s' }}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
          <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div>
          <div className="text-[11.5px] font-medium text-rose-200">+20 new critical paths</div>
          <div className="font-mono text-[9.5px] text-slate-500">introduced by 3 added edges</div>
        </div>
      </div>

      {/* Compact mobile stat strip replaces floating cards on small screens */}
      <div className="mt-3 grid grid-cols-3 gap-2 sm:hidden" style={{ color: criticalColor }}>
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] px-2 py-1.5 text-center">
          <div className="font-mono text-[12px] font-medium text-emerald-300">−1</div>
          <div className="text-[9.5px] text-slate-500">cycle resolved</div>
        </div>
        <div className="rounded-xl border border-violet-400/20 bg-violet-500/[0.06] px-2 py-1.5 text-center">
          <div className="font-mono text-[12px] font-medium text-violet-300">9</div>
          <div className="text-[9.5px] text-slate-500">shadow admins</div>
        </div>
        <div className="rounded-xl border border-rose-400/20 bg-rose-500/[0.06] px-2 py-1.5 text-center">
          <div className="font-mono text-[12px] font-medium text-rose-300">+20</div>
          <div className="text-[9.5px] text-slate-500">new critical paths</div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export function LandingPage() {
  const { status, startDemo } = useAuth();
  const navigate = useNavigate();
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const authenticated = status === 'authenticated';

  const handleLaunch = async () => {
    if (authenticated) {
      navigate('/app');
      return;
    }
    setLaunching(true);
    setError(null);
    try {
      await startDemo();
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not start the demo workspace. Please try again.');
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-clip">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="rounded-xl" aria-label="RBAC Graph Auditor home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 md:flex" aria-label="Landing sections">
            <a href="#method" className="text-[13px] text-slate-400 transition hover:text-white">
              Method
            </a>
            <a href="#workflow" className="text-[13px] text-slate-400 transition hover:text-white">
              Workflow
            </a>
            <a href="#demo" className="text-[13px] text-slate-400 transition hover:text-white">
              Demo dataset
            </a>
            <a href="#stack" className="text-[13px] text-slate-400 transition hover:text-white">
              Architecture
            </a>
          </nav>
          <div className="flex items-center gap-2">
            {authenticated ? (
              <Link to="/app" className={buttonClass('primary', 'sm')}>
                Open console
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className={buttonClass('ghost', 'sm', 'hidden sm:inline-flex')}
                >
                  Sign in
                </Link>
                <Button size="sm" loading={launching} onClick={handleLaunch}>
                  {launching ? 'Building…' : 'Launch demo'}
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative">
          <div
            className="line-grid pointer-events-none absolute inset-0"
            style={{
              maskImage: 'radial-gradient(ellipse 75% 65% at 55% 30%, black 20%, transparent 78%)',
              WebkitMaskImage: 'radial-gradient(ellipse 75% 65% at 55% 30%, black 20%, transparent 78%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -top-36 right-[8%] h-[460px] w-[460px] rounded-full bg-accent-400/[0.10] blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute left-[-8%] top-32 h-[380px] w-[380px] rounded-full bg-violet-500/[0.08] blur-3xl"
            aria-hidden="true"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10 lg:px-8 lg:pb-28 lg:pt-20">
            <div className="animate-fade-up">
              <div className="inline-flex items-center gap-2 rounded-full border border-accent-400/25 bg-accent-400/[0.07] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-accent-200">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-300 opacity-60" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent-300" />
                </span>
                Continuous access control · RBAC graph auditor
              </div>

              <h1 className="mt-6 text-[40px] font-semibold leading-[1.04] tracking-[-0.03em] text-white sm:text-[56px] lg:text-[60px] xl:text-[66px]">
                See every hidden
                <br />
                <span className="text-gradient">path to privilege.</span>
              </h1>

              <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-slate-400 sm:text-base">
                Upload an IAM export. In under a second, deterministic graph analysis proves who can reach your most
                sensitive systems, why circular inheritance hides access, and exactly which edge removal collapses the
                blast radius.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button size="lg" loading={launching} onClick={handleLaunch} icon={Sparkles} className="w-full sm:w-auto">
                  {launching
                    ? 'Building 60-node workspace…'
                    : authenticated
                      ? 'Open your console'
                      : 'Launch live demo — 60 nodes'}
                </Button>
                <a href="#method" className={buttonClass('secondary', 'lg', 'w-full sm:w-auto')}>
                  See the method
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <div className="mt-3.5 text-[12.5px] text-slate-500">
                {authenticated
                  ? 'Your session is active. Pick up where you left off.'
                  : 'No signup required. Every demo session gets a private, isolated workspace with two snapshots.'}
              </div>

              {error ? (
                <Notice tone="error" className="mt-5 max-w-xl">
                  {error}
                </Notice>
              ) : null}

              <dl className="mt-10 grid max-w-xl grid-cols-1 gap-5 sm:grid-cols-3">
                <div className="border-l border-white/10 pl-4">
                  <dt className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-slate-500">
                    Demo dataset
                  </dt>
                  <dd className="mt-1.5 font-mono text-[17px] font-medium text-white">60 nodes · 68 edges</dd>
                </div>
                <div className="border-l border-white/10 pl-4">
                  <dt className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-slate-500">
                    Traversal budget
                  </dt>
                  <dd className="mt-1.5 font-mono text-[17px] font-medium text-white">O(U · (V + E))</dd>
                </div>
                <div className="border-l border-white/10 pl-4">
                  <dt className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-slate-500">
                    Proof loop
                  </dt>
                  <dd className="mt-1.5 font-mono text-[17px] font-medium text-white">0 LLM calls</dd>
                </div>
              </dl>
            </div>

            <div className="animate-fade-up lg:pl-2" style={{ animationDelay: '120ms' }}>
              <HeroVisual />
            </div>
          </div>
        </section>

        {/* Method */}
        <section id="method" className="relative scroll-mt-20 border-t border-white/[0.05]">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-2xl">
              <div className="eyebrow">The hidden attack surface</div>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Three graph questions every IAM export should answer.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
                Access is transitive. A single membership edge can chain through groups, roles and policies until an
                intern reaches production. These are the three traversals that make that chain visible.
              </p>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <article key={pillar.index} className="panel panel-hover relative overflow-hidden p-6">
                    <div className="flex items-start justify-between">
                      <span
                        className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.06]"
                        style={{ backgroundColor: pillar.soft, color: pillar.color }}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-[11px] text-slate-700">{pillar.index}</span>
                    </div>
                    <h3 className="mt-5 text-[17px] font-semibold tracking-tight text-white">{pillar.title}</h3>
                    <p className="mt-2.5 text-[13.5px] leading-relaxed text-slate-400">{pillar.copy}</p>
                    <div className="mt-5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-4">
                      <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-1 font-mono text-[10px] text-slate-300">
                        {pillar.algorithm}
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-500">{pillar.complexity}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="relative scroll-mt-20 border-t border-white/[0.05]">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[0.86fr_1.14fr] lg:gap-16 lg:px-8">
            <div>
              <div className="eyebrow">From export to proof</div>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Four moves from raw IAM export to defensible proof.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
                No agents, no graph database, no opaque scoring. Just parsing, four deterministic graph passes and a
                diff engine that matches findings by content fingerprint.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button icon={Sparkles} loading={launching} onClick={handleLaunch}>
                  {authenticated ? 'Open the console' : 'Try it on the demo'}
                </Button>
                <Link to="/register" className={buttonClass('ghost', 'md')}>
                  Create a workspace
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-8 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                <div className="flex items-center gap-2 text-[11.5px] font-medium text-slate-300">
                  <FileJson className="h-3.5 w-3.5 text-accent-300" aria-hidden="true" />
                  Node types
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(['USER', 'GROUP', 'ROLE', 'POLICY', 'RESOURCE'] as NodeType[]).map((type) => (
                    <span
                      key={type}
                      className="rounded-md border px-2 py-0.5 font-mono text-[10px]"
                      style={{
                        color: NODE_TYPE_META[type].color,
                        backgroundColor: NODE_TYPE_META[type].soft,
                        borderColor: `${NODE_TYPE_META[type].color}33`,
                      }}
                    >
                      {type}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <ol className="relative space-y-4">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.number} className="panel panel-hover relative flex gap-4 p-5 sm:gap-5 sm:p-6">
                    <div className="flex flex-col items-center">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent-400/20 bg-accent-400/[0.08] text-accent-300">
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="mt-2 font-mono text-[10px] text-slate-600">{step.number}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15.5px] font-semibold tracking-tight text-white">{step.title}</h3>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-400">{step.copy}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {step.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md border border-white/[0.06] bg-white/[0.025] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-slate-500"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Demo dataset */}
        <section id="demo" className="relative scroll-mt-20 border-t border-white/[0.05]">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-gradient-to-br from-ink-850 via-ink-900 to-ink-950 p-6 shadow-panel sm:p-10 lg:p-12">
              <div className="dot-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
              <div
                className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-accent-400/[0.10] blur-3xl"
                aria-hidden="true"
              />
              <div className="relative grid gap-10 lg:grid-cols-[1.04fr_0.96fr] lg:items-center">
                <div>
                  <div className="eyebrow">Enterprise demo dataset</div>
                  <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-[34px]">
                    Northwind Logistics · Cloud IAM
                  </h2>
                  <p className="mt-4 max-w-xl text-[14.5px] leading-relaxed text-slate-400">
                    A realistic 60-node cloud access graph — 14 identities, 8 groups, 11 roles, 11 policies and 16
                    resources. Between the baseline and the post-change snapshot, three innocent-looking edges were
                    added and one circular inheritance edge was removed.
                  </p>

                  <div className="mt-6 space-y-2">
                    {DEMO_ADDED_EDGES.map((edge) => (
                      <div
                        key={`${edge.from}-${edge.to}`}
                        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.05] px-3 py-2 font-mono text-[11px]"
                      >
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">+ added</span>
                        <span className="text-slate-200">{edge.from}</span>
                        <span className="text-slate-600">→</span>
                        <span className="text-slate-200">{edge.to}</span>
                        <span className="text-slate-500">{edge.type}</span>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-rose-400/15 bg-rose-500/[0.05] px-3 py-2 font-mono text-[11px]">
                      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">− removed</span>
                      <span className="text-slate-200">{DEMO_REMOVED_EDGE.from}</span>
                      <span className="text-slate-600">→</span>
                      <span className="text-slate-200">{DEMO_REMOVED_EDGE.to}</span>
                      <span className="text-slate-500">{DEMO_REMOVED_EDGE.type}</span>
                    </div>
                  </div>

                  <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <Button size="lg" icon={Sparkles} loading={launching} onClick={handleLaunch}>
                      {authenticated ? 'Open the demo in your console' : 'Load the demo workspace'}
                    </Button>
                    <span className="text-[12px] text-slate-500">
                      {authenticated ? 'Uses your active workspace.' : 'Creates a fresh workspace · under a second'}
                    </span>
                  </div>
                  {error ? (
                    <Notice tone="error" className="mt-4 max-w-xl">
                      {error}
                    </Notice>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <DemoStat value="+20" label="new critical escalation paths" sub="0 new high paths" tone="rose" />
                  <DemoStat value="65" label="critical escalation paths" sub="45 in the baseline" tone="cyan" />
                  <DemoStat value="−1" label="circular inheritance resolved" sub="staging_ops ⇄ deployer" tone="emerald" />
                  <DemoStat value="9" label="shadow admins" sub="reach ≥ 3 of 5 critical resources" tone="violet" />
                  <DemoStat value="110" label="findings persist unchanged" sub="of 130 in the post-change snapshot" tone="slate" />
                  <DemoStat value="60 · 68" label="nodes · edges" sub="14 identities · 16 resources" tone="cyan" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture */}
        <section id="stack" className="relative scroll-mt-20 border-t border-white/[0.05]">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <div className="eyebrow">Architecture</div>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Evidence-grade engineering underneath.
                </h2>
              </div>
              <p className="max-w-sm text-[13.5px] leading-relaxed text-slate-400">
                Every finding is stored with its proof path and a stable content fingerprint, so drift and what-if
                analysis compare like with like.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STACK.map((item) => {
                const Icon = item.icon;
                return (
                  <article key={item.layer} className="panel panel-hover p-5">
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.06]"
                      style={{ backgroundColor: item.soft, color: item.color }}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="mt-4 font-mono text-[9.5px] uppercase tracking-[0.18em] text-slate-500">
                      {item.layer}
                    </div>
                    <h3 className="mt-1 text-[14.5px] font-semibold leading-snug tracking-tight text-white">{item.tech}</h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-slate-400">{item.copy}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-5 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <LogoMark className="h-8 w-8" />
            <div>
              <div className="text-[13px] font-medium text-slate-200">RBAC Graph Auditor</div>
              <div className="text-[11.5px] text-slate-500">
                Deterministic access control analysis · no LLMs in the proof loop.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-slate-500">
            <a href="#method" className="transition hover:text-slate-200">
              Method
            </a>
            <a href="#workflow" className="transition hover:text-slate-200">
              Workflow
            </a>
            <Link to="/login" className="transition hover:text-slate-200">
              Sign in
            </Link>
            <Link to="/register" className="transition hover:text-slate-200">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function DemoStat({
  value,
  label,
  sub,
  tone,
}: {
  value: string;
  label: string;
  sub: string;
  tone: 'rose' | 'emerald' | 'violet' | 'cyan' | 'slate';
}) {
  const toneClass: Record<typeof tone, string> = {
    rose: 'text-rose-300',
    emerald: 'text-emerald-300',
    violet: 'text-violet-300',
    cyan: 'text-accent-200',
    slate: 'text-slate-100',
  };
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-ink-900/70 p-4 backdrop-blur">
      <div className={cn('font-mono text-[28px] font-medium leading-none tracking-tight', toneClass[tone])}>
        {value}
      </div>
      <div className="mt-2.5 text-[12.5px] font-medium leading-snug text-slate-200">{label}</div>
      <div className="mt-1 text-[11px] leading-snug text-slate-500">{sub}</div>
    </div>
  );
}
