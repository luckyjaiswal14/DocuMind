import React, { useEffect, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { DocumentItem, SearchHit, Workspace } from '../../types';
import { api } from '../../services/api';

interface Props {
  workspace: Workspace | null;
  documents: DocumentItem[];
  initialQuery: string;
  onOpenResult: (doc: DocumentItem, page: number, snippet: string) => void;
}

/** Passage-level hybrid search (vector + keyword) with no LLM call: fast, cheap, and verifiable. */
export const SearchView: React.FC<Props> = ({ workspace, documents, initialQuery, onOpenResult }) => {
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (query: string) => {
    if (!workspace || query.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      setHits(await api.search(workspace.id, query.trim()));
    } catch (e: any) {
      setError(e?.message || 'Search failed.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setQ(initialQuery);
    if (initialQuery) run(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, workspace?.id]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto p-5 md:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Search</h1>
          <p className="text-sm text-muted mt-1">Find passages across {workspace?.name || 'your workspace'} by meaning and by keyword.</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); run(q); }} className="relative" role="search">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="What are you looking for?" aria-label="Search query" className="w-full bg-raised border border-white/10 rounded-xl pl-10 pr-24 py-3 text-sm placeholder-white/30 focus:outline-none focus:border-accent" />
          <button type="submit" disabled={busy || q.trim().length < 2} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-accent text-black text-sm font-medium px-3 py-1.5 disabled:opacity-40">Search</button>
        </form>

        {busy && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="w-4 h-4 animate-spin" /> Searching…</div>}
        {error && <div role="alert" className="text-sm text-danger">{error}</div>}
        {hits && !busy && hits.length === 0 && <p className="text-sm text-muted">No matching passages. Only documents that finished processing are searchable.</p>}
        <ul className="space-y-3">
          {hits?.map((h, i) => {
            const doc = documents.find((d) => d.id === h.document_id);
            return (
              <li key={`${h.document_id}-${h.page_number}-${i}`}>
                <button disabled={!doc} onClick={() => doc && onOpenResult(doc, h.page_number, h.snippet)} className="w-full text-left rounded-xl border border-white/10 bg-raised hover:bg-raised-2 hover:border-white/20 p-4 transition-colors">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-accent font-medium truncate">{h.document_name}</span>
                    <span className="text-muted font-mono shrink-0">p.{h.page_number}</span>
                  </div>
                  <p className="text-sm text-white/80 mt-1.5 leading-relaxed line-clamp-4">{h.snippet}</p>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
