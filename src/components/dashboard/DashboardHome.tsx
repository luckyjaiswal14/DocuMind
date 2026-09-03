import React from 'react';
import {
  FileText,
  Upload,
  MessageSquare,
  Sparkles,
  GitCompare,
  CheckCircle2,
  Clock,
  Layers,
  Search,
  BookOpen,
  Brain,
  ShieldCheck,
} from 'lucide-react';
import { Conversation, DocumentItem, Workspace } from '../../types';
import { formatBytes, formatDate } from '../../lib/utils';

interface DashboardHomeProps {
  workspace: Workspace | null;
  documents: DocumentItem[];
  conversations: Conversation[];
  onUploadClick: () => void;
  onOpenWorkspaceTab: () => void;
  onSelectDocument: (doc: DocumentItem) => void;
  onOpenCompareModal: () => void;
  onOpenSummarizeModal: (doc: DocumentItem) => void;
  onOpenInsightsModal: (doc: DocumentItem) => void;
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  workspace,
  documents,
  conversations,
  onUploadClick,
  onOpenWorkspaceTab,
  onSelectDocument,
  onOpenCompareModal,
  onOpenSummarizeModal,
  onOpenInsightsModal,
}) => {
  const readyDocs = documents.filter((d) => d.processing_status === 'ready');
  const totalPages = documents.reduce((acc, d) => acc + (d.page_count || 1), 0);
  const totalWords = documents.reduce((acc, d) => acc + (d.word_count || 0), 0);

  return (
    <div className="flex-1 overflow-y-auto p-6 lg:p-8 space-y-8 max-w-7xl mx-auto w-full bg-[#050505]">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-[#0d0d0d] border border-white/10 p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-2xl relative overflow-hidden">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[#F27D26] text-[10px] font-bold uppercase tracking-[0.25em]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>GROUNDED INTELLIGENCE WORKSPACE</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-display font-black text-white tracking-wide uppercase leading-tight">
            {workspace?.name || 'PRIMARY WORKSPACE'}
          </h1>
          <p className="text-white/60 text-xs md:text-sm max-w-2xl font-body leading-relaxed">
            {workspace?.description ||
              'Upload technical papers, financial statements, contracts, and transcripts. Ask questions, compare viewpoints, and inspect verifiable citations.'}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onUploadClick}
            className="px-5 py-2.5 rounded-full bg-[#F27D26] hover:bg-[#ff8e38] text-black text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-lg transition-all"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
          <button
            onClick={onOpenWorkspaceTab}
            className="px-5 py-2.5 rounded-full bg-[#161616] hover:bg-white/10 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 border border-white/15 transition-all"
          >
            <MessageSquare className="w-4 h-4 text-[#F27D26]" />
            <span>Launch Chat</span>
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-[#F27D26]">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-display font-black text-white tracking-wide">{documents.length}</div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Total Docs</div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-white">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-display font-black text-white tracking-wide">{totalPages}</div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Indexed Pages</div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-display font-black text-white tracking-wide">{readyDocs.length}</div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">RAG Ready</div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-[#F27D26]">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <div className="text-3xl font-display font-black text-white tracking-wide">{conversations.length}</div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Threads</div>
          </div>
        </div>
      </div>

      {/* Quick Action Matrix */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#F27D26]">WORKFLOWS</span>
          <div className="h-px bg-white/10 flex-1" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            onClick={onUploadClick}
            className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 hover:border-[#F27D26]/50 text-left transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/5 text-[#F27D26] flex items-center justify-center mb-3 group-hover:bg-[#F27D26] group-hover:text-black transition-all">
              <Upload className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-white uppercase tracking-wider group-hover:text-[#F27D26]">
              Upload & Index
            </div>
            <div className="text-xs text-white/50 mt-1 font-body leading-relaxed">
              Ingest PDF, DOCX, or TXT with semantic chunking & pgvector indexing.
            </div>
          </button>

          <button
            onClick={onOpenCompareModal}
            className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 hover:border-[#F27D26]/50 text-left transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/5 text-white flex items-center justify-center mb-3 group-hover:bg-white group-hover:text-black transition-all">
              <GitCompare className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-white uppercase tracking-wider group-hover:text-[#F27D26]">
              Compare Documents
            </div>
            <div className="text-xs text-white/50 mt-1 font-body leading-relaxed">
              Side-by-side comparative matrix of methodologies, differences, and facts.
            </div>
          </button>

          <button
            onClick={onOpenWorkspaceTab}
            className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 hover:border-[#F27D26]/50 text-left transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/5 text-emerald-400 flex items-center justify-center mb-3 group-hover:bg-emerald-400 group-hover:text-black transition-all">
              <Brain className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-white uppercase tracking-wider group-hover:text-[#F27D26]">
              Grounded Q&A
            </div>
            <div className="text-xs text-white/50 mt-1 font-body leading-relaxed">
              Ask factual questions with strict source citations and arithmetic checks.
            </div>
          </button>

          <button
            onClick={() => readyDocs[0] && onOpenInsightsModal(readyDocs[0])}
            disabled={readyDocs.length === 0}
            className="p-5 rounded-2xl bg-[#0d0d0d] border border-white/10 hover:border-[#F27D26]/50 text-left transition-all group disabled:opacity-30"
          >
            <div className="w-10 h-10 rounded-xl bg-white/5 text-[#F27D26] flex items-center justify-center mb-3 group-hover:bg-[#F27D26] group-hover:text-black transition-all">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-white uppercase tracking-wider group-hover:text-[#F27D26]">
              Deep Insights
            </div>
            <div className="text-xs text-white/50 mt-1 font-body leading-relaxed">
              Automated extraction of key findings, milestone dates, and metrics.
            </div>
          </button>
        </div>
      </div>

      {/* Main Grid: Recent Documents & Conversations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Documents Table (2 Cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-[#0d0d0d] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-xs uppercase tracking-[0.2em] text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#F27D26]" />
              <span>Workspace Documents ({documents.length})</span>
            </h3>
            <button
              onClick={onUploadClick}
              className="text-xs text-[#F27D26] hover:underline font-bold uppercase tracking-wider flex items-center gap-1"
            >
              + Upload More
            </button>
          </div>

          {documents.length === 0 ? (
            <div className="py-12 text-center rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-6">
              <FileText className="w-8 h-8 text-white/30 mx-auto mb-2" />
              <div className="text-sm font-bold text-white uppercase tracking-wider">No documents uploaded yet</div>
              <p className="text-xs text-white/50 mt-1 max-w-sm mx-auto font-body">
                Upload your first PDF, DOCX, or TXT document to begin asking grounded questions with citations.
              </p>
              <button
                onClick={onUploadClick}
                className="mt-4 px-4 py-2 rounded-full bg-[#F27D26] text-black text-xs font-bold uppercase tracking-wider"
              >
                Upload Document
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {documents.slice(0, 6).map((doc) => (
                <div
                  key={doc.id}
                  className="py-3.5 flex items-center justify-between hover:bg-white/5 px-3 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center text-[#F27D26] shrink-0 font-mono text-[10px] uppercase font-bold">
                      {doc.file_type}
                    </div>
                    <div className="min-w-0">
                      <div
                        onClick={() => onSelectDocument(doc)}
                        className="text-xs font-bold text-white truncate cursor-pointer hover:text-[#F27D26] uppercase tracking-wide"
                      >
                        {doc.name}
                      </div>
                      <div className="text-[10px] text-white/40 flex items-center gap-2 mt-0.5 font-mono">
                        <span>{formatBytes(doc.file_size)}</span>
                        <span>•</span>
                        <span>{doc.page_count} pages</span>
                        <span>•</span>
                        <span>{formatDate(doc.created_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                        doc.processing_status === 'ready'
                          ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/30'
                          : doc.processing_status === 'failed'
                          ? 'bg-rose-950/60 text-rose-400 border border-rose-500/30'
                          : 'bg-amber-950/60 text-amber-400 border border-amber-500/30 animate-pulse'
                      }`}
                    >
                      {doc.processing_status}
                    </span>

                    <button
                      onClick={() => onOpenSummarizeModal(doc)}
                      className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/15 text-white text-[10px] font-bold uppercase tracking-wider border border-white/10"
                      title="Summarize"
                    >
                      Summary
                    </button>
                    <button
                      onClick={() => onOpenInsightsModal(doc)}
                      className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-[#F27D26]/20 hover:text-[#F27D26] text-white text-[10px] font-bold uppercase tracking-wider border border-white/10"
                      title="Insights"
                    >
                      Insights
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Conversations List (1 Col) */}
        <div className="rounded-2xl bg-[#0d0d0d] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-xs uppercase tracking-[0.2em] text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#F27D26]" />
              <span>Recent Threads</span>
            </h3>
            <button
              onClick={onOpenWorkspaceTab}
              className="text-xs text-[#F27D26] hover:underline font-bold uppercase tracking-wider"
            >
              + New Thread
            </button>
          </div>

          {conversations.length === 0 ? (
            <div className="py-8 text-center text-white/40 text-xs font-body">
              No conversations started yet. Ask your first question in the Workspace tab.
            </div>
          ) : (
            <div className="space-y-2">
              {conversations.slice(0, 5).map((conv) => (
                <button
                  key={conv.id}
                  onClick={onOpenWorkspaceTab}
                  className="w-full text-left p-3 rounded-xl bg-white/[0.03] hover:bg-white/10 border border-white/10 transition-colors block"
                >
                  <div className="text-xs font-bold text-white truncate uppercase tracking-wide">{conv.title}</div>
                  <div className="text-[10px] text-white/40 flex items-center justify-between mt-1 font-mono">
                    <span>{conv.message_count || 0} messages</span>
                    <span>{formatDate(conv.updated_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Fact Grounding Assurance Box */}
          <div className="mt-4 p-4 rounded-xl bg-[#141414] border border-white/10 text-xs text-white/60">
            <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-white text-[11px] mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F27D26]" />
              <span>Verifiable Citations</span>
            </div>
            <p className="text-[11px] text-white/50 leading-relaxed font-body">
              DocuMind inspects source documents, cross-checks numerical figures deterministically, and validates every claim before answering.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
