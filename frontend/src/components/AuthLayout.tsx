import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';

const PILLARS = [
  {
    index: '01',
    title: 'Shortest escalation proof',
    copy: 'Breadth-first search from every identity returns the exact chain of edges — not a list of guesses.',
  },
  {
    index: '02',
    title: 'Circular inheritance',
    copy: 'Tarjan’s strongly connected components expose roles that assume each other before your evaluator loops.',
  },
  {
    index: '03',
    title: 'Drift with receipts',
    copy: 'Every new or resolved finding is tied to the added or removed edge on its proof path.',
  },
];

const PROOF_CHAIN = ['Tom Becker', 'QA', 'Release Deployer', 'Break-Glass'];

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-paper">
      <div className="flex w-full flex-col lg:w-[48%] xl:w-[46%]">
        <header className="flex items-center justify-between px-5 py-5 sm:px-10">
          <Link to="/" aria-label="RBAC Graph Auditor home" className="rounded">
            <Logo />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] text-ink-500 transition-colors hover:text-ink-950"
          >
            <span aria-hidden="true">←</span>
            Back to site
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center px-5 pb-12 pt-2 sm:px-10">
          <div className="w-full max-w-[430px]">{children}</div>
        </main>
        <footer className="px-6 pb-6 text-center font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-400 sm:px-10">
          Deterministic RBAC graph analysis · Java 21 · Spring Boot · PostgreSQL · React
        </footer>
      </div>

      <aside className="relative hidden overflow-hidden border-l border-ink-950 bg-ink-950 text-paper lg:flex lg:w-[52%] lg:flex-col lg:justify-between xl:w-[54%]">
        <div className="flex items-center justify-between border-b border-white/10 px-10 py-5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-400 xl:px-12">
          <span>Continuous access control</span>
          <span>Field ledger / 001</span>
        </div>

        <div className="mx-auto w-full max-w-[520px] px-10 py-12 xl:px-12">
          <h2 className="font-serif text-[38px] font-normal leading-[1.02] tracking-[-0.025em] text-paper xl:text-[46px]">
            Access graphs fail quietly.
            <br />
            <span className="italic text-ink-100">The proof shouldn’t.</span>
          </h2>
          <p className="mt-5 max-w-md text-[14px] leading-relaxed text-ink-300">
            RBAC Graph Auditor turns raw IAM exports into reproducible proofs of who can reach what — and what
            changes when a single edge moves.
          </p>

          <div className="mt-10 border-t border-white/10">
            {PILLARS.map((pillar) => (
              <div key={pillar.title} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 border-b border-white/10 py-4">
                <span className="font-mono text-[10px] leading-5 text-ink-400">{pillar.index}</span>
                <div>
                  <div className="text-[13.5px] font-medium text-paper">{pillar.title}</div>
                  <div className="mt-1 text-[12.5px] leading-relaxed text-ink-300">{pillar.copy}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 border border-white/15 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate font-mono text-[10px] text-ink-400">
                prod-2026-12-27 (post-change)
              </span>
              <span className="inline-flex shrink-0 items-center rounded-sm bg-paper px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase leading-none tracking-[0.1em] text-ink-950">
                Critical
              </span>
            </div>
            <div className="mt-2.5 text-[13.5px] font-medium leading-snug text-paper">
              Privilege escalation: Tom Becker → Release Deployer
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 font-mono text-[10px] text-ink-300">
              {PROOF_CHAIN.map((step, index) => (
                <span key={step} className="inline-flex items-center gap-1.5">
                  {index > 0 ? (
                    <span className="text-ink-500" aria-hidden="true">
                      →
                    </span>
                  ) : null}
                  <span
                    className={
                      index === PROOF_CHAIN.length - 1
                        ? 'rounded-sm border border-white/40 px-1.5 py-0.5 text-paper'
                        : 'rounded-sm border border-white/15 px-1.5 py-0.5'
                    }
                  >
                    {step}
                  </span>
                </span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 pt-3 font-mono text-[10px] text-ink-400">
              <span>
                <span className="font-semibold text-paper">+20</span> new critical paths
              </span>
              <span>
                <span className="font-semibold text-paper">−1</span> cycle resolved
              </span>
              <span className="ml-auto">BFS · 4 hops</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-10 py-4 font-mono text-[9px] uppercase tracking-[0.16em] text-ink-500 xl:px-12">
          <span>Evidence-grade graph analysis</span>
          <span>0 LLM calls</span>
        </div>
      </aside>
    </div>
  );
}
