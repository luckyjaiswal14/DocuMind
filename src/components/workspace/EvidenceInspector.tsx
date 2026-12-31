import React from 'react';
import {
  ShieldCheck,
  FileText,
  AlertTriangle,
  Calculator,
  ExternalLink,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Layers,
} from 'lucide-react';
import { Citation, Message, DocumentItem } from '../../types';

interface EvidenceInspectorProps {
  selectedMessage: Message | null;
  documents: DocumentItem[];
  onNavigateToPage: (docId: string, pageNumber: number, citation?: import("../../types").Citation) => void;
}

export const EvidenceInspector: React.FC<EvidenceInspectorProps> = ({
  selectedMessage,
  documents,
  onNavigateToPage,
}) => {
  if (!selectedMessage || selectedMessage.role !== 'assistant') {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center text-white/40 bg-[#0a0a0a]">
        <ShieldCheck className="w-12 h-12 text-white/20 mb-3" />
        <div className="text-sm font-bold text-white uppercase tracking-wider">Evidence Inspector</div>
        <p className="text-xs text-white/50 mt-1 max-w-xs font-body leading-relaxed">
          Click on any assistant answer or citation badge to inspect claims, supporting excerpts, arithmetic evaluations, and source citations.
        </p>
      </div>
    );
  }

  const { verification, citations, calculations, conflicts, evidenceStrength } = selectedMessage;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0a0a0a]">
      {/* Inspector Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#F27D26]" />
          <h3 className="font-bold text-[10px] uppercase tracking-[0.2em] text-white">
            EVIDENCE AUDIT
          </h3>
        </div>

        {/* Evidence Strength Pill */}
        <span
          className={`text-[9px] px-3 py-1 rounded-full font-bold uppercase tracking-wider border flex items-center gap-1.5 ${
            evidenceStrength === 'strong'
              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/40'
              : evidenceStrength === 'limited'
              ? 'bg-amber-950/60 text-amber-400 border-amber-500/40'
              : 'bg-rose-950/60 text-rose-400 border-rose-500/40'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              evidenceStrength === 'strong'
                ? 'bg-emerald-400'
                : evidenceStrength === 'limited'
                ? 'bg-amber-400'
                : 'bg-rose-400'
            }`}
          />
          {evidenceStrength === 'strong'
            ? 'Strong Evidence'
            : evidenceStrength === 'limited'
            ? 'Limited Evidence'
            : 'Insufficient Evidence'}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Verification Summary */}
        {verification && (
          <div className="p-3.5 rounded-xl bg-[#121212] border border-white/10 text-xs text-white/80">
            <div className="font-bold text-white mb-1.5 flex items-center gap-1.5 text-[10px] uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#F27D26]" />
              <span>Grounding Summary</span>
            </div>
            <p className="text-[11px] text-white/60 leading-relaxed font-body">{verification.explanation}</p>
          </div>
        )}

        {/* Conflicts Alert if Present */}
        {conflicts && conflicts.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Cross-Document Conflict</span>
            </div>
            {conflicts.map((conf, idx) => (
              <div key={idx} className="text-[11px] text-white/80 space-y-1 bg-black/60 p-2.5 rounded-lg border border-white/5">
                <div className="font-bold text-amber-300 uppercase tracking-wide text-[10px]">{conf.topic}</div>
                <div className="text-white/60 text-[10px] font-body">
                  <span className="text-white font-semibold">"{conf.documentA}" (p. {conf.pageA}):</span>{' '}
                  {conf.statementA}
                </div>
                <div className="text-white/60 text-[10px] font-body">
                  <span className="text-white font-semibold">"{conf.documentB}" (p. {conf.pageB}):</span>{' '}
                  {conf.statementB}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Deterministic Arithmetic Breakout */}
        {calculations && calculations.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#14100c] border border-[#F27D26]/40 space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#F27D26]">
              <Calculator className="w-3.5 h-3.5" />
              <span>Deterministic Arithmetic Check</span>
            </div>
            {calculations.map((calc, idx) => (
              <div key={idx} className="p-2.5 rounded-lg bg-black/60 border border-white/10 text-xs">
                <div className="font-mono text-white/90 text-[11px] font-semibold">
                  {calc.expression} = <span className="text-[#F27D26] font-bold">{calc.calculatedResult}</span>
                </div>
                <div className="text-[10px] text-white/50 mt-1 flex items-center justify-between font-mono">
                  <span className="truncate max-w-[160px]">{calc.originalEvidence}</span>
                  <button
                    onClick={() => {
                      const matches = citations?.filter(c=>c.document_name===calc.documentName && c.page_number===calc.pageNumber && c.quoted_text.includes(calc.originalEvidence) && calc.originalEvidence);
                      if(matches?.length!==1) return window.alert('Needs review · No unique citation.');
                      const [source]=matches;
                      onNavigateToPage(source.document_id,source.page_number,source);
                    }}
                    className="text-[#F27D26] hover:underline flex items-center gap-1 font-bold uppercase"
                  >
                    <span>View</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Claim-by-Claim Breakdown */}
        {verification?.claims && verification.claims.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[10px] font-bold text-white/40 uppercase tracking-[0.2em]">
              Claim Grounding Breakdown
            </div>
            <div className="space-y-2">
              {verification.claims.map((claim, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-xs ${
                    claim.isSupported
                      ? 'bg-[#121212] border-white/10'
                      : 'bg-rose-950/30 border-rose-500/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {claim.isSupported ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <div className="text-white text-xs font-semibold leading-relaxed font-body">
                        {claim.claim}
                      </div>
                      {claim.quotedEvidence && (
                        <div className="mt-2 p-2 rounded-lg bg-black/60 border border-white/5 text-[10px] text-white/60 font-mono italic">
                          "{claim.quotedEvidence}"
                        </div>
                      )}
                      {claim.documentName && (
                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#F27D26] font-mono">
                          <span className="truncate max-w-[180px]">
                            {claim.documentName} · p.{claim.pageNumber}
                          </span>
                          <button
                            onClick={() => {
                              const matches = citations?.filter(c=>c.document_name===claim.documentName && c.page_number===claim.pageNumber && c.source_tag===claim.citationId && claim.citationId);
                      if(matches?.length!==1) return window.alert('Needs review · No unique citation.');
                      const [source]=matches;
                      onNavigateToPage(source.document_id,source.page_number,source);
                            }}
                            className="hover:underline flex items-center gap-1 font-bold uppercase tracking-wider"
                          >
                            <span>Jump</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Source Citations List */}
        {citations && citations.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[10px] font-bold text-white/40 uppercase tracking-[0.2em] flex items-center justify-between">
              <span>Source Citations ({citations.length})</span>
            </div>
            <div className="space-y-2">
              {citations.map((cite) => (
                <div
                  key={cite.id}
                  className="p-3 rounded-xl bg-[#121212] border border-white/10 hover:border-[#F27D26]/40 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs font-bold text-white uppercase tracking-wide">
                    <div className="flex items-center gap-1.5 truncate">
                      <FileText className="w-3.5 h-3.5 text-[#F27D26] shrink-0" />
                      <span className="truncate">{cite.document_name}</span>
                    </div>
                    <span className="text-[10px] text-white/40 font-mono shrink-0">
                      Page {cite.page_number}
                    </span>
                  </div>

                  <p className="text-[11px] text-white/60 mt-1.5 line-clamp-3 leading-relaxed font-body">
                    {cite.quoted_text}
                  </p>

                  <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-white/10 text-[10px]">
                    {cite.confidence && (
                      <span className="text-white/40 font-mono">
                        Relevance: {cite.confidence}%
                      </span>
                    )}
                    <button
                      onClick={() => onNavigateToPage(cite.document_id, cite.page_number, cite)}
                      className="text-[#F27D26] hover:underline font-bold uppercase tracking-wider flex items-center gap-1 ml-auto"
                    >
                      <span>Open in Reader</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
