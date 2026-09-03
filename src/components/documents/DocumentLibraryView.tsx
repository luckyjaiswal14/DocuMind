import React, { useState } from 'react';
import {
  FileText,
  Upload,
  Search,
  Trash2,
  Sparkles,
  GitCompare,
  Brain,
  Building,
  ExternalLink,
  BookOpen,
  MessageSquare,
  RefreshCw,
  Eye,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
} from 'lucide-react';
import { DocumentItem } from '../../types';
import { formatBytes, formatDate } from '../../lib/utils';

interface DocumentLibraryViewProps {
  documents: DocumentItem[];
  onUploadClick: () => void;
  onSelectDocument: (doc: DocumentItem) => void;
  onChatWithDocument?: (doc: DocumentItem) => void;
  onDeleteDocument: (id: string) => void;
  onSummarize: (doc: DocumentItem) => void;
  onInsights: (doc: DocumentItem) => void;
  onQuiz: (doc: DocumentItem) => void;
  onExtract: (doc: DocumentItem) => void;
  onSeedDemo?: () => void;
  isSeeding?: boolean;
}

export const DocumentLibraryView: React.FC<DocumentLibraryViewProps> = ({
  documents,
  onUploadClick,
  onSelectDocument,
  onChatWithDocument,
  onDeleteDocument,
  onSummarize,
  onInsights,
  onQuiz,
  onExtract,
  onSeedDemo,
  isSeeding = false,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filteredDocs = documents.filter((doc) => {
    const q = (searchQuery || '').trim().toLowerCase();
    const matchesSearch =
      !q ||
      (doc.name ? doc.name.toLowerCase().includes(q) : false) ||
      (doc.file_type ? doc.file_type.toLowerCase().includes(q) : false);

    const docType = (doc.file_type || '').toLowerCase().replace(/^\./, '');
    const currentFilter = (typeFilter || 'all').toLowerCase();
    const matchesType = currentFilter === 'all' || docType === currentFilter;

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'ready' && doc.processing_status === 'ready') ||
      (statusFilter === 'processing' && doc.processing_status !== 'ready' && doc.processing_status !== 'failed') ||
      (statusFilter === 'failed' && doc.processing_status === 'failed');

    return Boolean(matchesSearch && matchesType && matchesStatus);
  });

  const readyCount = documents.filter((d) => d.processing_status === 'ready').length;
  const totalPages = documents.reduce((sum, d) => sum + (d.page_count || 1), 0);

  return (
    <div className="flex-1 overflow-y-auto p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full bg-[#050505]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h1 className="text-2xl font-display font-black text-white uppercase tracking-wider flex items-center gap-3">
            <FileText className="w-6 h-6 text-[#F27D26]" />
            <span>Document Repository</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/10 text-white/70 font-mono font-normal">
              {documents.length} Files
            </span>
          </h1>
          <p className="text-xs text-white/50 mt-1 font-body">
            Manage, inspect, and perform grounded Q&A, executive summaries, and entity extractions on your files.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {onSeedDemo && (
            <button
              onClick={onSeedDemo}
              disabled={isSeeding}
              className="px-4 py-2.5 rounded-full bg-[#141414] hover:bg-white/10 text-white/80 hover:text-white border border-white/15 text-[10px] font-bold uppercase tracking-wider flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
              title="Loads 4 documents: PDF, DOCX, TXT, MD"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F27D26]" />
              <span>{isSeeding ? 'Loading 4 Files...' : 'Load 4 Sample Docs'}</span>
            </button>
          )}

          <button
            onClick={onUploadClick}
            className="px-5 py-2.5 rounded-full bg-[#F27D26] hover:bg-[#ff8e38] text-black text-[10px] font-bold uppercase tracking-wider flex items-center gap-2 shadow-lg transition-all"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Document</span>
          </button>
        </div>
      </div>

      {/* Overview Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-[#0c0c0c] border border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-[#F27D26]">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-white font-mono">{documents.length}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/40">Total Ingested</div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0c0c0c] border border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-emerald-400 font-mono">{readyCount}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/40">RAG Ready</div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0c0c0c] border border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-white/80">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-white font-mono">{totalPages}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/40">Parsed Pages</div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0c0c0c] border border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-[#F27D26]">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-bold text-white font-mono">
              {documents.reduce((s, d) => s + (d.word_count || 0), 0).toLocaleString()}
            </div>
            <div className="text-[9px] uppercase tracking-wider text-white/40">Indexed Words</div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0a0a0a] p-3 rounded-2xl border border-white/10">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-3.5 h-3.5 text-white/40 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search documents by title or format..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#141414] border border-white/15 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#F27D26] font-body"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-[#141414] p-1 rounded-xl border border-white/10 text-[10px]">
            {['all', 'ready', 'processing'].map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 rounded-lg font-bold uppercase tracking-wider transition-colors ${
                  statusFilter === status
                    ? 'bg-[#F27D26] text-black font-extrabold'
                    : 'text-white/50 hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          {/* Type Filter */}
          <div className="flex items-center gap-1.5">
            {['all', 'pdf', 'docx', 'txt', 'md'].map((type) => (
              <button
                key={type}
                onClick={() => setTypeFilter(type)}
                className={`px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                  typeFilter === type
                    ? 'bg-white text-black shadow-sm'
                    : 'bg-[#141414] text-white/50 hover:text-white border border-white/10'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Documents Grid */}
      {filteredDocs.length === 0 ? (
        <div className="py-20 text-center rounded-2xl border border-dashed border-white/15 bg-[#0a0a0a] p-8 space-y-4">
          <FileText className="w-12 h-12 text-white/20 mx-auto" />
          <div className="text-sm font-bold text-white uppercase tracking-wider">No documents found</div>
          <p className="text-xs text-white/50 max-w-sm mx-auto font-body">
            Upload your PDF, DOCX, or TXT documents, or load sample research papers to immediately start analyzing.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={onUploadClick}
              className="px-5 py-2.5 rounded-full bg-[#F27D26] hover:bg-[#ff8e38] text-black text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-lg"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Document</span>
            </button>
            {onSeedDemo && (
              <button
                onClick={onSeedDemo}
                disabled={isSeeding}
                className="px-5 py-2.5 rounded-full bg-[#161616] hover:bg-white/10 text-white text-xs font-bold uppercase tracking-wider border border-white/15 flex items-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Sparkles className="w-4 h-4 text-[#F27D26]" />
                <span>{isSeeding ? 'Loading 4 Files...' : 'Load 4 Sample Docs (PDF, DOCX, TXT, MD)'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => (
            <div
              key={doc.id}
              className="rounded-2xl bg-[#0e0e0e] border border-white/10 hover:border-[#F27D26]/50 p-5 flex flex-col justify-between space-y-4 shadow-xl transition-all group"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-[#161616] border border-white/15 flex items-center justify-center text-[#F27D26] font-mono font-bold text-xs uppercase shrink-0">
                    {doc.file_type}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteDocument(doc.id);
                      }}
                      className="text-white/30 hover:text-rose-400 p-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                      title="Delete document"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3.5">
                  <div
                    onClick={() => onSelectDocument(doc)}
                    className="text-sm font-bold text-white hover:text-[#F27D26] uppercase tracking-wide transition-colors truncate cursor-pointer"
                    title={doc.name}
                  >
                    {doc.name}
                  </div>

                  <div className="flex items-center gap-2 text-[10px] text-white/40 mt-1 font-mono">
                    <span>{formatBytes(doc.file_size)}</span>
                    <span>•</span>
                    <span>{doc.page_count} pages</span>
                    <span>•</span>
                    <span>{doc.word_count?.toLocaleString()} words</span>
                  </div>
                </div>
              </div>

              {/* Status and Primary Action */}
              <div className="pt-3.5 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[8px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider flex items-center gap-1 ${
                      doc.processing_status === 'ready'
                        ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/30'
                        : doc.processing_status === 'failed'
                        ? 'bg-rose-950/60 text-rose-400 border border-rose-500/30'
                        : 'bg-amber-950/60 text-amber-400 border border-amber-500/30 animate-pulse'
                    }`}
                  >
                    {doc.processing_status === 'ready' && <CheckCircle2 className="w-2.5 h-2.5" />}
                    {doc.processing_status === 'failed' && <AlertCircle className="w-2.5 h-2.5" />}
                    {doc.processing_status !== 'ready' && doc.processing_status !== 'failed' && (
                      <Clock className="w-2.5 h-2.5 animate-spin" />
                    )}
                    <span>{doc.processing_status}</span>
                  </span>
                  <span className="text-[10px] text-white/40 font-mono">{formatDate(doc.created_at)}</span>
                </div>

                {/* Primary Work Buttons: Chat & Reader */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      if (onChatWithDocument) {
                        onChatWithDocument(doc);
                      } else {
                        onSelectDocument(doc);
                      }
                    }}
                    className="py-2 px-3 rounded-xl bg-[#F27D26] hover:bg-[#ff8e38] text-black text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm transition-all"
                    title="Launch grounded Q&A with this document"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Chat With Doc</span>
                  </button>

                  <button
                    onClick={() => onSelectDocument(doc)}
                    className="py-2 px-3 rounded-xl bg-[#181818] hover:bg-white/15 text-white text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 border border-white/15 transition-all"
                    title="Open document in side-by-side reader"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#F27D26]" />
                    <span>Read Pages</span>
                  </button>
                </div>

                {/* Secondary AI Analysis Actions */}
                <div className="grid grid-cols-4 gap-1.5 pt-1 text-[9px] font-bold uppercase tracking-wider">
                  <button
                    onClick={() => onSummarize(doc)}
                    className="py-1.5 px-1 rounded-lg bg-[#141414] text-white/60 hover:text-white hover:bg-white/10 border border-white/10 text-center transition-colors"
                    title="Executive Summary"
                  >
                    Summary
                  </button>
                  <button
                    onClick={() => onInsights(doc)}
                    className="py-1.5 px-1 rounded-lg bg-[#141414] text-white/60 hover:text-[#F27D26] hover:bg-white/10 border border-white/10 text-center transition-colors"
                    title="Key Themes & Findings"
                  >
                    Insights
                  </button>
                  <button
                    onClick={() => onExtract(doc)}
                    className="py-1.5 px-1 rounded-lg bg-[#141414] text-white/60 hover:text-white hover:bg-white/10 border border-white/10 text-center transition-colors"
                    title="Extract Entities"
                  >
                    Entities
                  </button>
                  <button
                    onClick={() => onQuiz(doc)}
                    className="py-1.5 px-1 rounded-lg bg-[#141414] text-white/60 hover:text-[#F27D26] hover:bg-white/10 border border-white/10 text-center transition-colors"
                    title="Reading Quiz"
                  >
                    Quiz
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

