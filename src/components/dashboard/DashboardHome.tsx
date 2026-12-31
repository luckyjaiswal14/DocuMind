import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  FileText,
  FolderPlus,
  GitCompare,
  Lightbulb,
  Loader2,
  MessageSquare,
  ScanText,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type { ActivityItem, Conversation, DashboardStats, DocumentItem } from '../../types';
import { api } from '../../services/api';
import { formatBytes, formatDate } from '../../lib/utils';
import { StatusBadge } from '../ui/StatusBadge';

interface Props {
  user: User | null;
  /** Bumps whenever documents/conversations change so the dashboard refetches. */
  refreshKey: number;
  onUpload: () => void;
  onCreateWorkspace: () => void;
  onAskAI: () => void;
  onOpenDocument: (doc: DocumentItem) => void;
  onOpenConversation: (c: Conversation) => void;
  onSummarize: () => void;
  onCompare: () => void;
  onInsights: () => void;
  onExtract: () => void;
}

const ACTIVITY_LABEL: Record<ActivityItem['kind'], string> = {
  upload: 'Uploaded',
  processed: 'Finished processing',
  failed: 'Processing failed',
  analysis: 'Ran analysis',
};

export const DashboardHome: React.FC<Props> = (p) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getDashboard>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.getDashboard());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the dashboard.');
    }
  }, []);
  useEffect(() => { load(); }, [load, p.refreshKey]);

  const name = (p.user?.user_metadata?.full_name as string | undefined) || p.user?.email?.split('@')[0];
  const stats: DashboardStats | undefined = data?.stats;
  const isEmpty = stats && stats.documents === 0;

  const cards = stats
    ? [
        { label: 'Documents', value: stats.documents, icon: FileText },
        { label: 'Workspaces', value: stats.workspaces, icon: Users },
        { label: 'Conversations', value: stats.conversations, icon: MessageSquare },
        { label: 'Processed this week', value: stats.processedRecently, icon: ScanText },
      ]
    : [];

  const actions = [
    { label: 'Upload document', icon: Upload, onClick: p.onUpload },
    { label: 'Ask AI', icon: MessageSquare, onClick: p.onAskAI },
    { label: 'Summarize document', icon: Sparkles, onClick: p.onSummarize },
    { label: 'Compare documents', icon: GitCompare, onClick: p.onCompare },
    { label: 'Generate insights', icon: Lightbulb, onClick: p.onInsights },
    { label: 'Extract entities', icon: ScanText, onClick: p.onExtract },
  ];

  return (
    <div className="flex-1 overflow-y-auto">
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="max-w-6xl mx-auto p-5 md:p-8 space-y-8">
        {/* Welcome */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">{name ? `Welcome back, ${name}` : 'Welcome back'}</h1>
            <p className="text-muted mt-1.5 max-w-xl text-sm leading-relaxed">
              Upload documents, organise them into workspaces, and ask questions. Answers cite the exact passages they came from.
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={p.onUpload} className="flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-strong text-black text-sm font-medium px-4 py-2 transition-colors">
              <Upload className="w-4 h-4" /> Upload document
            </button>
            <button onClick={p.onCreateWorkspace} className="flex items-center gap-2 rounded-lg border border-white/15 hover:bg-white/5 text-sm px-4 py-2 transition-colors">
              <FolderPlus className="w-4 h-4" /> New workspace
            </button>
          </div>
        </section>

        {error && (
          <div role="alert" className="flex items-center gap-2 text-sm text-danger bg-danger/10 border border-danger/30 rounded-lg px-4 py-3">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            <button onClick={load} className="ml-auto underline">Retry</button>
          </div>
        )}

        {!data && !error && (
          <div className="flex items-center gap-2 text-muted text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading your workspace…</div>
        )}

        {/* Overview (all values come from the database) */}
        {stats && (
          <section aria-label="Overview" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {cards.map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-xl border border-white/10 bg-raised p-4">
                <div className="flex items-center justify-between text-muted"><span className="text-xs">{label}</span><Icon className="w-4 h-4" /></div>
                <div className="text-3xl font-semibold tracking-tight mt-2 tabular-nums">{value}</div>
              </div>
            ))}
          </section>
        )}

        {isEmpty && (
          <section className="rounded-2xl border border-dashed border-white/15 bg-raised/50 p-10 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-accent/15 text-accent flex items-center justify-center"><Upload className="w-6 h-6" /></div>
            <h2 className="text-lg font-semibold mt-4">Start with your first document</h2>
            <p className="text-sm text-muted mt-1.5 max-w-md mx-auto">
              Upload a PDF, Word file, text or Markdown file. DocuMind extracts the text, indexes it, and lets you ask questions with page-level citations.
            </p>
            <button onClick={p.onUpload} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-strong text-black text-sm font-medium px-4 py-2"><Upload className="w-4 h-4" /> Upload a document</button>
          </section>
        )}

        {/* Quick actions */}
        <section aria-label="Quick actions">
          <h2 className="text-sm font-medium text-muted mb-3">Quick actions</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {actions.map(({ label, icon: Icon, onClick }) => (
              <button key={label} onClick={onClick} className="group flex flex-col items-start gap-3 rounded-xl border border-white/10 bg-raised hover:bg-raised-2 hover:border-white/20 p-4 text-left transition-colors">
                <Icon className="w-4 h-4 text-accent" />
                <span className="text-[13px] leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Recent documents */}
          <section className="lg:col-span-2 rounded-xl border border-white/10 bg-raised overflow-hidden" aria-label="Recent documents">
            <h2 className="text-sm font-medium px-4 py-3 border-b border-white/10">Recent documents</h2>
            {data && data.recentDocuments.length === 0 && <p className="p-6 text-sm text-muted">Nothing uploaded yet.</p>}
            <ul className="divide-y divide-white/5">
              {data?.recentDocuments.map((d) => (
                <li key={d.id}>
                  <button onClick={() => p.onOpenDocument(d)} className="w-full text-left px-4 py-3 hover:bg-raised-2 transition-colors flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-[10px] font-mono uppercase text-accent shrink-0">{d.file_type}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm truncate">{d.name}</span>
                      <span className="block text-xs text-muted truncate">
                        {d.workspace_name} · {formatBytes(d.file_size)} · {d.page_count || '–'} {d.page_count === 1 ? 'page' : 'pages'} · {formatDate(d.updated_at)}
                      </span>
                    </span>
                    <StatusBadge doc={d} />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Activity */}
          <section className="rounded-xl border border-white/10 bg-raised overflow-hidden" aria-label="Activity">
            <h2 className="text-sm font-medium px-4 py-3 border-b border-white/10 flex items-center gap-2"><Activity className="w-4 h-4 text-muted" /> Activity</h2>
            {data && data.activity.length === 0 && <p className="p-6 text-sm text-muted">No activity yet.</p>}
            <ul className="divide-y divide-white/5">
              {data?.activity.map((a) => (
                <li key={a.id} className="px-4 py-2.5">
                  <div className={`text-xs ${a.kind === 'failed' ? 'text-danger' : 'text-muted'}`}>{ACTIVITY_LABEL[a.kind]} · {formatDate(a.at)}</div>
                  <div className="text-sm truncate capitalize-first">{a.label}</div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Recent conversations */}
        <section className="rounded-xl border border-white/10 bg-raised overflow-hidden" aria-label="Recent conversations">
          <h2 className="text-sm font-medium px-4 py-3 border-b border-white/10">Recent conversations</h2>
          {data && data.recentConversations.length === 0 && <p className="p-6 text-sm text-muted">No conversations yet. Open AI chat and ask a question about a document.</p>}
          <ul className="divide-y divide-white/5">
            {data?.recentConversations.map((c) => (
              <li key={c.id}>
                <button onClick={() => p.onOpenConversation(c)} className="w-full text-left px-4 py-3 hover:bg-raised-2 transition-colors">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm truncate">{c.title}</span>
                    <span className="text-xs text-muted shrink-0">{formatDate(c.updated_at)}</span>
                  </div>
                  <div className="text-xs text-muted truncate mt-0.5">{c.workspace_name}{c.last_message_preview ? ` · ${c.last_message_preview}` : ''}</div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </motion.div>
    </div>
  );
};
