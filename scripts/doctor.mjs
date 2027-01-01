#!/usr/bin/env node
/**
 * First-run environment check:  npm run doctor
 * Validates .env, reaches Supabase, validates the Gemini key and confirms the configured models exist.
 */
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';

// Same precedence as Vite: .env.local overrides .env
loadEnv({ path: ['.env.local', '.env'], quiet: true });
if (!existsSync('.env.local') && !existsSync('.env')) {
  console.log('\nNo .env.local or .env file found. Run:  cp .env.example .env.local   then fill in the values.\n');
}

const out = [];
const ok = (m) => out.push(`  ✓ ${m}`);
const bad = (m) => out.push(`  ✗ ${m}`);
let failed = false;
const fail = (m) => { failed = true; bad(m); };
const get = (...names) => names.map((n) => process.env[n]?.trim()).find(Boolean);

const url = get('VITE_SUPABASE_URL', 'SUPABASE_URL');
const anon = get('VITE_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY');
const viteUrl = get('VITE_SUPABASE_URL');
const viteAnon = get('VITE_SUPABASE_ANON_KEY');
const gem = get('GEMINI_API_KEY');

console.log('\nDocuMind environment check\n');

// ---- presence + format
if (!viteUrl) fail('VITE_SUPABASE_URL is missing (the browser needs it)'); else ok('VITE_SUPABASE_URL set');
if (!viteAnon) fail('VITE_SUPABASE_ANON_KEY is missing (the browser needs it)'); else ok('VITE_SUPABASE_ANON_KEY set');
if (!gem) fail('GEMINI_API_KEY is missing'); else ok('GEMINI_API_KEY set');
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(url)) fail(`Supabase URL looks wrong (expected https://<project-ref>.supabase.co)`);
if (anon && !/^eyJ|^sb_publishable_/.test(anon)) fail('Supabase anon key does not look like a JWT (eyJ…) or sb_publishable_… key');
if (anon && /service_role/.test(Buffer.from(anon.split('.')[1] || '', 'base64').toString())) fail('That is the SERVICE-ROLE key. Use the anon/public key instead; never expose the service-role key.');
if (get('VITE_GEMINI_API_KEY')) fail('VITE_GEMINI_API_KEY is set: that would ship your Gemini key to the browser. Remove it.');

const timeout = (ms) => AbortSignal.timeout(ms);

// ---- Supabase reachability
if (url && anon) {
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: anon }, signal: timeout(10000) });
    if (r.ok) {
      const s = await r.json();
      ok('Supabase reachable, anon key accepted');
      for (const [id,name] of Object.entries({email:'Email',google:'Google',apple:'Apple',azure:'Microsoft'})) {
        if (s.external?.[id]) ok(name + ' authentication enabled');
        else out.push('  ! ' + name + ' authentication disabled. See docs/AUTH.md.');
      }
      if (s.disable_signup) out.push('  ! Sign-ups are disabled in Supabase Auth; create users in the dashboard.');
      if (s.mailer_autoconfirm === false) out.push('  ! Email confirmation is ON: new users must click the emailed link before signing in.');
    } else fail(`Supabase answered ${r.status}. Check the URL and anon key belong to the same project.`);
  } catch (e) { fail(`Cannot reach Supabase: ${e.message}`); }
  try {
    for (const endpoint of ['analysis_runs?select=id','documents?select=record_id,content_sha256,revoked_at','evidence_runs?select=id','review_events?select=id']) {
      const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${endpoint}&limit=0`, { headers: {apikey: anon}, signal: timeout(10000) });
      if (!r.ok) {fail(`Schema check failed for ${endpoint.split('?')[0]} (HTTP ${r.status}). Verify migrations and grants.`);break;}
      ok(`Schema reachable — ${endpoint.split('?')[0]}`);
    }
  } catch (e) { fail(`Schema check failed: ${e.message}`); }
}

// ---- Gemini key + models
if (gem) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': gem }, signal: timeout(15000) });
    if (!r.ok) fail(`Gemini rejected the key (${r.status})`);
    else {
      ok('Gemini key accepted');
      const models = (await r.json()).models || [];
      const names = new Set(models.map((m) => m.name.replace(/^models\//, '')));
      const text = get('GEMINI_TEXT_MODEL') || 'gemini-3.5-flash-lite';
      const emb = get('GEMINI_EMBEDDING_MODEL') || 'gemini-embedding-001';
      if (names.has(text)) ok(`Text model available: ${text}`);
      else {
        const alt = [...names].filter((n) => /^gemini-[\d.]+-flash/.test(n)).slice(-4);
        fail(`Text model "${text}" is not available to your key. Set GEMINI_TEXT_MODEL to one of: ${alt.join(', ') || '(none listed)'}`);
      }
      if (names.has(emb)) ok(`Embedding model available: ${emb}`);
      else fail(`Embedding model "${emb}" is not available. Set GEMINI_EMBEDDING_MODEL (it must support embedContent; DocuMind requests 768-d vectors).`);
    }
  } catch (e) { fail(`Cannot reach Gemini: ${e.message}`); }
}

console.log(out.join('\n'));
console.log(failed ? '\nFix the ✗ items above, then run `npm run doctor` again.\n' : '\nCore services passed. Review any disabled authentication providers above. Start with `npm run dev`, then use Settings → Connection test inside the app.\n');
process.exit(failed ? 1 : 0);
