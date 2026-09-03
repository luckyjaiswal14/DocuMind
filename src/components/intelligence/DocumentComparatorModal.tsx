import React, { useState, useEffect } from 'react';
import {
  GitCompare,
  X,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Layers,
  RotateCw,
  Info,
} from 'lucide-react';
import { DocumentComparison, DocumentItem } from '../../types';
import { api } from '../../services/api';

interface DocumentComparatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: DocumentItem[];
}

export const DocumentComparatorModal: React.FC<DocumentComparatorModalProps> = ({
  isOpen,
  onClose,
  documents,
}) => {
  const readyDocs = documents.filter((d) => d.processing_status === 'ready');
  const [docAId, setDocAId] = useState<string>('');
  const [docBId, setDocBId] = useState<string>('');
  const [comparison, setComparison] = useState<DocumentComparison | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Automatically keep selected documents valid and distinct whenever modal opens or documents change
  useEffect(() => {
    if (isOpen && readyDocs.length > 0) {
      setErrorMessage(null);
      const firstId = readyDocs[0].id;
      const secondId = readyDocs.length > 1 ? readyDocs[1].id : readyDocs[0].id;

      setDocAId((prev) => {
        if (prev && readyDocs.some((d) => d.id === prev)) return prev;
        return firstId;
      });

      setDocBId((prev) => {
        if (prev && readyDocs.some((d) => d.id === prev) && prev !== firstId) return prev;
        return secondId;
      });
    }
  }, [isOpen, readyDocs.length]);

  if (!isOpen) return null;

  const handleRunComparison = async () => {
    const activeDocA = docAId || readyDocs[0]?.id;
    const activeDocB = docBId || (readyDocs[1]?.id || readyDocs[0]?.id);

    if (!activeDocA || !activeDocB) {
      setErrorMessage('Please select both documents to compare.');
      return;
    }

    if (activeDocA === activeDocB) {
      setErrorMessage('Please select two different documents to perform a comparative analysis.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setComparison(null);

    try {
      const res = await api.compare(activeDocA, activeDocB);
      if (!res) {
        throw new Error('Received an empty response from comparative engine.');
      }
      setComparison(res);
    } catch (err: any) {
      console.error('Comparison error:', err);
      setErrorMessage(err?.message || 'Failed to compare documents. Please verify your Gemini API key and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const isCompareDisabled = !docAId || !docBId || docAId === docBId || isLoading || readyDocs.length < 2;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[#0e0e0e] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-[#F27D26]" />
            <h3 className="font-bold text-xs uppercase tracking-wider text-white">Document Comparison Matrix</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Document Selectors Bar */}
        <div className="p-4 border-b border-white/10 bg-[#121212] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex-1 w-full flex items-center gap-3">
            <div className="flex-1">
              <label className="text-[10px] font-bold text-[#F27D26] uppercase tracking-[0.2em] block mb-1.5">
                Document A
              </label>
              <select
                value={docAId}
                onChange={(e) => {
                  setDocAId(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#181818] border border-white/15 text-xs text-white focus:outline-none focus:border-[#F27D26] font-body"
              >
                {readyDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.page_count} pgs)
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-4 text-white/30">
              <ArrowRight className="w-4 h-4" />
            </div>

            <div className="flex-1">
              <label className="text-[10px] font-bold text-white/60 uppercase tracking-[0.2em] block mb-1.5">
                Document B
              </label>
              <select
                value={docBId}
                onChange={(e) => {
                  setDocBId(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#181818] border border-white/15 text-xs text-white focus:outline-none focus:border-[#F27D26] font-body"
              >
                {readyDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.page_count} pgs)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={handleRunComparison}
            disabled={isCompareDisabled}
            className="w-full sm:w-auto px-5 py-2.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F27D26] hover:bg-[#ff8e38] text-black disabled:opacity-30 transition-all flex items-center justify-center gap-2 shadow-md shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing Matrix...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Run Comparative Matrix</span>
              </>
            )}
          </button>
        </div>

        {/* Notices & Errors */}
        {readyDocs.length < 2 && (
          <div className="mx-6 mt-4 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-center gap-2.5">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              The comparison matrix requires at least two processed documents. Upload another file or click "Load Sample Docs" to compare multiple documents.
            </span>
          </div>
        )}

        {errorMessage && (
          <div className="mx-6 mt-4 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={handleRunComparison}
              disabled={isCompareDisabled}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-[10px] font-bold uppercase tracking-wider text-rose-200 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Modal Body / Results */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-4">
              <div className="relative">
                <RotateCw className="w-8 h-8 text-[#F27D26] animate-spin" />
                <Sparkles className="w-4 h-4 text-white/80 absolute -top-1 -right-1" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-sm font-bold text-white uppercase tracking-wider">Cross-Referencing Document Corridors</p>
                <p className="text-xs text-white/50 font-body">Extracting themes, identifying consensus, and mapping divergent methodologies...</p>
              </div>
            </div>
          ) : comparison ? (
            <div className="space-y-6">
              {/* Executive Synthesis */}
              <div className="p-4 rounded-xl bg-[#141414] border border-white/10 space-y-2">
                <div className="text-[10px] font-bold text-[#F27D26] uppercase tracking-[0.2em] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Comparative Executive Synthesis</span>
                </div>
                <p className="text-xs text-white/80 leading-relaxed font-body">
                  {comparison.synthesis}
                </p>
              </div>

              {/* Core Overlapping Themes */}
              {comparison.coreThemes && comparison.coreThemes.length > 0 && (
                <div>
                  <div className="text-[10px] font-bold text-white/40 uppercase tracking-[0.2em] mb-3 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" />
                    <span>Intersecting Strategic Pillars</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {comparison.coreThemes.map((theme, i) => (
                      <span
                        key={i}
                        className="px-3 py-1.5 rounded-full text-xs bg-white/5 border border-white/10 text-white/90 font-medium"
                      >
                        {theme}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Methodology Matrix */}
              {comparison.methodologyComparison && comparison.methodologyComparison.length > 0 && (
                <div className="space-y-3">
                  <div className="text-[10px] font-bold text-white/40 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <GitCompare className="w-3.5 h-3.5" />
                    <span>Approach & Framework Matrix</span>
                  </div>
                  <div className="space-y-3">
                    {comparison.methodologyComparison.map((m, i) => (
                      <div key={i} className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
                        <div className="text-xs font-bold text-white uppercase tracking-wide flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[#F27D26]" />
                          {m.aspect}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="p-3 rounded-xl bg-[#181818] border border-white/10">
                            <div className="text-[9px] font-bold uppercase tracking-wider text-[#F27D26] mb-1">Document A Approach:</div>
                            <div className="text-white/70 text-[11px] font-body">{m.docA}</div>
                          </div>
                          <div className="p-3 rounded-xl bg-[#181818] border border-white/10">
                            <div className="text-[9px] font-bold uppercase tracking-wider text-white/50 mb-1">Document B Approach:</div>
                            <div className="text-white/70 text-[11px] font-body">{m.docB}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Similarities & Differences */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Similarities */}
                <div className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
                  <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Key Common Ground ({comparison.similarities?.length || 0})</span>
                  </div>
                  <div className="space-y-2.5">
                    {comparison.similarities && comparison.similarities.length > 0 ? (
                      comparison.similarities.map((sim, i) => (
                        <div key={i} className="text-xs text-white/80 p-3 rounded-xl bg-[#161616] border border-white/10 space-y-1">
                          <div className="font-bold text-white uppercase tracking-wide text-xs">{sim.topic}</div>
                          <p className="text-[11px] text-white/60 font-body">{sim.details}</p>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-white/40 italic p-3">No direct commonalities detected.</div>
                    )}
                  </div>
                </div>

                {/* Differences */}
                <div className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
                  <div className="text-[10px] font-bold text-rose-400 uppercase tracking-[0.2em] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Contrasts & Variances ({comparison.differences?.length || 0})</span>
                  </div>
                  <div className="space-y-2.5">
                    {comparison.differences && comparison.differences.length > 0 ? (
                      comparison.differences.map((diff, i) => (
                        <div key={i} className="text-xs text-white/80 p-3 rounded-xl bg-[#161616] border border-white/10 space-y-1">
                          <div className="font-bold text-white uppercase tracking-wide text-xs">{diff.topic}</div>
                          <p className="text-[11px] text-white/60 font-body">{diff.details}</p>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-white/40 italic p-3">No conflicting stances identified.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-16 text-center space-y-3">
              <GitCompare className="w-10 h-10 text-white/20 mx-auto" />
              <p className="text-xs text-white/50 font-body">
                Select two distinct documents above and click <span className="text-[#F27D26] font-semibold">"Run Comparative Matrix"</span> to generate side-by-side analysis, common ground, and divergences.
              </p>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-[#080808] flex justify-end">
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
