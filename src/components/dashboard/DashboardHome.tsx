import { useEffect, useState } from 'react';
import type { Workspace, Conversation, DocumentItem } from '../../types';
import { request } from '../../services/api';
import type { ActiveTab } from '../layout/Sidebar';

interface Props {
  workspace: Workspace;
  documents: DocumentItem[];
  threads: Conversation[];
  navigate: (tab: ActiveTab) => void;
  onUpload?: () => void;
  onCreateWorkspace: () => void;
  onAskAI: () => void;
  onOpenConversation: (id: string) => void;
}
export function DashboardHome({
  workspace,
  documents,
  threads,
  navigate,
  onUpload,
  onCreateWorkspace,
  onAskAI,
  onOpenConversation,
}: Props) {
  const [pending, count] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    request<{ runs: { review_events: unknown[] }[] }>('/controls/' + workspace.id)
      .then(({ runs }) => {
        if (current) count(runs.filter((r) => !r.review_events.length).length);
      })
      .catch(() => {
        if (current) count(null);
      });
    return () => {
      current = false;
    };
  }, [workspace.id]);
  const ready = documents.filter((d) => d.processing_status === 'ready');
  const alerts = documents.length - ready.length;
  const metrics: [string, number | string, string, ActiveTab][] = [
    [
      'Ready sources',
      new Set(ready.map((d) => d.record_id || d.id)).size,
      documents.length + ' total versions tracked',
      'documents',
    ],
    ['Research threads', threads.length, 'Authorized sources only', 'chat'],
    ['Pending review', pending ?? '—', 'Conflicts & cutover claims', 'review'],
    ['Indexing alerts', alerts, 'Failed or in progress', 'documents'],
  ];
  return (
    <section className="overview">
      <span className="eyebrow">FROM QUESTION TO PROOF.</span>
      <div className="flex flex-wrap gap-5 items-center justify-between border-b border-white/10 pb-7">
        <div className="min-w-0">
          <h1>{workspace.name}</h1>
          <p>Know what changed. Know what applies.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button className="outline" onClick={onCreateWorkspace}>
            + New workspace
          </button>
          {onUpload && (
            <button className="solid" onClick={onUpload}>
              Upload files
            </button>
          )}
        </div>
      </div>
      <div className="metrics">
        {metrics.map(([label, value, hint, target]) => (
          <button key={label} onClick={() => navigate(target)}>
            {label}
            <strong>{value}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </div>
      {!!alerts && (
        <button className="outline w-full !h-auto py-3" onClick={() => navigate('documents')}>
          Failed or pending indexing items ({alerts})　 Open queue →
        </button>
      )}
      <h2>Pick up where you left off</h2>
      <div className="threads">
        {threads.slice(0, 6).map((thread, i) => (
          <button key={thread.id} onClick={() => onOpenConversation(thread.id)}>
            <span className="eyebrow">{String(i + 1).padStart(2, '0')}</span>
            <span className="flex-1 min-w-0 truncate">
              <b>{thread.title}</b>
              <small className="block truncate text-muted mt-1">
                {thread.last_message_preview ? 'Latest message · ' + thread.last_message_preview : new Date(thread.updated_at).toLocaleDateString()}
              </small>
            </span>
            →
          </button>
        ))}
        <button className="text-accent" onClick={!ready.length && onUpload ? onUpload : onAskAI}>
          {!ready.length && onUpload
            ? 'Start with a source. Upload your first document.'
            : 'Ask a question. Go straight to the source.'}{' '}
          →
        </button>
      </div>
      <div className="flex flex-wrap mt-6 gap-3">
        <button className="outline" onClick={() => navigate('controls')}>
          Evidence &amp; review
        </button>
        <button className="outline" onClick={() => navigate('recent')}>
          Recent documents
        </button>
        <button className="outline" onClick={() => navigate('insights')}>
          Insights
        </button>
      </div>
    </section>
  );
}
