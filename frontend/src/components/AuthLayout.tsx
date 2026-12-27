import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, GitBranch, GitCompareArrows, RefreshCw, ShieldCheck } from 'lucide-react';
import { Logo } from './Logo';

const PILLARS = [
  {
    icon: GitBranch,
    color: '#22d3ee',
    soft: 'rgba(34,211,238,0.12)',
    title: 'Shortest escalation proof',
    copy: 'Breadth-first search from every identity returns the exact chain of edges — not a list of guesses.',
  },
  {
    icon: RefreshCw,
    color: '#fbbf24',
    soft: 'rgba(251,191,36,0.12)',
    title: 'Circular inheritance',
    copy: 'Tarjan’s strongly connected components expose roles that assume each other before your evaluator loops.',
  },
  {
    icon: GitCompareArrows,
    color: '#a78bfa',
    soft: 'rgba(167,139,250,0.12)',
    title: 'Drift with receipts',
    copy: 'Every new or resolved finding is tied to the added or removed edge on its proof path.',
  },
];

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen">
      <div className="relative flex w-full flex-col lg:w-[50%] xl:w-[47%]">
        <header className="flex items-center justify-between px-5 py-5 sm:px-10">
          <Link to="/" className="rounded-xl" aria-label="RBAC Graph Auditor home">
            <Logo />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:text-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to site
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center px-5 pb-12 pt-2 sm:px-10">
          <div className="w-full max-w-[430px] animate-fade-up">{children}</div>
        </div>
        <footer className="px-6 pb-6 text-center text-[11px] text-slate-600 sm:px-10">
          Deterministic RBAC graph analysis · Java 21 · Spring Boot · PostgreSQL · React
        </footer>
      </div>

      <aside className="relative hidden overflow-hidden border-l border-white/[0.06] bg-ink-900/50 lg:flex lg:w-[50%] lg:flex-col lg:justify-center xl:w-[53%]">
        <div className="line-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -right-32 top-1/4 h-[420px] w-[420px] rounded-full bg-accent-400/[0.09] blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-20 bottom-10 h-[300px] w-[300px] rounded-full bg-violet-500/[0.09] blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto w-full max-w-[500px] px-10 py-12 xl:px-12">
          <div className="eyebrow flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Continuous access control
          </div>
          <h2 className="mt-4 text-[30px] font-semibold leading-[1.15] tracking-tight text-white xl:text-[34px]">
            Access graphs fail quietly.
            <br />
            <span className="text-gradient">The proof shouldn’t.</span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">
            RBAC Graph Auditor turns raw IAM exports into reproducible proofs of who can reach what — and what
            changes when a single edge moves.
          </p>

          <div className="mt-9 space-y-4">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.title} className="flex items-start gap-3.5">
                  <span
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.06]"
                    style={{ backgroundColor: pillar.soft, color: pillar.color }}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-[13.5px] font-medium text-slate-100">{pillar.title}</div>
                    <div className="mt-0.5 text-[12.5px] leading-relaxed text-slate-400">{pillar.copy}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-10 rounded-2xl border border-white/[0.07] bg-ink-850/80 p-4 shadow-panel backdrop-blur">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate font-mono text-[10.5px] text-slate-500">
                prod-2026-12-27 (post-change)
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/10 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-rose-300">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                Critical
              </span>
            </div>
            <div className="mt-2.5 text-[13.5px] font-medium text-slate-100">
              Privilege escalation: Tom Becker → Release Deployer
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-slate-400">
              <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5">Tom Becker</span>
              <span className="text-slate-600">→</span>
              <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5">QA</span>
              <span className="text-slate-600">→</span>
              <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5">Release Deployer</span>
              <span className="text-slate-600">→</span>
              <span className="rounded-md border border-rose-400/25 bg-rose-500/10 px-1.5 py-0.5 text-rose-200">Break-Glass</span>
            </div>
            <div className="mt-3.5 flex items-center gap-4 border-t border-white/[0.05] pt-3 text-[11px] text-slate-500">
              <span>
                <span className="font-mono text-rose-300">+20</span> new critical paths
              </span>
              <span>
                <span className="font-mono text-emerald-300">−1</span> cycle resolved
              </span>
              <span className="ml-auto font-mono">BFS · 4 hops</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
