import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, Sparkles } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Notice, TextInput } from '../components/ui';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/utils';

export function LoginPage() {
  const { status, login, startDemo } = useAuth();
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
      <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-white">Sign in to the console</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        Inspect escalation paths, circular inheritance, blast radius and snapshot drift for your workspaces.
      </p>

      {error ? (
        <Notice tone="error" className="mt-5">
          {error}
        </Notice>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-[12.5px] font-medium text-slate-300">
            Email
          </label>
          <TextInput
            id="login-email"
            type="email"
            autoComplete="email"
            icon={Mail}
            placeholder="you@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="block text-[12.5px] font-medium text-slate-300">
              Password
            </label>
          </div>
          <div className="relative">
            <TextInput
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              icon={Lock}
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 transition hover:text-slate-200"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-white/[0.07]" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-600">or</span>
        <span className="h-px flex-1 bg-white/[0.07]" />
      </div>

      <Button
        variant="secondary"
        size="lg"
        icon={Sparkles}
        loading={demoLoading}
        onClick={handleDemo}
        className="w-full"
      >
        {demoLoading ? 'Building demo workspace…' : 'Launch an instant demo workspace'}
      </Button>
      <p className="mt-2 text-center text-[11.5px] text-slate-500">
        No signup needed — creates a private workspace with the 60-node enterprise dataset.
      </p>

      <p className="mt-7 text-center text-[13px] text-slate-400">
        New to RBAC Graph Auditor?{' '}
        <Link to="/register" className="font-medium text-accent-300 underline-offset-4 transition hover:text-accent-200 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
