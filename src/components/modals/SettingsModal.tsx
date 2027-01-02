import { Appearance } from '../../Appearance';
import {supabase} from '../../lib/supabase';
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Loader2, LogOut, X, XCircle } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { api } from '../../services/api';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSignOut: () => void;
}

type Health = Awaited<ReturnType<typeof api.getHealth>> & { models?: { text: string; embedding: string }; llmVerification?: boolean };

const Row: React.FC<{ label: string; ok: boolean | undefined; detail?: string }> = ({ label, ok, detail }) => (
  <div className="flex items-center justify-between gap-3 py-2.5 border-b border-white/5 last:border-0">
    <span className="text-sm">{label}</span>
    <span className={`inline-flex items-center gap-1.5 text-xs ${ok ? 'text-success' : 'text-danger'}`}>
      {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
      {detail || (ok ? 'Configured' : 'Not configured')}
    </span>
  </div>
);

export const SettingsModal: React.FC<Props> = ({ isOpen, onClose, user, onSignOut }) => {
  const [profileResult,profileStatus]=useState('')
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState(false);
  const [diag, setDiag] = useState<Awaited<ReturnType<typeof api.runDiagnostics>> | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const runDiag = async () => {
    setDiagBusy(true);
    setDiagError(null);
    try {
      setDiag(await api.runDiagnostics());
    } catch (e: any) {
      setDiagError(e?.message || 'Could not run the test.');
    } finally {
      setDiagBusy(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setError(false);
    api.getHealth().then((h) => setHealth(h as Health)).catch(() => setError(true));
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label="Settings" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.15 }} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl border border-white/10 bg-surface shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h2 className="font-semibold">Account &amp; appearance</h2>
              <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-md text-muted hover:text-white hover:bg-white/10"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-6 max-h-[70vh] overflow-y-auto">
              <section>
                <h3 className="text-xs uppercase tracking-wider text-muted mb-2">Account</h3>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-raised px-4 py-3">
                  <div className="min-w-0"><div className="text-sm truncate">{user?.email}</div><div className="text-xs text-muted">Signed in</div></div>
                  <button onClick={onSignOut} className="inline-flex items-center gap-2 rounded-lg border border-white/15 hover:bg-white/5 text-sm px-3 py-1.5"><LogOut className="w-4 h-4" /> Sign out</button>
                </div>
              <label className="flex items-center gap-4 mt-4">Appearance <Appearance label="Account appearance" /></label>
              <label className="block mt-4">Workspace accent
                <select className="ml-4 bg-raised border border-white/10 rounded-md p-2" defaultValue={localStorage.getItem('accent')||'Teal'} onChange={e=>{
                  document.documentElement.dataset.accent=e.target.value;
                  localStorage.setItem('accent',e.target.value);
                  window.dispatchEvent(new Event('accent'));
                }}>{['Lilac','Teal','Copper','Emerald','Amber'].map(a=><option key={a}>{a}</option>)}</select>
              </label>
              <p className="text-sm text-muted mt-2">Make it yours. Your reading preferences follow you across workspaces.</p>
              <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={async e=>{
                e.preventDefault()
                const full_name=String(new FormData(e.currentTarget).get('name')||'').trim()
                if(!full_name)return
                const {error}=await supabase.auth.updateUser({data:{full_name}})
                profileStatus(error?.message||'Profile saved')
              }}><input aria-label="Display name" name="name" required maxLength={80} defaultValue={user?.user_metadata?.full_name||''} className="bg-raised rounded-md p-2" placeholder="Display name"/><button className="text-accent">Save name</button><span role="status">{profileResult}</span></form>
              </section>

              <section>
                <h3 className="text-xs uppercase tracking-wider text-muted mb-2">Service status</h3>
                {performance.getEntriesByName('dm-workspace', 'measure').map(entry => (
                  <p key={entry.startTime} className="text-xs text-muted mb-3">
                    Workspace data loaded in {(entry.duration / 1000).toFixed(2)} s after sign-in.
                  </p>
                ))}
                <div className="rounded-lg border border-white/10 bg-raised px-4">
                  {error && <p className="py-3 text-sm text-danger">Could not reach the API.</p>}
                  {health && (
                    <>
                      <Row label="Supabase (database, auth, storage)" ok={health.supabaseConfigured} />
                      <Row label="Gemini API key" ok={health.geminiConfigured} />
                      <Row label="Answer model" ok={!!health.models} detail={health.models?.text} />
                      <Row label="Embedding model" ok={!!health.models} detail={health.models ? `${health.models.embedding} · 768-dim` : undefined} />
                      <Row label="Model-based claim audit" ok={!!health.llmVerification} detail={health.llmVerification ? 'On' : 'Off (heuristic only)'} />
                    </>
                  )}
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs uppercase tracking-wider text-muted">Connection test</h3>
                  <button onClick={runDiag} disabled={diagBusy} className="inline-flex items-center gap-2 rounded-lg border border-white/15 hover:bg-white/5 disabled:opacity-50 text-xs px-3 py-1.5">
                    {diagBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Run test
                  </button>
                </div>
                <p className="text-xs text-muted mb-2">Checks the database migrations, storage bucket and both Gemini models with your real keys.</p>
                {diagError && <p className="text-sm text-danger" role="alert">{diagError}</p>}
                {diag && (
                  <div className="rounded-lg border border-white/10 bg-raised px-4">
                    {diag.checks.map((c) => (
                      <div key={c.name} className="py-2.5 border-b border-white/5 last:border-0">
                        <div className={`flex items-center gap-2 text-sm ${c.ok ? 'text-success' : 'text-danger'}`}>
                          {c.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />} {c.name}
                        </div>
                        <div className="text-xs text-muted mt-0.5 pl-6 break-words">{c.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <h3 className="text-xs uppercase tracking-wider text-muted mb-2">How answers are checked</h3>
                <ul className="text-sm text-white/70 space-y-1.5 list-disc pl-5 leading-relaxed">
                  <li>Strict answers explain the sources in everyday language. Open a numbered link to read the exact passage.</li>
                  <li>DocuMind checks passage locations and numeric values. A correct citation can still accompany a mistaken interpretation.</li>
                  <li>If a strict answer cannot be verified, try a more specific question or select another source.</li>
                  <li>Review submissions contain the original quotes. Relaxed mode can also include outside context.</li>
                </ul>
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
