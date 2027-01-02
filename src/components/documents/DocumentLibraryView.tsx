import { indexingMessage } from '../../lib/indexing';
import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Download, Eye, FileText, Lightbulb, MessageSquare, RotateCw, ScanText, Search, Sparkles, Trash2, Upload, HelpCircle } from 'lucide-react';
import { api } from '../../services/api';
import type { DocumentItem, Workspace } from '../../types';
import { formatBytes, formatDate } from '../../lib/utils';
import { StatusBadge } from '../ui/StatusBadge';

interface Props {
  copyTargets?: Workspace[];
  onCopied?: () => void;
  onVersions?:()=>void;
  canManage?:boolean;
  title: string;
  description: string;
  documents: DocumentItem[];
  /** Newest activity first and capped to `limit` (used by "Recent documents"). */
  recent?: boolean;
  limit?: number;
  onUpload: () => void;
  onOpen: (doc: DocumentItem) => void;
  onChat: (doc: DocumentItem) => void;
  onDelete: (id: string) => void;
  onRetry: (doc: DocumentItem) => void;
  onDownload: (doc: DocumentItem) => void;
  onSummarize: (doc: DocumentItem) => void;
  onInsights: (doc: DocumentItem) => void;
  onQuiz: (doc: DocumentItem) => void;
  onExtract: (doc: DocumentItem) => void;
}

