import React, { useState, useEffect } from 'react';
import {
  Settings,
  X,
  Database,
  Cpu,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  Layers,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const [healthData, setHealthData] = useState<any>(null);

  useEffect(() => {
    if (isOpen) {
      api.getHealth().then(setHealthData).catch(console.error);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-[#0e0e0e] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#F27D26]" />
            <h3 className="font-bold text-xs uppercase tracking-wider text-white">System Architecture & Engine Status</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Engine Status Card */}
          <div className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
            <div className="text-[10px] font-bold text-white uppercase tracking-[0.2em] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#F27D26]" />
              <span>AI Engine & Embedding Models</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                <div className="text-white/40 text-[10px] uppercase font-mono font-bold">Generation LLM</div>
                <div className="font-bold text-white uppercase tracking-wide mt-1">Gemini 3.7 Flash</div>
                <div className="text-[10px] text-emerald-400 mt-1.5 flex items-center gap-1 font-semibold uppercase tracking-wider">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Strict Grounded System Prompt</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/60 border border-white/10">
                <div className="text-white/40 text-[10px] uppercase font-mono font-bold">Dense Embeddings</div>
                <div className="font-bold text-white uppercase tracking-wide mt-1">text-embedding-004 (768-dim)</div>
                <div className="text-[10px] text-[#F27D26] mt-1.5 flex items-center gap-1 font-semibold uppercase tracking-wider">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>High Recall Semantic Mapping</span>
                </div>
              </div>
            </div>
          </div>

          {/* Supabase & pgvector Status Card */}
          <div className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
            <div className="text-[10px] font-bold text-white uppercase tracking-[0.2em] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#F27D26]" />
              <span>Database & Vector Store (Supabase pgvector)</span>
            </div>

            <p className="text-xs text-white/70 leading-relaxed font-body">
              DocuMind employs hybrid search combining cosine distance over vector embeddings with PostgreSQL Full-Text Search (FTS).
            </p>

            <div className="p-3 rounded-xl bg-black/80 border border-white/10 font-mono text-[11px] text-white/50 space-y-1">
              <div>• SQL Migration: <span className="text-[#F27D26]">/supabase/migrations/20260902_init_documind_schema.sql</span></div>
              <div>• Search Procedure: <span className="text-white">match_document_chunks()</span></div>
              <div>• Fallback Engine: <span className="text-emerald-400">In-Memory Active Buffer</span></div>
            </div>
          </div>

          {/* Verification Protocol Card */}
          <div className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
            <div className="text-[10px] font-bold text-white uppercase tracking-[0.2em] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Grounding & Refusal Policies</span>
            </div>

            <ul className="text-xs text-white/70 space-y-1.5 list-disc list-inside font-body">
              <li>Strict Evidence Mode enforces citation integrity for every sentence.</li>
              <li>Unverified claims trigger automatic refusal rather than hallucination.</li>
              <li>Mathematical statements undergo deterministic calculation evaluation.</li>
              <li>Cross-document discrepancies are flagged in real-time.</li>
            </ul>
          </div>
        </div>

        {/* Footer */}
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
