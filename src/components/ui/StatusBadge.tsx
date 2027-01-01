import { indexingMessage } from '../../lib/indexing';
import React from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import type { DocumentItem, ProcessingStatus } from '../../types';
import { cn } from '../../lib/utils';

const LABEL: Record<ProcessingStatus, string> = {
  uploading: 'Uploading',
  extracting: 'Extracting text',
  analyzing: 'Analyzing',
  chunking: 'Splitting',
  embedding: 'Indexing',
  indexing: 'Indexing',
  ready: 'Ready',
  failed: 'Failed',
};

export const StatusBadge: React.FC<{ doc: Pick<DocumentItem, 'processing_status' | 'chunks_total' | 'chunks_embedded' | 'processing_error'> }> = ({ doc }) => {
  const s = doc.processing_status;
  const busy = s !== 'ready' && s !== 'failed';
  const pct = doc.chunks_total ? Math.round(((doc.chunks_embedded || 0) / doc.chunks_total) * 100) : null;
  return (
    <span
      title={s === 'failed' ? indexingMessage(doc.processing_error) : undefined}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium border',
        s === 'ready' && 'text-success border-success/30 bg-success/10',
        s === 'failed' && 'text-danger border-danger/30 bg-danger/10',
        busy && 'text-warning border-warning/30 bg-warning/10'
      )}
    >
      {s === 'ready' ? <CheckCircle2 className="w-3 h-3" /> : s === 'failed' ? <AlertCircle className="w-3 h-3" /> : <Loader2 className="w-3 h-3 animate-spin" />}
      {LABEL[s]}
      {s === 'embedding' && pct !== null ? ` ${pct}%` : ''}
    </span>
  );
};
