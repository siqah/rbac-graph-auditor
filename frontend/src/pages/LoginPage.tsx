import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Notice, TextInput } from '../components/ui';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/utils';

export function LoginPage() {
  const { status, login, startDemo, demoEnabled } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromState = location.state as { from?: { pathname?: string; search?: string } } | null;
  const from = fromState?.from?.pathname
    ? `${fromState.from.pathname}${fromState.from.search ?? ''}`
    : '/app';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'authenticated') {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password to continue.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setDemoLoading(true);
    setError(null);
    try {
      await startDemo();
      navigate('/app', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="eyebrow">Welcome back</div>
      <h1 className="mt-2.5 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-ink-950">
        Sign in to the console
      </h1>
      <p className="mt-2.5 text-[13.5px] leading-relaxed text-ink-500">
        Inspect escalation paths, circular inheritance, blast radius and snapshot drift for your workspaces.
      </p>

      {error ? (
        <Notice tone="error" className="mt-5">
          {error}
        </Notice>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
            Email
          </label>
          <TextInput
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="block text-[12.5px] font-medium text-ink-800">
              Password
            </label>
          </div>
          <div className="relative">
            <TextInput
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="pr-16"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-2 top-1/2 h-7 -translate-y-1/2 rounded px-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-500 transition-colors hover:bg-mist hover:text-ink-950"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      {demoEnabled ? (
        <>
          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-400">or</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <Button
            variant="secondary"
            size="lg"
            loading={demoLoading}
            onClick={handleDemo}
            className="w-full"
          >
            {demoLoading ? 'Building demo workspace…' : 'Launch an instant demo workspace'}
          </Button>
          <p className="mt-2 text-center text-[11.5px] leading-relaxed text-ink-400">
            No signup needed — creates a private workspace with the 60-node enterprise dataset.
          </p>
        </>
      ) : null}

      <p className="mt-7 text-center text-[13px] text-ink-500">
        New to RBAC Graph Auditor?{' '}
        <Link
          to="/register"
          className="font-medium text-ink-950 underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink-950"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
