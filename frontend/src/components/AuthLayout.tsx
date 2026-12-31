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
    <div className="flex min-h-screen bg-canvas">
      <div className="flex w-full flex-col border-line bg-paper lg:w-[48%] lg:border-r xl:w-[46%]">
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

      <aside className="dot-grid relative hidden overflow-hidden border-l border-line lg:flex lg:w-[52%] lg:flex-col lg:justify-between xl:w-[54%]">
        <div className="flex items-center justify-between border-b border-line bg-canvas/80 px-10 py-5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-400 backdrop-blur xl:px-12">
          <span>Continuous access control</span>
          <span className="text-ink-500">Field proof / 001</span>
        </div>

        <div className="mx-auto w-full max-w-[520px] px-10 py-12 xl:px-12">
          <div className="inline-flex items-center gap-2 rounded border border-line bg-paper/90 px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-500">
            <span className="h-1.5 w-1.5 rounded-full bg-critical" aria-hidden="true" />
            Deterministic graph analysis
          </div>
          <h2 className="mt-4 text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-ink-950 xl:text-[40px]">
            Access graphs fail quietly.
            <br />
            <span className="text-ink-500">The proof shouldn’t.</span>
          </h2>
          <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-ink-500">
            RBAC Graph Auditor turns raw IAM exports into reproducible proofs of who can reach what —
            and what changes when a single edge moves.
          </p>

          <div className="mt-9 border-t border-line">
            {PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 border-b border-line py-3.5"
              >
                <span className="font-mono text-[10px] leading-5 text-ink-400">{pillar.index}</span>
                <div>
                  <div className="text-[13px] font-medium text-ink-900">{pillar.title}</div>
                  <div className="mt-1 text-[12px] leading-relaxed text-ink-500">{pillar.copy}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="relative mt-8 overflow-hidden rounded-md border border-line bg-paper/95 p-4 shadow-none">
            <span
              className="absolute inset-y-0 left-0 w-[3px] bg-critical"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between gap-3 pl-1">
              <span className="truncate font-mono text-[10px] text-ink-400">
                prod-2026-12-27 (post-change)
              </span>
              <span className="inline-flex shrink-0 items-center rounded border border-critical/40 bg-critical/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase leading-none tracking-[0.1em] text-critical">
                Critical
              </span>
            </div>
            <div className="mt-2.5 pl-1 text-[13.5px] font-medium leading-snug text-ink-950">
              Privilege escalation: Tom Becker → Release Deployer
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 pl-1 font-mono text-[10px] text-ink-500">
              {PROOF_CHAIN.map((step, index) => (
                <span key={step} className="inline-flex items-center gap-1.5">
                  {index > 0 ? (
                    <span className="text-ink-400" aria-hidden="true">
                      →
                    </span>
                  ) : null}
                  <span
                    className={
                      index === PROOF_CHAIN.length - 1
                        ? 'rounded-sm border border-critical/40 bg-critical/10 px-1.5 py-0.5 text-critical'
                        : 'rounded-sm border border-line bg-canvas px-1.5 py-0.5 text-ink-700'
                    }
                  >
                    {step}
                  </span>
                </span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 pl-1 font-mono text-[10px] text-ink-400">
              <span>
                <span className="font-semibold text-critical">+20</span> new critical paths
              </span>
              <span>
                <span className="font-semibold text-safe">−1</span> cycle resolved
              </span>
              <span className="ml-auto">BFS · 4 hops</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line bg-canvas/80 px-10 py-4 font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400 backdrop-blur xl:px-12">
          <span>Evidence-grade graph analysis</span>
          <span>0 LLM calls</span>
        </div>
      </aside>
    </div>
  );
}
