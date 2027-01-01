import { StudySource } from './StudySource';
import React, { useState, useEffect } from 'react';
import {
  FileText,
  X,
  Sparkles,
  CheckCircle2,
  ListTodo,
  Layers,
  Copy,
  Check,
} from 'lucide-react';
import { DocumentItem, DocumentSummary } from '../../types';
import { api } from '../../services/api';

interface DocumentSummarizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentItem | null;
}

export const DocumentSummarizerModal: React.FC<DocumentSummarizerModalProps> = ({
  isOpen,
  onClose,
  document,
}) => {
  const [summary, setSummary] = useState<DocumentSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && document?.id) {
      fetchSummary(document.id);
    }
  }, [isOpen, document?.id]);

  const fetchSummary = async (docId: string) => {
    setIsLoading(true);
    try {
      const res = await api.summarize(docId);
      setSummary(res);
    } catch (err) {
      console.error('Failed to summarize:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!summary) return;
    const text = `EXECUTIVE SUMMARY - ${document?.name}\n\n${summary.executiveSummary}\n\nKEY TAKEAWAYS:\n${summary.keyTakeaways.map((t) => `• ${t}`).join('\n')}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen || !document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-surface border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-surface">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent" />
            <div>
              <h3 className="font-bold text-xs uppercase tracking-wider text-white">Executive Document Summary</h3>
              <div className="text-[10px] text-white/50 truncate max-w-md font-body">{document.name}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {summary && (
              <button
                onClick={handleCopy}
                className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 text-xs flex items-center gap-1 transition-colors"
                title="Copy Summary"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="py-16 text-center text-white/40 text-xs space-y-3">
              <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="font-bold uppercase tracking-wider text-[10px]">Generating grounded summary from document excerpts...</div>
            </div>
          ) : summary ? (
            <div className="space-y-6">
              <p className="text-xs text-white/60">Based on selected passages from this document.</p>
              {/* Executive Summary */}
              <div className="p-4 rounded-xl bg-surface border border-white/15 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Executive Overview</span>
                </div>
                <p className="text-xs text-white/80 leading-relaxed whitespace-pre-wrap font-body">
                  {summary.executiveSummary}
                </p>
              </div>

              {/* Key Takeaways */}
              {summary.keyTakeaways && summary.keyTakeaways.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Key Takeaways</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {summary.keyTakeaways.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-surface border border-white/10 text-xs text-white/70 flex items-start gap-2.5 font-body"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0 mt-1.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Items */}
              {summary.actionItems && summary.actionItems.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50 flex items-center gap-1.5">
                    <ListTodo className="w-3.5 h-3.5 text-accent" />
                    <span>Key Action Items & Requirements</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {summary.actionItems.map((action, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-surface border border-white/10 text-xs text-white/80 flex items-start gap-2.5 font-body"
                      >
                        <span className="text-accent font-mono text-[10px] font-bold">#{idx + 1}</span>
                        <span>{action}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Document Structure Outline */}
              {summary.structure && summary.structure.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-white" />
                    <span>Document Outline</span>
                  </div>
                  <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-surface overflow-hidden">
                    {summary.structure.map((sec, idx) => (
                      <div key={idx} className="p-3.5 text-xs flex items-start justify-between gap-4">
                        <div>
                          <div className="font-bold text-white uppercase tracking-wide text-xs">{sec.heading}</div>
                          <div className="text-white/50 text-[11px] mt-0.5 font-body">{sec.summary}</div>
                          <StudySource document={document} source={sec} />
                        </div>
                        <span className="text-[9px] font-mono font-bold text-white/40 uppercase tracking-wider shrink-0 bg-black px-2 py-0.5 rounded border border-white/10">
                          Page {sec.pageNumber}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-white/40 text-xs font-mono">
              Failed to load summary.
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-surface flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-black hover:bg-white/90 transition-colors shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
