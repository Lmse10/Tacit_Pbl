import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AnimatedOrb } from '../components/chatbot/AnimatedOrb';
import { AmbientBackground } from '../components/layout/AmbientBackground';
import { useAuth } from '../context/AuthContext';

const ROTATING_MESSAGES = [
  'Preserve the knowledge that makes your business unique.',
  'Turn everyday decisions into lasting business intelligence.',
  'Keep critical experience accessible to the next generation.',
  'Ask questions. Discover insights. Make informed decisions.',
  'Your business expertise deserves to live beyond memory.',
];

export function LoginPage() {
  const { session, isConfigured, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [msgIndex, setMsgIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [isEntering, setIsEntering] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % ROTATING_MESSAGES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, []);

  if (session && !isEntering) {
    const from =
      (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ||
      '/dashboard';
    return <Navigate to={from} replace />;
  }

  const triggerEntrance = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      navigate('/dashboard', { replace: true });
      return;
    }
    setIsEntering(true);
    window.setTimeout(() => {
      navigate('/dashboard', { replace: true });
    }, 750);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
        triggerEntrance();
      } else {
        const result = await signUp(email.trim(), password);
        if (result.needsEmailConfirmation) {
          setNotice(
            'Registration successful. Please check your email to confirm your account before signing in.'
          );
        } else {
          triggerEntrance();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <AmbientBackground />
      {isEntering && (
        <div className="auth-transition-overlay" role="status" aria-live="polite">
          <div className="auth-transition-sweep" />
          <AnimatedOrb state="thinking" size="lg" />
          <span style={{ color: '#e2e8f0', fontSize: '0.95rem', fontWeight: 500, letterSpacing: '0.02em' }}>
            Entering TACIT Workspace...
          </span>
        </div>
      )}
      <div className={`auth-split-page ${isEntering ? 'entering' : ''}`}>
        {/* Left Brand Storytelling Panel */}
        <section className="auth-hero-panel" aria-label="About TACIT">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <AnimatedOrb state="idle" size="md" />
            <div>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#c4b5fd',
                }}
              >
                TACIT Intelligence Platform
              </span>
              <h2 className="auth-hero-heading">
                Your Business Knowledge. Never Lost.
              </h2>
            </div>
          </div>

          <p className="auth-hero-desc">
            TACIT captures the experience, decisions and expertise behind your business,
            transforming them into knowledge that remains accessible for generations.
          </p>

          <div className="auth-rotating-box" aria-live="polite">
            {ROTATING_MESSAGES[msgIndex]}
          </div>

          <div className="auth-floating-pills">
            <span className="auth-floating-pill">
              <Sparkles size={14} color="#c4b5fd" />
              AI knowledge assistant available
            </span>
            <span className="auth-floating-pill">
              <ShieldCheck size={14} color="#34d399" />
              Role-verified knowledge access
            </span>
            <span className="auth-floating-pill">
              <CheckCircle2 size={14} color="#38bdf8" />
              Structured decision preservation
            </span>
          </div>
        </section>

        {/* Right Authentication Card */}
        <section className="auth-glass-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <span className="sidebar-logo-badge">
              <Sparkles size={18} />
            </span>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#f8fafc' }}>
              TACIT
            </h1>
          </div>
          <p style={{ margin: '0 0 22px', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {mode === 'login' ? 'Welcome back — sign in to your workspace' : 'Create your TACIT account'}
          </p>

          {!isConfigured && (
            <div className="alert alert-warning" style={{ marginBottom: 20 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Supabase not configured:</strong> Copy{' '}
                <code>frontend/.env.example</code> to <code>frontend/.env</code> and set{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.
              </div>
            </div>
          )}

          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError(null);
                setNotice(null);
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError(null);
                setNotice(null);
              }}
            >
              Register
            </button>
          </div>

          {error && (
            <div className="alert alert-danger" style={{ marginBottom: 16 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="alert alert-success" style={{ marginBottom: 16 }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="auth-email">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                autoComplete="email"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="auth-password">
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  style={{ paddingRight: 40, width: '100%' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: 4,
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 16px', marginTop: 6 }}
              disabled={submitting || !isConfigured}
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
