import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { LogoMark } from './components/Logo';
import { buttonClass } from './components/ui';
import { useAuth } from './lib/auth';
import { AuditPage } from './pages/AuditPage';
import { ConnectorsPage } from './pages/ConnectorsPage';
import { DriftPage } from './pages/DriftPage';
import { EvidencePage } from './pages/EvidencePage';
import { FindingsPage } from './pages/FindingsPage';
import { GraphExplorerPage } from './pages/GraphExplorerPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { RegisterPage } from './pages/RegisterPage';
import { SnapshotsPage } from './pages/SnapshotsPage';
import { TeamPage } from './pages/TeamPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">
          Restoring session…
        </span>
      </div>
    );
  }
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children}</>;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <LogoMark className="h-9 w-9" />
      <div className="eyebrow mt-6">Error 404</div>
      <h1 className="mt-3 text-[34px] font-semibold leading-tight tracking-[-0.03em] text-ink-950 sm:text-[40px]">
        This path leads nowhere.
      </h1>
      <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-ink-500">
        Unlike a misconfigured role, this page genuinely does not exist. Head back to the overview or start from the
        landing page.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link to="/app" className={buttonClass('primary', 'md')}>
          Open console
        </Link>
        <Link to="/" className={buttonClass('secondary', 'md')}>
          Back to landing page
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/app" element={<OverviewPage />} />
          <Route path="/app/graph" element={<GraphExplorerPage />} />
          <Route path="/app/findings" element={<FindingsPage />} />
          <Route path="/app/drift" element={<DriftPage />} />
          <Route path="/app/snapshots" element={<SnapshotsPage />} />
          <Route path="/app/connectors" element={<ConnectorsPage />} />
          <Route path="/app/evidence" element={<EvidencePage />} />
          <Route path="/app/audit" element={<AuditPage />} />
          <Route path="/app/team" element={<TeamPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
