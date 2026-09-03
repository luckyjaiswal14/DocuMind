import React, { useState, useRef } from 'react';
import {
  Upload,
  X,
  FileText,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Layers,
  Sparkles,
  FileCode,
} from 'lucide-react';
import { DocumentItem, ProcessingStatus } from '../../types';
import { api } from '../../services/api';
import { formatBytes } from '../../lib/utils';

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  onUploadSuccess: (doc?: DocumentItem) => void;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  isOpen,
  onClose,
  workspaceId,
  onUploadSuccess,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadStatus, setUploadStatus] = useState<ProcessingStatus | 'idle'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelected = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'docx', 'txt', 'md'].includes(ext || '')) {
      setErrorMessage('Unsupported file format. Please select a PDF, DOCX, TXT, or Markdown document.');
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      setErrorMessage('File size exceeds 30MB limit.');
      return;
    }
    setErrorMessage(null);
    setSelectedFile(file);
  };

  const handleStartUpload = async () => {
    if (!selectedFile) return;

    setIsUploading(true);
    setUploadStatus('uploading');
    setErrorMessage(null);

    try {
      const doc = await api.uploadDocument(selectedFile, workspaceId);
      setUploadStatus('ready');
      onUploadSuccess(doc);
      setTimeout(() => {
        onClose();
      }, 800);
    } catch (err: any) {
      console.error('Upload failed:', err);
      setUploadStatus('failed');
      setErrorMessage(err.message || 'Document upload and indexing failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const stages: Array<{ id: ProcessingStatus; label: string }> = [
    { id: 'uploading', label: 'Uploading File' },
    { id: 'extracting', label: 'Extracting Text & Pages' },
    { id: 'chunking', label: 'Semantic Chunking' },
    { id: 'embedding', label: 'Generating Embeddings' },
    { id: 'indexing', label: 'Indexing pgvector' },
    { id: 'ready', label: 'Ready for Grounded RAG' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0e0e0e] border border-white/15 shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#F27D26]" />
            <h3 className="font-bold text-xs uppercase tracking-wider text-white">Upload & Ingest Document</h3>
          </div>
          <button
            onClick={onClose}
            disabled={isUploading}
            className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/10 disabled:opacity-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Drag & Drop Target Area */}
          {!selectedFile ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleFileDrop}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-white/15 hover:border-[#F27D26] rounded-2xl p-8 text-center cursor-pointer bg-[#121212] hover:bg-[#161616] transition-all group"
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => e.target.files?.[0] && handleFileSelected(e.target.files[0])}
                accept=".pdf,.docx,.txt,.md"
                className="hidden"
              />

              <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 text-[#F27D26] flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition-transform shadow-lg">
                <Upload className="w-6 h-6" />
              </div>

              <div className="text-xs font-bold text-white uppercase tracking-wider">
                Drag and drop your file here, or <span className="text-[#F27D26] underline">browse</span>
              </div>
              <p className="text-[11px] text-white/50 mt-1 font-body">
                Supports PDF, DOCX, TXT, and Markdown (up to 30MB)
              </p>

              {/* Supported formats tags */}
              <div className="flex items-center justify-center gap-2 mt-4 text-[10px] font-mono text-white/60 uppercase font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-black border border-white/10">PDF</span>
                <span className="px-2.5 py-1 rounded-lg bg-black border border-white/10">DOCX</span>
                <span className="px-2.5 py-1 rounded-lg bg-black border border-white/10">TXT</span>
                <span className="px-2.5 py-1 rounded-lg bg-black border border-white/10">MD</span>
              </div>
            </div>
          ) : (
            /* Selected File Display & Stage Progress */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#141414] border border-white/15 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F27D26]/10 border border-[#F27D26]/30 flex items-center justify-center text-[#F27D26] font-mono text-xs font-bold shrink-0 uppercase">
                    {selectedFile.name.split('.').pop()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white uppercase tracking-wide truncate">
                      {selectedFile.name}
                    </div>
                    <div className="text-[11px] text-white/40 font-mono">
                      {formatBytes(selectedFile.size)}
                    </div>
                  </div>
                </div>

                {!isUploading && (
                  <button
                    onClick={() => {
                      setSelectedFile(null);
                      setUploadStatus('idle');
                    }}
                    className="text-white/40 hover:text-[#F27D26] text-[10px] font-bold uppercase tracking-wider"
                  >
                    Change
                  </button>
                )}
              </div>

              {/* Processing Pipeline Stages */}
              {isUploading || uploadStatus !== 'idle' ? (
                <div className="p-4 rounded-xl bg-[#121212] border border-white/10 space-y-3">
                  <div className="text-[10px] font-bold text-white uppercase tracking-[0.2em] flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#F27D26]" />
                    <span>Processing Pipeline</span>
                  </div>

                  <div className="space-y-2.5">
                    {stages.map((stg, idx) => {
                      const currentIndex = stages.findIndex((s) => s.id === uploadStatus);
                      const isCompleted = currentIndex > idx || uploadStatus === 'ready';
                      const isCurrent = uploadStatus === stg.id;

                      return (
                        <div key={stg.id} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2.5">
                            {isCompleted ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            ) : isCurrent ? (
                              <RefreshCw className="w-3.5 h-3.5 text-[#F27D26] animate-spin" />
                            ) : (
                              <div className="w-3.5 h-3.5 rounded-full border border-white/20" />
                            )}
                            <span
                              className={
                                isCompleted
                                  ? 'text-white/80 font-bold uppercase text-[10px] tracking-wider'
                                  : isCurrent
                                  ? 'text-[#F27D26] font-bold uppercase text-[10px] tracking-wider'
                                  : 'text-white/30 uppercase text-[10px] tracking-wider'
                              }
                            >
                              {stg.label}
                            </span>
                          </div>

                          {isCompleted && (
                            <span className="text-[9px] text-emerald-400 font-mono font-bold uppercase tracking-wider">Done</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-[#080808] flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            disabled={isUploading}
            className="px-4 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider text-white/50 hover:text-white hover:bg-white/5 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleStartUpload}
            disabled={!selectedFile || isUploading}
            className="px-5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F27D26] hover:bg-[#ff8e38] text-black disabled:opacity-30 shadow-md transition-all"
          >
            {isUploading ? 'Processing...' : 'Start Ingestion'}
          </button>
        </div>
      </div>
    </div>
  );
};
