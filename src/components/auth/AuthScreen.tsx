import { Appearance } from '../../Appearance';
import React, { useState } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabase';

const googleIcon = (
    <>
      <path fill="#4285F4" d="M23 12H12V16H18Q17 19 15 19L19 22Q24 19 23 12Z" />
      <path fill="#34A853" d="M19 22Q7 28 2 17L6 14Q9 21 15 19Z" />
      <path fill="#FBBC05" d="M2 17Q0 12 2 7L6 10V14Z" />
      <path fill="#EA4335" d="M2 7Q9 -4 20 4L17 7Q10 3 6 10Z" />
    </>
);

export function AuthScreen({ recovery = false, onReset }: { recovery?: boolean; onReset?: () => void }) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot' | 'reset'>(recovery ? 'reset' : 'signin');
  const [busy, setBusy] = useState(false);
  const [message, notify] = useState(() => {
    if (typeof window === 'undefined') return '';
    const failed = [location.search, location.hash].some((part) =>
      new URLSearchParams(part.slice(1)).has('error'),
    );
    return failed ? 'Sign-in was cancelled or the link expired. Try again.' : '';
  });
  const [email, setEmail] = useState('');
  const signup = mode === 'signup',
    forgot = mode === 'forgot',
    reset = mode === 'reset';
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    notify('');
    try {
      await action();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  const [googleEnabled, setGoogleEnabled] = useState(true);
  React.useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    // Discover providers without blocking email or adding a round trip on click.
    void fetch(new URL('/auth/v1/settings', import.meta.env.VITE_SUPABASE_URL), {
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY }, signal: controller.signal,
    }).then(async response => {
      if (response.ok) setGoogleEnabled((await response.json()).external?.google !== false);
    }).catch(() => { /* Supabase can still handle direct OAuth redirects. */ })
      .finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); controller.abort(); };
  }, []);
  async function signInWithGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + '/' },
    });
    if (error) throw error;
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const password = String(fields.get('password') || '');
    if (reset && password !== fields.get('confirmPassword')) {
      notify('Passwords do not match. Please check both fields.');
      return;
    }
    void perform(async () => {
      if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: location.origin + '/',
        });
        if (error) throw error;
        notify('Check your email for a password reset link.');
      } else if (reset) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        onReset?.();
      } else if (signup) {
        if (!(await signUp(email.trim(), password)))
          notify('Check your email to confirm your account, then sign in.');
      } else await signIn(email.trim(), password);
    });
  }
  return (
    <main className="gate">
      <section className="cover">
        <div className="wordmark">
          <img src="/favicon.svg" alt="" width="32" />
          DocuMind
        </div>
        <div>
          <p>From question to proof.</p>
          <h2>
            Ask a question.
            <br />
            Go straight to
            <br />
            <em>the source.</em>
          </h2>
        </div>
      </section>
      <section className="access">
        <form onSubmit={submit} aria-busy={busy}>
          <div className="access-mode"><Appearance /></div>
          <h1>
            {forgot
              ? 'Reset your password'
              : reset
                ? 'Choose a password'
                : signup
                  ? 'Create your account'
                  : 'Welcome back'}
          </h1>
          <p>
            {forgot
              ? 'Enter your email to get a reset link.'
              : reset
                ? 'Set a new password to continue.'
                : signup
                  ? 'Choose how you’d like to get started.'
                  : 'Sign in to pick up where you left off.'}
          </p>
          <fieldset disabled={busy}>
            {!forgot && !reset && (
              <>
                <button
                  type="button"
                  className="provider"
                  disabled={!googleEnabled}
                  onClick={() => perform(signInWithGoogle)}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24">{googleIcon}</svg>
                  Continue with Google
                  {!googleEnabled && <small>Unavailable</small>}
                </button>
                <div className="email-divider">OR USE EMAIL</div>
              </>
            )}
            {!reset && (
              <>
                <label htmlFor="email">Email address</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="name@company.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </>
            )}
            {!forgot && (
              <>
                <div className="flex justify-between">
                  <label htmlFor="password">Password</label>
                  {!signup && !reset && (
                    <button
                      type="button"
                      onClick={() => {
                        notify('');
                        setMode('forgot');
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  key={mode}
                  id="password"
                  name="password"
                  type="password"
                  minLength={signup || reset ? 6 : 1}
                  placeholder={signup || reset ? 'Create a password' : '••••••••••'}
                  autoComplete={signup || reset ? 'new-password' : 'current-password'}
                  required
                />
              </>
            )}
            {reset && (
              <>
                <label htmlFor="confirmPassword">Confirm new password</label>
                <input id="confirmPassword" name="confirmPassword" type="password"
                  autoComplete="new-password" required />
              </>
            )}
            <button type="submit" className="solid">
              {busy
                ? 'Please wait…'
                : forgot
                  ? 'Send reset link'
                  : reset
                    ? 'Save password'
                    : signup
                      ? 'Sign up with email'
                      : 'Sign in with email'}
            </button>
            {message && <p role="status">{message}</p>}
            {reset && (
              <div className="switch">
                <button type="button" onClick={() => perform(async () => {
                  const { error } = await supabase.auth.signOut({ scope: 'local' });
                  if (error) throw error;
                })}>Cancel reset and sign out</button>
              </div>
            )}
            {!reset && (
              <div className="switch">
                {forgot ? '' : signup ? 'Already have an account?' : 'New to DocuMind?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    notify('');
                    setMode(mode === 'signin' ? 'signup' : 'signin');
                  }}
                >
                  {mode === 'signin' ? 'Create account' : 'Sign in'}
                </button>
              </div>
            )}
          </fieldset>
        </form>
      </section>
    </main>
  );
}
export const ConfigMissingScreen: React.FC = () => (
  <div className="min-h-full flex items-center justify-center bg-ink text-white p-6">
    <div className="max-w-lg space-y-4 rounded-2xl border border-white/10 bg-raised p-8">
      <h1 className="text-xl font-semibold">Supabase is not configured</h1>
      <p className="text-sm text-muted leading-relaxed">
        DocuMind needs a Supabase project for sign-in, storage and search. Set{' '}
        <code className="font-mono text-accent">VITE_SUPABASE_URL</code> and{' '}
        <code className="font-mono text-accent">VITE_SUPABASE_ANON_KEY</code> and server-side{' '}
        <code className="font-mono text-accent">GEMINI_API_KEY</code>, then rebuild.
      </p>
      <p className="text-sm text-muted">
        See <code className="font-mono">.env.example</code> and{' '}
        <code className="font-mono">docs/DEPLOYMENT.md</code>.
      </p>
    </div>
  </div>
);
