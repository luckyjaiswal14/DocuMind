import React from 'react';
import { GitCompare, HelpCircle, Lightbulb, ScanText, Sparkles } from 'lucide-react';
import type { DocumentItem } from '../../types';
import { StatusBadge } from '../ui/StatusBadge';

interface Props {
  documents: DocumentItem[];
  onSummarize: (d: DocumentItem) => void;
  onInsights: (d: DocumentItem) => void;
  onExtract: (d: DocumentItem) => void;
  onQuiz: (d: DocumentItem) => void;
  onCompare: () => void;
  onUpload: () => void;
}

/** Entry point for the analysis tools. Results are generated from the document's indexed text and cached per document. */
export const InsightsHub: React.FC<Props> = (p) => {
  const ready = p.documents.filter((d) => d.processing_status === 'ready');
  return (
    <div className="dm-insights flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto p-5 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Insights</h1>
            <p className="text-sm text-muted mt-1">Summarize, extract entities and test your understanding of indexed sources.</p>
          </div>
          <button onClick={p.onCompare} disabled={ready.length < 2} title={ready.length < 2 ? 'Needs two processed documents' : undefined} className="self-start inline-flex items-center gap-2 rounded-lg border border-white/15 hover:bg-white/5 disabled:opacity-40 text-sm px-4 py-2">
            <GitCompare className="w-4 h-4" /> Compare two documents
          </button>
        </div>

        {ready.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-raised/50 p-12 text-center">
            <Lightbulb className="w-8 h-8 mx-auto text-white/25" />
            <h2 className="mt-3 font-medium">Nothing to analyse yet</h2>
            <p className="text-sm text-muted mt-1">Upload a document and wait for it to finish processing.</p>
            <button onClick={p.onUpload} className="mt-4 rounded-lg bg-accent hover:bg-accent-strong text-black text-sm font-medium px-4 py-2">Upload a document</button>
          </div>
        ) : (
          <ul className="space-y-3">
            {p.documents.map((d) => {
              const ok = d.processing_status === 'ready';
              const btn = 'inline-flex items-center gap-1.5 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-40 text-xs px-3 py-1.5';
              return (
                <li key={d.id} className="rounded-xl border border-white/10 bg-raised p-4 flex flex-col md:flex-row md:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{d.name}</div>
                    <div className="mt-1"><StatusBadge doc={d} /></div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={!ok} onClick={() => p.onSummarize(d)} className={btn}><Sparkles className="w-3.5 h-3.5 text-accent" /> Summary</button>
                    <button disabled={!ok} onClick={() => p.onInsights(d)} className={btn}><Lightbulb className="w-3.5 h-3.5 text-accent" /> Insights</button>
                    <button disabled={!ok} onClick={() => p.onExtract(d)} className={btn}><ScanText className="w-3.5 h-3.5 text-accent" /> Entities</button>
                    <button disabled={!ok} onClick={() => p.onQuiz(d)} className={btn}><HelpCircle className="w-3.5 h-3.5 text-accent" /> Quiz</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