export const DocumentLibraryView: React.FC<Props> = (p) => {
  const [order, sort] = useState('Last updated');
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState<'all' | 'ready' | 'processing' | 'failed'>('all');
  const [confirm, setConfirm] = useState<string | null>(null);

  const [copyId, chooseCopy] = useState('');
  const [copying, setCopying] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');

  async function copySource(doc: DocumentItem, destination: string) {
    const target = p.copyTargets?.find(w => w.id === destination);
    if (!target || copying || !p.canManage || target.id === doc.workspace_id) return;
    setCopying(true);
    setCopyStatus('Copying and indexing…');
    try {
      const url = await api.getDocumentDownloadUrl(doc.id);
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Source unavailable. Refresh and try again.');
      const bytes = await response.arrayBuffer();
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
      if (!doc.content_sha256 || hex !== doc.content_sha256) throw new Error('Source verification failed.');
      const file = new File([bytes], 'Copy of ' + doc.name.slice(-192));
      const result = await api.uploadDocument(file, target.id);
      p.onCopied?.();
      setCopyStatus(result.processing_status === 'ready'
        ? 'Copy ready in ' + target.name + '.'
        : 'Check indexing in ' + target.name + '.');
    } catch (error) {
      setCopyStatus(error instanceof Error ? error.message : 'Copy failed. Check the destination before retrying.');
    } finally {
      setCopying(false);
    }
  }

  const docs = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = p.documents.filter((d) => {
      if (needle && !d.name.toLowerCase().includes(needle)) return false;
      if (type !== 'all' && d.file_type !== type) return false;
      if (status === 'ready') return d.processing_status === 'ready';
      if (status === 'failed') return d.processing_status === 'failed';
      if (status === 'processing') return d.processing_status !== 'ready' && d.processing_status !== 'failed';
      return true;
    });
    if (p.recent) list = [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, p.limit ?? 12);
    if (!p.recent) list.sort((a,b) => order === 'Name' ? a.name.localeCompare(b.name) :
      order === 'Effective date' ? (b.effective_on || '').localeCompare(a.effective_on || '') :
      order === 'Version' ? (b.revision || 0) - (a.revision || 0) : b.updated_at.localeCompare(a.updated_at));
    return list;
  }, [p.documents, p.recent, p.limit, q, type, status, order]);

  const chip = (active: boolean) =>
    `px-3 py-1 rounded-full text-xs border transition-colors ${active ? 'bg-white text-black border-white' : 'border-white/15 text-white/60 hover:text-white hover:border-white/30'}`;

  return (
    <div className="dm-library flex-1 overflow-y-auto">
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="max-w-6xl mx-auto p-5 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            {p.onVersions&&<button className="text-accent text-xs mb-2" onClick={p.onVersions}>Version history →</button>}
            <h1 className="text-2xl font-semibold tracking-tight">{p.title}</h1>
            <p className="text-sm text-muted mt-1">{p.description}</p>
          </div>
          {p.canManage!==false&&<button onClick={p.onUpload} className="self-start flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-strong text-black text-sm font-medium px-4 py-2">
            <Upload className="w-4 h-4" /> Upload
          </button>}
        </div>

        {!p.recent && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name" aria-label="Filter documents by name" className="w-full bg-raised border border-white/10 rounded-lg pl-9 pr-3 py-2 text-sm placeholder-white/30 focus:outline-none focus:border-accent" />
            </div>
            <select className="appearance" aria-label="Sort documents" value={order} onChange={e=>sort(e.target.value)}>
              {['Last updated','Name','Effective date','Version'].map(label=><option key={label}>{label}</option>)}
            </select>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status filter">
              {(['all', 'ready', 'processing', 'failed'] as const).map((s) => (
                <button key={s} onClick={() => setStatus(s)} className={chip(status === s)} aria-pressed={status === s}>{s}</button>
              ))}
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Type filter">
              {['all', ...new Set(p.documents.map(d=>d.file_type))].map((t) => (
                <button key={t} onClick={() => setType(t)} className={chip(type === t)} aria-pressed={type === t}>{t}</button>
              ))}
            </div>
          </div>
        )}

        {docs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-raised/50 p-12 text-center">
            <FileText className="w-8 h-8 mx-auto text-white/25" />
            <h2 className="mt-3 font-medium">{p.documents.length === 0 ? 'No documents in this workspace' : 'No documents match your filters'}</h2>
            <p className="text-sm text-muted mt-1">{p.documents.length === 0 ? 'The admin can add a searchable PDF or UTF-8 TXT.' : 'Try clearing a filter.'}</p>
            {p.canManage!==false && p.documents.length === 0 && (
              <button onClick={p.onUpload} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-strong text-black text-sm font-medium px-4 py-2"><Upload className="w-4 h-4" /> Upload a document</button>
            )}
          </div>
        ) : (
          <ul className="dm-rows">
            {docs.map((d) => {
              const ready = d.processing_status === 'ready';
              return (
                <li key={d.id} className="rounded-xl border border-white/10 bg-raised hover:border-white/20 transition-colors p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-[10px] font-mono uppercase text-accent shrink-0">{d.file_type}</span>
                    <div className="flex-1 min-w-0">
                      <button onClick={() => ready && p.onOpen(d)} disabled={!ready} className="block max-w-full text-left text-sm font-medium truncate hover:text-accent disabled:hover:text-white" title={d.name}>{d.name}</button>
                      <div className="text-xs text-muted mt-0.5">
                        {formatBytes(d.file_size)} · {d.page_count || '–'} {d.page_count === 1 ? 'page' : 'pages'} · {d.word_count.toLocaleString()} words
                      </div>
                      <div className="text-xs text-muted">{d.workspace_name ? `${d.workspace_name} · ` : ''}Updated {formatDate(d.updated_at)}</div>
                    </div>
                    <div className="dm-version"><b>{d.revision ? 'v'+d.revision : 'Unversioned'}</b>
                      <small>{d.effective_on ? 'Effective '+d.effective_on : 'No effective date'}{d.ends_on && ' · Ends '+d.ends_on}</small>
                    </div>
                    <StatusBadge doc={d} />
                  </div>

                  {d.processing_status === 'embedding' && d.retry_at && (
                    <p className="text-xs text-muted">Indexing paused for Gemini’s rate limit. Resumes at {new Date(d.retry_at).toLocaleTimeString()}.</p>
                  )}
                  {d.processing_status === 'failed' && (
                    <div className="text-xs text-danger bg-danger/10 border border-danger/25 rounded-lg px-3 py-2 flex items-start gap-2">
                      <span className="flex-1">{indexingMessage(d.processing_error)}</span>
                      <button onClick={() => p.onRetry(d)} className="inline-flex items-center gap-1 text-accent hover:underline shrink-0"><RotateCw className="w-3 h-3" /> Retry</button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <button disabled={!ready} onClick={() => p.onChat(d)} className="inline-flex items-center gap-1.5 rounded-md bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-40 px-2.5 py-1.5"><MessageSquare className="w-3.5 h-3.5" /> Ask</button>
                    <button disabled={!ready} onClick={() => p.onOpen(d)} className="inline-flex items-center gap-1.5 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-40 px-2.5 py-1.5"><Eye className="w-3.5 h-3.5" /> Read</button>
                    <button disabled={!ready} onClick={() => p.onSummarize(d)} className="inline-flex items-center gap-1.5 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-40 px-2.5 py-1.5"><Sparkles className="w-3.5 h-3.5" /> Summary</button>
                    <button disabled={!ready} onClick={() => p.onInsights(d)} className="inline-flex items-center gap-1.5 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-40 px-2.5 py-1.5"><Lightbulb className="w-3.5 h-3.5" /> Insights</button>
                    <button disabled={!ready} onClick={() => p.onExtract(d)} className="inline-flex items-center gap-1.5 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-40 px-2.5 py-1.5"><ScanText className="w-3.5 h-3.5" /> Entities</button>
                    <button disabled={!ready} onClick={() => p.onQuiz(d)} className="inline-flex items-center gap-1.5 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-40 px-2.5 py-1.5"><HelpCircle className="w-3.5 h-3.5" /> Quiz</button>
                    <span className="flex-1" />
                    {ready && p.canManage && d.content_sha256 && !!p.copyTargets?.length &&
                      <button className="text-accent px-2" disabled={copying} onClick={() => {
                        chooseCopy(d.id);
                        setCopyStatus('');
                      }}>Copy to workspace</button>}
                    <button onClick={() => p.onDownload(d)} title="Download original" aria-label={`Download ${d.name}`} className="p-1.5 rounded-md text-muted hover:text-white hover:bg-white/10"><Download className="w-4 h-4" /></button>
                    {p.canManage!==false && (confirm === d.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button onClick={() => { p.onDelete(d.id); setConfirm(null); }} className="px-2 py-1 rounded bg-danger text-black font-medium">Delete</button>
                        <button onClick={() => setConfirm(null)} className="px-2 py-1 rounded bg-white/10">Cancel</button>
                      </span>
                    ) : (
                      <button onClick={() => setConfirm(d.id)} title="Delete" aria-label={`Delete ${d.name}`} className="p-1.5 rounded-md text-muted hover:text-danger hover:bg-white/10"><Trash2 className="w-4 h-4" /></button>
                    ))}
                  </div>
                  {copyId === d.id && p.canManage && (
                    <form className="space-y-2 text-sm" onSubmit={event => {
                      event.preventDefault();
                      void copySource(d, String(new FormData(event.currentTarget).get('destination')));
                    }}>
                      <p>Members of the destination workspace can read this independent copy. Revoking either version leaves the other intact.</p>
                      <select required name="destination" aria-label="Destination workspace" defaultValue="" disabled={copying} className="bg-surface border p-2 rounded">
                        <option value="" disabled>Choose a workspace</option>
                        {p.copyTargets?.map(w => <option key={w.id} value={w.id}>{w.name} · {w.id.slice(0, 6)}</option>)}
                      </select>
                      <button className="ml-2 text-accent" disabled={copying || copyStatus.startsWith('Copy ready')}>Create copy</button>
                      <button className="ml-2" type="button" disabled={copying} onClick={() => chooseCopy('')}>Close</button>
                      <p role="status">{copyStatus}</p>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </motion.div>
    </div>
  );
};
