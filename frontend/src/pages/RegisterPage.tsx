import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Notice, TextInput } from '../components/ui';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/utils';

export function RegisterPage() {
  const { status, register, startDemo, demoEnabled } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'authenticated') {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    const trimmedWorkspace = workspaceName.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!trimmedWorkspace) {
      setError('Give your workspace a name — it can be your team or company.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await register({
        email: trimmedEmail,
        password,
        displayName: displayName.trim() || undefined,
        workspaceName: trimmedWorkspace,
      });
      navigate('/app', { replace: true });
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
      <div className="eyebrow">Create your workspace</div>
      <h1 className="mt-2.5 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-ink-950">
        Start auditing access graphs
      </h1>
      <p className="mt-2.5 text-[13.5px] leading-relaxed text-ink-500">
        {demoEnabled
          ? 'Your workspace is private to your account. Upload JSON or CSV IAM exports, or seed the enterprise demo in one click once you’re in.'
          : 'Your workspace is private to your account. Upload JSON or CSV IAM exports to analyze them immediately.'}
      </p>

      {error ? (
        <Notice tone="error" className="mt-5">
          {error}
        </Notice>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="register-name" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
              Display name <span className="font-normal text-ink-400">(optional)</span>
            </label>
            <TextInput
              id="register-name"
              type="text"
              autoComplete="name"
              placeholder="Alex Rivera"
              maxLength={120}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="register-workspace" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
              Workspace name
            </label>
            <TextInput
              id="register-workspace"
              type="text"
              autoComplete="organization"
              placeholder="Acme Cloud IAM"
              maxLength={120}
              value={workspaceName}
              onChange={(event) => setWorkspaceName(event.target.value)}
              required
            />
          </div>
        </div>
        <div>
          <label htmlFor="register-email" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
            Work email
          </label>
          <TextInput
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="register-password" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
            Password
          </label>
          <div className="relative">
            <TextInput
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              maxLength={100}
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
          <p className="mt-1.5 text-[11.5px] text-ink-400">Use 8–100 characters. Stored as a BCrypt hash.</p>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Creating workspace…' : 'Create account'}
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
            {demoLoading ? 'Building demo workspace…' : 'Skip signup — launch the demo'}
          </Button>
        </>
      ) : null}

      <p className="mt-7 text-center text-[13px] text-ink-500">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-medium text-ink-950 underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink-950"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
