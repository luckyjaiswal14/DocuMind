import { StudySource } from './StudySource';
import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  X,
  TrendingUp,
  Calendar,
  Layers,
  FileText,
  CheckCircle2,
} from 'lucide-react';
import { DocumentInsight, DocumentItem } from '../../types';
import { api } from '../../services/api';

interface InsightsModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentItem | null;
}

export const InsightsModal: React.FC<InsightsModalProps> = ({
  isOpen,
  onClose,
  document,
}) => {
  const [insight, setInsight] = useState<DocumentInsight | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && document?.id) {
      loadInsights(document.id);
    }
  }, [isOpen, document?.id]);

  const loadInsights = async (docId: string) => {
    setIsLoading(true);
    try {
      const res = await api.insights(docId);
      setInsight(res);
    } catch (err) {
      console.error('Failed to load insights:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen || !document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-surface border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-surface">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent" />
            <div>
              <h3 className="font-bold text-xs uppercase tracking-wider text-white">Deep Document Insights</h3>
              <div className="text-[10px] text-white/50 truncate max-w-md font-body">{document.name}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="py-20 text-center text-white/40 text-xs space-y-3">
              <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="font-bold uppercase tracking-wider text-[10px]">Analyzing themes, milestones, and statistical figures...</div>
            </div>
          ) : insight ? (
            <div className="space-y-6">
              {/* Key Themes Chips */}
              <p className="text-xs text-white/60">Based on selected passages from this document.</p>
              {insight.keyTopics && insight.keyTopics.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-accent" />
                    <span>Core Themes & Focus Areas</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {insight.keyTopics.map((topic, idx) => (
                      <span
                        key={idx}
                        className="px-3.5 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/5 text-white border border-white/10"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Notable Metrics */}
              {insight.notableMetrics && insight.notableMetrics.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Notable Metrics & Statistics</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {insight.notableMetrics.map((m, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-surface border border-white/15 space-y-1"
                      >
                        <div className="text-[10px] font-bold text-white/50 uppercase tracking-wider">{m.label}</div>
                        <div className="text-lg font-black text-accent font-mono tracking-tight">
                          {m.value}
                        </div>
                        <div className="text-[10px] text-white/40 font-mono">Page {m.pageNumber} · {m.context}</div>
                        <StudySource document={document} source={m} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Major Findings */}
              {insight.majorFindings && insight.majorFindings.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-accent" />
                    <span>Key Findings & Discoveries</span>
                  </div>
                  <div className="space-y-2">
                    {insight.majorFindings.map((finding, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-surface border border-white/10 text-xs text-white/80 flex items-start gap-2.5 font-body"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0 mt-1.5" />
                        <div className="leading-relaxed">{finding}<StudySource document={document} source={insight.findingSources?.[idx]} /></div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Timeline Milestones / Important Dates */}
              {insight.importantDates && insight.importantDates.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold text-white/50 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-white" />
                    <span>Timeline Milestones & Dates</span>
                  </div>
                  <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-surface overflow-hidden">
                    {insight.importantDates.map((ms, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 text-xs flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-accent bg-accent/10 px-2.5 py-0.5 rounded-full border border-accent/20 text-[10px] uppercase">
                            {ms.date}
                          </span>
                          <div className="text-white/80 font-body">{ms.context}<StudySource document={document} source={ms} /></div>
                        </div>
                        <span className="text-[10px] text-white/40 font-mono">
                          p. {ms.pageNumber}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center text-white/40 text-xs font-mono">
              No insights available.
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
