import type { Request } from 'express';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { config } from './config.js';
import { HttpError, unauthorized } from './errors.js';

export interface AuthContext {
  user: User;
  token: string;
  /** Client acting AS the user: every query is subject to Row Level Security. */
  db: SupabaseClient;
}

/**
 * Resolves the caller from the `Authorization: Bearer <supabase access token>` header.
 * The token is verified by Supabase Auth (not just decoded), then a per-request client is
 * created with that token so Postgres RLS enforces ownership. The service-role key is never used.
 */
export async function authenticate(req: Request): Promise<AuthContext> {
  const url = config.supabaseUrl;
  const anon = config.supabaseAnonKey;
  if (!url || !anon) {
    throw new HttpError(503, 'Supabase is not configured on the server (SUPABASE_URL / SUPABASE_ANON_KEY).');
  }
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw unauthorized();

  const db = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error && (!error.status || error.status >= 500 || error.status === 429)) {
    throw new HttpError(503, 'Session verification is temporarily unavailable. Please retry.');
  }
  if (error || !data.user) throw unauthorized('Session expired or invalid. Please sign in again.');
  return { user: data.user, token, db };
}
