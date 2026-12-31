import React, { useState } from 'react';
import { motion } from 'motion/react';
import { FileSearch, Loader2, ShieldCheck, Quote } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';

export const AuthScreen: React.FC = () => {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'signin') {
        await signIn(email.trim(), password);
      } else {
        const hasSession = await signUp(email.trim(), password, name.trim() || undefined);
        if (!hasSession) setNotice('Check your inbox to confirm your email, then sign in.');
      }
    } catch (err: any) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const input =
    'w-full rounded-lg bg-raised-2 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-accent transition-colors';

  return (
    <div className="min-h-full grid lg:grid-cols-2 bg-ink text-white">
      <div className="hidden lg:flex flex-col justify-between p-12 border-r border-white/10 bg-surface">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center">
            <FileSearch className="w-4.5 h-4.5 text-black" />
          </div>
          <span className="font-display text-2xl tracking-wide">DOCUMIND</span>
        </div>
        <div className="max-w-md space-y-6">
          <h1 className="text-4xl font-semibold tracking-tight leading-tight">Your documents. Understood.</h1>
          <p className="text-muted leading-relaxed">
            Upload PDFs, Word files and notes. Ask questions and get answers that point to the exact page they came from.
          </p>
          <ul className="space-y-3 text-sm text-white/70">
            <li className="flex gap-3"><Quote className="w-4 h-4 mt-0.5 text-accent shrink-0" /> Every claim links to a source passage you can open and read.</li>
            <li className="flex gap-3"><ShieldCheck className="w-4 h-4 mt-0.5 text-accent shrink-0" /> Your files are private to your account, enforced by the database.</li>
          </ul>
        </div>
        <p className="text-xs text-white/30">Answers are verified heuristically and can still be wrong. Check important claims against the source.</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <motion.form
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          onSubmit={submit}
          className="w-full max-w-sm space-y-5"
        >
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="text-sm text-muted mt-1">{mode === 'signin' ? 'Sign in to your workspace.' : 'Start organising and questioning your documents.'}</p>
          </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs text-muted mb-1.5" htmlFor="name">Name (optional)</label>
              <input id="name" className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
          )}
          <div>
            <label className="block text-xs text-muted mb-1.5" htmlFor="email">Email</label>
            <input id="email" type="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1.5" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              className={input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            />
            {mode === 'signup' && <p className="text-[11px] text-white/40 mt-1.5">At least 8 characters.</p>}
          </div>

          {error && <div role="alert" className="text-sm text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">{error}</div>}
          {notice && <div role="status" className="text-sm text-success bg-success/10 border border-success/30 rounded-lg px-3 py-2">{notice}</div>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-accent hover:bg-accent-strong disabled:opacity-60 text-black font-semibold text-sm py-2.5 flex items-center justify-center gap-2 transition-colors"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>

          <p className="text-sm text-muted text-center">
            {mode === 'signin' ? 'New to DocuMind?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="text-accent hover:underline"
              onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(null); setNotice(null); }}
            >
              {mode === 'signin' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </motion.form>
      </div>
    </div>
  );
};

export const ConfigMissingScreen: React.FC = () => (
  <div className="min-h-full flex items-center justify-center bg-ink text-white p-6">
    <div className="max-w-lg space-y-4 rounded-2xl border border-white/10 bg-raised p-8">
      <h1 className="text-xl font-semibold">Supabase is not configured</h1>
      <p className="text-sm text-muted leading-relaxed">
        DocuMind needs a Supabase project for sign-in, storage and search. Set <code className="font-mono text-accent">VITE_SUPABASE_URL</code> and{' '}
        <code className="font-mono text-accent">VITE_SUPABASE_ANON_KEY</code> (and the server-side <code className="font-mono text-accent">SUPABASE_URL</code>,{' '}
        <code className="font-mono text-accent">SUPABASE_ANON_KEY</code>, <code className="font-mono text-accent">GEMINI_API_KEY</code>), then rebuild.
      </p>
      <p className="text-sm text-muted">See <code className="font-mono">.env.example</code> and <code className="font-mono">docs/DEPLOYMENT.md</code>.</p>
    </div>
  </div>
);
