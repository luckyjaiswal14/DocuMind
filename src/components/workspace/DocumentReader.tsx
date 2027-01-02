import { PdfPage } from "./PdfPage";
import {resolve} from '../../evidence';
import React, { useState, useEffect } from 'react';
import {
  FileText,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Search,
  BookOpen,
  Info,
} from 'lucide-react';
import { DocumentItem, DocumentPage } from '../../types';
import { api } from '../../services/api';
import { formatBytes } from '../../lib/utils';

interface DocumentReaderProps {
  document: DocumentItem | null;
  initialPage?: number;
  citation?: Pick<import("../../types").Citation, "quoted_text" | "anchor">;
  excerpt?: string;
  onClose?: () => void;
}

export const DocumentReader: React.FC<DocumentReaderProps> = ({
  document,
  initialPage = 1,
  citation: supplied,
  excerpt,
  onClose,
}) => {
  const [copyMessage,setCopyMessage]=useState("");
  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [zoom, setZoom] = useState<number>(100);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const [attempt, retry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!document?.id) return;
    const controller = new AbortController();
    setIsLoading(true);
    setSlow(false);
    setLoadError('');
    setPages([]);
    const timer = window.setTimeout(() => setSlow(true), 12000);
    api.getDocument(document.id, controller.signal)
      .then(doc => {
        if (!controller.signal.aborted) setPages(doc.pages ?? []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Couldn’t load this source. Check your connection and workspace access.');
      })
      .finally(() => {
        window.clearTimeout(timer);
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [document?.id, attempt]);

  useEffect(() => {
    if (initialPage > 0) setCurrentPage(initialPage);
    setSearchQuery('');
  }, [initialPage, document?.id, supplied]);

  const activePageData = pages.find((p) => p.page_number === currentPage && p.document_id === document?.id);
  const highlight = React.useRef<HTMLElement>(null);
  const centerQuote = React.useCallback(() => highlight.current?.scrollIntoView({block:"center",inline:"nearest"}), []);
  const citation = React.useMemo(() => {
    if (supplied || !excerpt || !activePageData || currentPage !== initialPage) return supplied;
    const text = activePageData.content;
    const start = text.indexOf(excerpt);
    if (start < 0 || start !== text.lastIndexOf(excerpt)) return {quoted_text:excerpt,anchor:undefined};
    return {quoted_text:excerpt,anchor:{version:activePageData.document_id,page:currentPage,start,end:start+excerpt.length,quote:excerpt}};
  }, [supplied, excerpt, activePageData, currentPage, initialPage]);
  useEffect(() => { centerQuote(); }, [citation, activePageData, searchQuery, centerQuote]);
  const totalPagesCount = Math.max(pages.length, document?.page_count || 1);

  const handlePrevPage = () => {
    if (currentPage > 1) setCurrentPage((prev) => prev - 1);
  };

  const handleNextPage = () => {
    if (currentPage < totalPagesCount) setCurrentPage((prev) => prev + 1);
  };

  // Text highlighting logic for citation excerpt or search query
  const renderHighlightedContent = (text: string) => {
    if (!text) return '';
    const term = searchQuery.trim();
    if (!term && citation && currentPage === initialPage) {
      const a = citation.anchor;
      const parts = a && a.version===document?.id && a.page===currentPage && a.quote===citation.quoted_text &&
        resolve(pages.map(p=>({version:p.document_id,page:p.page_number,text:p.content})),a);
      if (!parts) return <span role="alert">Needs review · Exact citation unavailable. No passage selected.</span>;
      return <><button type="button" className="block text-accent mb-3 text-sm" onClick={async()=>{
        try{await navigator.clipboard.writeText(parts[1]);setCopyMessage("Quote copied")}catch{setCopyMessage("Select the highlighted text to copy it.")}
      }}>Copy quote</button><span role="status" className="block">{copyMessage}</span>{parts[0]}<mark ref={highlight}>{parts[1]}</mark>{parts[2]}</>;
    }
    if (!term || term.length < 3) return text;

    const parts = text.split(new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
    return parts.map((part, i) =>
      part && part.toLowerCase() === term.toLowerCase() ? (
        <mark
          key={i}
          className="bg-accent/30 text-white font-bold px-1 rounded border-b-2 border-accent"
        >
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  if (!document) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center text-white/40 bg-surface">
        <BookOpen className="w-12 h-12 text-white/20 mb-3" />
        <div className="text-sm font-bold text-white uppercase tracking-wider">Document Reader</div>
        <p className="text-xs text-white/50 mt-1 max-w-xs font-body leading-relaxed">
          Open a document or select a citation to read the exact passage.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-surface">
      {/* Reader Control Toolbar */}
      <div className="p-3 border-b border-white/10 bg-surface flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-accent shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-white uppercase tracking-wide truncate">{document.name}</div>
            <div className="text-[10px] text-white/40 flex items-center gap-1.5 font-mono">
              <span>{formatBytes(document.file_size)}</span>
              <span>•</span>
              <span>{totalPagesCount} Pages</span>
            </div>
          </div>
        </div>

        {/* Page Switcher */}
        <div className="flex items-center gap-1 bg-surface px-2 py-1 rounded-lg border border-white/10 text-xs">
          <button
            onClick={handlePrevPage}
            disabled={currentPage <= 1}
            className="p-1 rounded hover:bg-white/10 text-white disabled:opacity-20 transition-colors"
            title="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <span className="font-mono text-[10px] font-bold text-white px-1 uppercase">
            Page {currentPage} / {totalPagesCount}
          </span>

          <button
            onClick={handleNextPage}
            disabled={currentPage >= totalPagesCount}
            className="p-1 rounded hover:bg-white/10 text-white disabled:opacity-20 transition-colors"
            title="Next page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Zoom & Search Controls */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Search className="w-3 h-3 text-white/40 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Find..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-7 pr-2 py-1 rounded-lg bg-surface border border-white/10 text-[11px] text-white placeholder-white/30 focus:outline-none focus:border-accent w-24 font-body"
            />
          </div>

          <div className="flex items-center gap-0.5 bg-surface rounded-lg border border-white/10 p-0.5">
            <button
              onClick={() => setZoom((z) => Math.max(70, z - 10))}
              className="p-1 hover:bg-white/10 text-white/60 hover:text-white rounded transition-colors"
              title="Zoom out"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[10px] text-white/80 font-mono px-1 font-bold">{zoom}%</span>
            <button
              onClick={() => setZoom((z) => Math.min(150, z + 10))}
              className="p-1 hover:bg-white/10 text-white/60 hover:text-white rounded transition-colors"
              title="Zoom in"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Page Canvas / Text Area */}
      <div className="flex-1 overflow-y-auto p-3 bg-ink flex justify-center">
        {loadError ? (
          <div role="alert">{loadError} <button className="text-accent underline" onClick={() => retry(n => n + 1)}>Retry</button></div>
        ) : isLoading ? (
          <div className="flex flex-col items-center justify-center h-48 text-white/40 text-xs">
            <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin mb-2" />
            <span className="uppercase tracking-wider font-bold text-[10px]">Loading Page {currentPage}...</span>
            {slow && <button className="text-accent underline mt-3" onClick={() => retry(n => n + 1)}>Taking too long? Retry this page</button>}
          </div>
        ) : (
          <div
            className="w-full min-w-0 max-w-3xl self-start rounded-xl bg-surface border border-white/15 p-4 sm:p-6 shadow-2xl font-body leading-relaxed text-white/90 transition-all"
            style={{ fontSize: `${(zoom / 100) * 14}px` }}
          >
            {/* Page Header Stamp */}
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/10 text-[10px] font-mono text-white/40 uppercase tracking-wider">
              <span className="truncate font-bold text-white/60">{document.name}</span>
              <span className="text-accent font-bold">PAGE {currentPage}</span>
            </div>

            {document.file_type==="pdf" && activePageData && <PdfPage onRendered={centerQuote} key={document.id} id={document.id} page={currentPage} zoom={zoom} text={activePageData.content} anchor={citation?.anchor} hash={document.content_sha256} />}
            {/* Render Page Content */}
            <div className="whitespace-pre-wrap font-display text-white/80 leading-relaxed">
              {activePageData?.content
                ? renderHighlightedContent(activePageData.content)
                : 'Page unavailable or access restricted.'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
