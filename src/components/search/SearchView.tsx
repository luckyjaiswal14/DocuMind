import {DocumentReader} from '../workspace/DocumentReader';
import React, { useEffect, useState,useRef } from 'react';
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
  const [scope,setScope]=useState('')
  const [source,select]=useState<SearchHit>()
  const reader=useRef<HTMLDialogElement>(null)
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sequence = useRef(0);
  const run = async (query: string) => {
    if (!workspace || query.trim().length < 2) return;
    const ticket = ++sequence.current;
    setHits(null);
    setBusy(true);
    setError(null);
    try {
      const matches = await api.search(workspace.id, query.trim(),scope);
      if (ticket === sequence.current) setHits(matches);
    } catch (e: any) {
      if (ticket === sequence.current) setError(e?.message || 'Search failed.');
    } finally {
      if (ticket === sequence.current) setBusy(false);
    }
  };

  useEffect(() => {
    setQ(initialQuery);
    if (initialQuery) run(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, workspace?.id]);

  return (
    <div className="dm-search flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto p-5 md:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Passage search</h1>
          <p className="text-sm text-muted mt-1">Find the line that backs it up. Search the versions you can access.</p>
        </div>
        <select aria-label="Search scope" className="bg-raised rounded-md p-2 max-w-full" value={scope} onChange={e=>{sequence.current++;setBusy(false);setError(null);setScope(e.target.value);setHits(null)}}>
        <option value="">All ready versions</option>{documents.filter(d=>d.processing_status==='ready').map(d=><option value={d.id} key={d.id}>{d.name} · v{d.revision} · {d.collection}</option>)}</select>
        <dialog ref={reader} onClose={()=>select(undefined)} className="m-auto w-[94vw] max-w-4xl h-[92dvh] overflow-hidden bg-surface text-white"><button className="p-2" onClick={()=>reader.current?.close()}>Close source</button><div className="h-[calc(100%-44px)]">
        {source&&<DocumentReader document={documents.find(d=>d.id===source.document_id)??null} initialPage={source.page_number} citation={source.citation}/>}</div></dialog>
        <form onSubmit={(e) => { e.preventDefault(); run(q); }} className="relative" role="search">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="What are you looking for?" aria-label="Search query" className="w-full bg-raised border border-white/10 rounded-xl pl-10 pr-24 py-3 text-sm placeholder-white/30 focus:outline-none focus:border-accent" />
          <button type="submit" disabled={busy || q.trim().length < 2} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-accent text-black text-sm font-medium px-3 py-1.5 disabled:opacity-40">Search</button>
        </form>

        {busy && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="w-4 h-4 animate-spin" /> Searching…</div>}
        {error && <div role="alert" className="text-sm text-danger">{error}</div>}
        {hits && !busy && hits.length === 0 && <p className="text-sm text-muted">No matching passages. Only documents that finished processing are searchable.</p>}
        {hits && hits.length > 0 && <div className="eyebrow" role="status">{hits.length} matching passages</div>}
        <ul className="space-y-3">
          {hits?.map((h, i) => {
            const doc = documents.find((d) => d.id === h.document_id);
            return (
              <li key={`${h.document_id}-${h.page_number}-${i}`}>
                <button disabled={!doc} onClick={() => {select(h);reader.current?.showModal()}} className="w-full text-left rounded-xl border border-white/10 bg-raised hover:bg-raised-2 hover:border-white/20 p-4 transition-colors">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-accent font-medium truncate">{h.document_name} · v{doc?.revision??'—'} · {doc?.effective_on||'Date unavailable'}</span>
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
