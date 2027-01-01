import { indexingMessage } from '../../lib/indexing';
import React, { useCallback, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, FileUp, Loader2, RotateCw, X, AlertCircle } from 'lucide-react';
import type { DocumentItem } from '../../types';
import { api } from '../../services/api';
import { formatBytes } from '../../lib/utils';
import { StatusBadge } from '../ui/StatusBadge';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string | null;
  workspaceName?: string;
  /** Called on every real status change so the rest of the app stays current. */
  onDocumentUpdate: (doc: DocumentItem) => void;
}

interface Job {
  key: string;
  file: File;
  doc?: DocumentItem;
  error?: string;
  state: 'uploading' | 'processing' | 'done' | 'error';
}

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = ['pdf', 'txt'];

export const DocumentUploadModal: React.FC<Props> = ({ isOpen, onClose, workspaceId, workspaceName, onDocumentUpdate }) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Job>) => setJobs((prev) => prev.map((j) => (j.key === key ? { ...j, ...p } : j)));

  const run = useCallback(
    async (job: Job) => {
      if (!workspaceId) return;
      try {
        patch(job.key, { state: job.doc ? 'processing' : 'uploading', error: undefined });
        const update = (doc: DocumentItem) => {
          onDocumentUpdate(doc);
          patch(job.key, { doc, state: doc.processing_status === 'uploading' ? 'uploading' : 'processing' });
        };
        const final = job.doc
          ? await api.finishProcessing(job.doc.id, update)
          : await api.uploadDocument(job.file, workspaceId, update);
        patch(job.key, { doc: final, state: final.processing_status === 'failed' ? 'error' : 'done', error: final.processing_status === "failed" ? indexingMessage(final.processing_error) : undefined });
      } catch (e: any) {
        patch(job.key, { state: 'error', error: e?.message || 'Upload failed' });
      }
    },
    [workspaceId, onDocumentUpdate]
  );

  const addFiles = (files: FileList | File[]) => {
    if (files.length > 5) { setRejected(['Select at most 5 files at a time.']); return; }
    const bad: string[] = [];
    const fresh: Job[] = [];
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (!ALLOWED.includes(ext)) bad.push(`${file.name}: unsupported type`);
      else if (file.size === 0) bad.push(`${file.name}: file is empty`);
      else if (file.size > MAX_BYTES) bad.push(`${file.name}: larger than ${formatBytes(MAX_BYTES, 0)}`);
      else fresh.push({ key: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`, file, state: 'uploading' });
    }
    setRejected(bad);
    if (fresh.length) {
      setJobs((prev) => [...fresh, ...prev]);
      // Sequential per file keeps Gemini rate limits and function concurrency predictable.
      fresh.reduce((chain, job) => chain.then(() => run(job)), Promise.resolve());
    }
  };

  const busy = jobs.some((j) => j.state === 'uploading' || j.state === 'processing');

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !busy && onClose()}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Upload documents"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-white/10 bg-surface shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h2 className="font-semibold">Upload &amp; indexing</h2><p className="text-sm mt-2">Give your next answer a source.</p>
                <p className="text-xs text-muted mt-0.5">Adding to {workspaceName || 'your workspace'}</p>
              </div>
              <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-md text-muted hover:text-white hover:bg-white/10"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-5 space-y-4">
              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                role="button"
                tabIndex={0}
                className={`cursor-pointer rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${dragging ? 'border-accent bg-accent/10' : 'border-white/20 hover:border-white/40 bg-raised/40'}`}
              >
                <FileUp className="w-6 h-6 mx-auto text-accent" />
                <p className="text-sm mt-3">Drop files here or <span className="text-accent">browse</span></p>
                <p className="text-xs text-muted mt-1">Searchable PDF or UTF-8 TXT · 5 files per selection · up to {formatBytes(MAX_BYTES, 0)} each</p>
                <input ref={inputRef} type="file" multiple accept=".pdf,.txt" className="hidden" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
              </div>

              {!workspaceId && <p className="text-sm text-warning">Create a workspace first.</p>}
              {rejected.length > 0 && (
                <ul className="text-xs text-danger space-y-0.5" role="alert">{rejected.map((r) => <li key={r}>{r}</li>)}</ul>
              )}

              {jobs.length > 0 && (
                <ul className="space-y-2 max-h-64 overflow-y-auto">
                  {jobs.map((j) => (
                    <li key={j.key} className="rounded-lg border border-white/10 bg-raised px-3.5 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="text-sm truncate">{j.file.name}</div>
                          <div className="text-xs text-muted">{formatBytes(j.file.size)}</div>
                        </div>
                        {j.state === 'uploading' && !j.doc?.processing_status?.match(/extracting|chunking|embedding/) && (
                          <span className="inline-flex items-center gap-1.5 text-xs text-warning"><Loader2 className="w-3.5 h-3.5 animate-spin" />Uploading</span>
                        )}
                        {j.doc && j.state !== 'uploading' && j.state !== 'error' && <StatusBadge doc={j.doc} />}
                        {j.state === 'done' && <CheckCircle2 className="w-4 h-4 text-success" />}
                        {j.state === 'error' && (
                          <button onClick={() => run(j)} className="inline-flex items-center gap-1 text-xs text-accent hover:underline"><RotateCw className="w-3 h-3" /> Retry</button>
                        )}
                      </div>
                      {j.doc && j.state === 'processing' && j.doc.chunks_total ? (
                        <div className="mt-2 h-1 rounded-full bg-white/10 overflow-hidden" aria-label="Indexing progress">
                          <div className="h-full bg-accent transition-all duration-500" style={{ width: `${Math.round(((j.doc.chunks_embedded || 0) / j.doc.chunks_total) * 100)}%` }} />
                        </div>
                      ) : null}
                      {j.state === 'processing' && j.doc?.retry_at && (
                        <p role="status" className="mt-2 text-xs text-muted">
                          {j.doc.chunks_embedded} of {j.doc.chunks_total} passages indexed. Waiting for Gemini’s rate limit to reset.
                          Resumes automatically at {new Date(j.doc.retry_at).toLocaleTimeString()}. Keep DocuMind open.
                        </p>
                      )}
                      {j.state === 'error' && (
                        <p className="mt-1.5 text-xs text-danger flex gap-1.5"><AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />{j.error}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="px-5 py-3 border-t border-white/10 flex justify-end">
              <button onClick={onClose} className="rounded-lg border border-white/15 hover:bg-white/5 text-sm px-4 py-1.5">{busy ? 'Continue in background' : 'Done'}</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
