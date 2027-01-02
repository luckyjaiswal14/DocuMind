import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  recovery: boolean;
  finishRecovery: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  /** Resolves true when a session exists immediately, false when email confirmation is required. */
  signUp: (email: string, password: string, name?: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [recovery, setRecovery] = useState(
    () =>
      typeof location !== 'undefined' &&
      new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery',
  );
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    // Supabase emits INITIAL_SESSION after restoring storage. A parallel read
    // could overwrite a newer sign-in, especially after a StrictMode remount.
    let revision = 0;
    let active = true;
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      revision++;
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setRecovery(false);
      setSession(next);
      setLoading(false);
    });

    // Reconcile a suspended tab if it missed another tab's auth event.
    const reconcile = async () => {
      const before = ++revision;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active || before !== revision || error) return;
        setSession(data.session);
        if (!data.session) setRecovery(false);
      } catch {
        // A transient failure is not a sign-out. The API verifies every request.
      }
    };
    window.addEventListener('focus', reconcile);
    // Initial navigation already restores the session through INITIAL_SESSION.
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) void reconcile(); };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      active = false;
      window.removeEventListener('focus', reconcile);
      window.removeEventListener('pageshow', onPageShow);
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email: string, password: string, name?: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: name ? { full_name: name } : undefined, emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    return Boolean(data.session);
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      recovery,
      finishRecovery: () => setRecovery(false),
      user: session?.user ?? null,
      session,
      loading,
      signIn,
      signUp,
      signOut,
    }),
    [recovery, session, loading, signIn, signUp, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
