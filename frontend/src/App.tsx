import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { LogoMark } from './components/Logo';
import { buttonClass } from './components/ui';
import { useAuth } from './lib/auth';
import { DriftPage } from './pages/DriftPage';
import { FindingsPage } from './pages/FindingsPage';
import { GraphExplorerPage } from './pages/GraphExplorerPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { RegisterPage } from './pages/RegisterPage';
import { SnapshotsPage } from './pages/SnapshotsPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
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
      <LogoMark className="h-11 w-11" />
      <div className="eyebrow mt-6">Error 404</div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">This path leads nowhere.</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
        Unlike a misconfigured role, this page genuinely does not exist. Head back to the overview or start from the
        landing page.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link to="/app" className={buttonClass('primary', 'md')}>
          <Compass className="h-4 w-4" aria-hidden="true" />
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
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
