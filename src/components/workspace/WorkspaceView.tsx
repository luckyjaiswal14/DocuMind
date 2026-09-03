import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  FileText,
  Upload,
  Send,
  Sparkles,
  ShieldCheck,
  Search,
  BookOpen,
  Layers,
  ChevronDown,
  Trash2,
  ExternalLink,
  Brain,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Calculator,
  AlertTriangle,
  FileCheck,
  RefreshCw,
} from 'lucide-react';
import {
  Conversation,
  DocumentItem,
  Message,
  RetrievalScope,
  Workspace,
} from '../../types';
import { api } from '../../services/api';
import { EvidenceInspector } from './EvidenceInspector';
import { DocumentReader } from './DocumentReader';
import { formatBytes } from '../../lib/utils';

interface WorkspaceViewProps {
  workspace: Workspace | null;
  documents: DocumentItem[];
  initialSelectedDoc?: DocumentItem | null;
  onUploadClick: () => void;
  onRefreshDocuments: () => void;
  onDeleteDocument: (id: string) => void;
  onOpenSummarizeModal: (doc: DocumentItem) => void;
  onOpenInsightsModal: (doc: DocumentItem) => void;
  onOpenQuizModal: (doc: DocumentItem) => void;
  onOpenExtractModal: (doc: DocumentItem) => void;
  strictMode: boolean;
  onToggleStrictMode: () => void;
  onSeedDemo?: () => void;
  isSeeding?: boolean;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  workspace,
  documents,
  initialSelectedDoc,
  onUploadClick,
  onRefreshDocuments,
  onDeleteDocument,
  onOpenSummarizeModal,
  onOpenInsightsModal,
  onOpenQuizModal,
  onOpenExtractModal,
  strictMode,
  onToggleStrictMode,
  onSeedDemo,
  isSeeding,
}) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputQuery, setInputQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [streamingStatus, setStreamingStatus] = useState<string>('');
  const [isClearingChats, setIsClearingChats] = useState<boolean>(false);
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  
  // Chat Scope: 'all' (simultaneously search all docs in workspace) or 'single' (search only a particular document)
  const [chatScopeMode, setChatScopeMode] = useState<'all' | 'single'>('all');
  const [singleDocId, setSingleDocId] = useState<string | null>(null);
  
  // Right-hand Panel state
  const [rightPanelTab, setRightPanelTab] = useState<'inspector' | 'reader'>('inspector');
  const [inspectorMessage, setInspectorMessage] = useState<Message | null>(null);
  const [readerDocument, setReaderDocument] = useState<DocumentItem | null>(null);
  const [readerPage, setReaderPage] = useState<number>(1);
  const [highlightExcerpt, setHighlightExcerpt] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // When initialSelectedDoc changes, activate single document mode on that document
  useEffect(() => {
    if (initialSelectedDoc) {
      setReaderDocument(initialSelectedDoc);
      setReaderPage(1);
      setRightPanelTab('reader');
      setChatScopeMode('single');
      setSingleDocId(initialSelectedDoc.id);
    }
  }, [initialSelectedDoc]);

  // Ensure singleDocId stays valid if documents are deleted or modified
  useEffect(() => {
    if (chatScopeMode === 'single') {
      if (!singleDocId || !documents.some((d) => d.id === singleDocId)) {
        if (documents.length > 0) {
          setSingleDocId(documents[0].id);
        } else {
          setSingleDocId(null);
          setChatScopeMode('all');
        }
      }
    }
  }, [documents, chatScopeMode, singleDocId]);

  useEffect(() => {
    if (workspace?.id) {
      loadConversations(workspace.id);
    }
  }, [workspace?.id]);

  useEffect(() => {
    if (activeConversation?.id) {
      loadMessages(activeConversation.id);
    }
  }, [activeConversation?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  // Set default reader doc when documents change
  useEffect(() => {
    if (!readerDocument && documents.length > 0) {
      setReaderDocument(documents[0]);
    }
  }, [documents, readerDocument]);

  const loadConversations = async (wsId: string) => {
    try {
      const convs = await api.getConversations(wsId);
      setConversations(convs);
      if (convs.length > 0 && !activeConversation) {
        setActiveConversation(convs[0]);
      } else if (convs.length === 0) {
        // Create initial conversation
        const newConv = await api.createConversation(wsId, 'Research Discussion');
        setConversations([newConv]);
        setActiveConversation(newConv);
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  };

  const loadMessages = async (convId: string) => {
    try {
      const msgs = await api.getMessages(convId);
      setMessages(msgs);
      if (msgs.length > 0) {
        const lastAsst = msgs.slice().reverse().find((m) => m.role === 'assistant');
        if (lastAsst) setInspectorMessage(lastAsst);
      }
    } catch (err) {
      console.error('Failed to load messages:', err);
    }
  };

  const handleNewConversation = async () => {
    if (!workspace) return;
    try {
      const conv = await api.createConversation(workspace.id, 'New Grounded Thread');
      setConversations((prev) => [conv, ...prev]);
      setActiveConversation(conv);
      setMessages([]);
      setInspectorMessage(null);
    } catch (err) {
      console.error('Failed to create conversation:', err);
    }
  };

  const handleClearWorkspaceChats = async () => {
    if (!workspace) return;
    setIsClearingChats(true);
    try {
      await api.clearWorkspaceConversations(workspace.id);
      const fresh = await api.createConversation(workspace.id, 'Research Discussion');
      setConversations([fresh]);
      setActiveConversation(fresh);
      setMessages([]);
      setInspectorMessage(null);
      setShowClearConfirm(false);
    } catch (err: any) {
      console.error('Failed to clear workspace chats:', err);
    } finally {
      setIsClearingChats(false);
    }
  };

  const handleDeleteSingleConversation = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteConversation(convId);
      const remaining = conversations.filter((c) => c.id !== convId);
      if (remaining.length === 0 && workspace) {
        const fresh = await api.createConversation(workspace.id, 'Research Discussion');
        setConversations([fresh]);
        setActiveConversation(fresh);
        setMessages([]);
      } else {
        setConversations(remaining);
        if (activeConversation?.id === convId) {
          setActiveConversation(remaining[0]);
        }
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    }
  };

  const handleSendMessage = async (queryText?: string) => {
    const query = queryText || inputQuery;
    if (!query.trim() || isLoading || !workspace) return;

    setInputQuery('');
    setIsLoading(true);
    setStreamingText('');
    setStreamingStatus('Searching sources...');

    // Optimistic user message
    const tempUserMsg: Message = {
      id: `temp_${Date.now()}`,
      conversation_id: activeConversation?.id || '',
      role: 'user',
      content: query.trim(),
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    // Effective document filtering: either single doc, or all workspace documents simultaneously
    const docIdsToSend =
      chatScopeMode === 'single' && singleDocId ? [singleDocId] : undefined;

    try {
      const assistantMessage = await api.sendMessage({
        conversationId: activeConversation?.id || '',
        workspaceId: workspace.id,
        query: query.trim(),
        documentIds: docIdsToSend,
        strictMode,
        onChunk: (chunk) => {
          setStreamingStatus('');
          setStreamingText((prev) => prev + chunk);
        },
      });

      setMessages((prev) => [...prev.filter((m) => m.id !== tempUserMsg.id), tempUserMsg, assistantMessage]);
      setInspectorMessage(assistantMessage);
      setStreamingText('');
      setStreamingStatus('');
    } catch (err: any) {
      console.error('Chat error:', err);
      const errMsg: Message = {
        id: `err_${Date.now()}`,
        conversation_id: activeConversation?.id || '',
        role: 'assistant',
        content: `Error: ${err.message || "Could not complete request. Please verify your Gemini API key."}`,
        evidenceStrength: 'insufficient',
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
      setStreamingText('');
      setStreamingStatus('');
    }
  };

  const handleCitationClick = (docId: string, pageNumber: number, quotedText?: string) => {
    const doc = documents.find((d) => d.id === docId) || documents[0];
    if (doc) {
      setReaderDocument(doc);
      setReaderPage(pageNumber);
      if (quotedText) setHighlightExcerpt(quotedText);
      setRightPanelTab('reader');
    }
  };

  const quickPrompts = [
    { label: 'Summarize Document', prompt: 'Provide an executive summary of the uploaded document with key findings and structure.' },
    { label: 'Key Methodologies', prompt: 'What are the main technical methodologies and frameworks described in the documents?' },
    { label: 'Financial & Metrics', prompt: 'Extract all financial figures, budget numbers, and performance metrics mentioned across the sources.' },
    { label: 'Milestones & Deadlines', prompt: 'List all important timeline dates, milestones, and project deadlines with their exact source pages.' },
  ];

  return (
    <div className="flex-1 flex overflow-hidden w-full h-[calc(100vh-4rem)] bg-[#050505]">
      {/* ========================================================================= */}
      {/* LEFT PANEL: Documents Library & Scope Selection (w-80) */}
      {/* ========================================================================= */}
      <div className="w-80 border-r border-white/10 bg-[#0a0a0a] flex flex-col shrink-0 hidden md:flex">
        {/* Panel Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">
            <FileText className="w-4 h-4 text-[#F27D26]" />
            <span>Documents ({documents.length})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onRefreshDocuments}
              className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors"
              title="Refresh document list"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onUploadClick}
              className="px-3 py-1.5 rounded-full bg-[#F27D26] hover:bg-[#ff8e38] text-black text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all"
            >
              <Upload className="w-3 h-3" />
              <span>Upload</span>
            </button>
          </div>
        </div>

        {/* Scope Controller */}
        <div className="p-3 bg-[#0d0d0d] border-b border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/50">
            <span>Retrieval Scope</span>
            <span className="text-[#F27D26] font-mono">
              {chatScopeMode === 'all' ? `All (${documents.length})` : 'Single Doc'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <button
              onClick={() => setChatScopeMode('all')}
              className={`py-1.5 px-2 rounded-lg font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                chatScopeMode === 'all'
                  ? 'bg-[#F27D26] text-black shadow-sm font-black'
                  : 'bg-[#181818] text-white/60 hover:text-white border border-white/10'
              }`}
              title="Simultaneously chat with all documents in this workspace"
            >
              <Layers className="w-3 h-3" />
              <span>All ({documents.length})</span>
            </button>

            <button
              onClick={() => {
                setChatScopeMode('single');
                if (!singleDocId && documents.length > 0) {
                  setSingleDocId(documents[0].id);
                  setReaderDocument(documents[0]);
                }
              }}
              className={`py-1.5 px-2 rounded-lg font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                chatScopeMode === 'single'
                  ? 'bg-[#F27D26] text-black shadow-sm font-black'
                  : 'bg-[#181818] text-white/60 hover:text-white border border-white/10'
              }`}
              title="Chat with only a particular document"
            >
              <FileText className="w-3 h-3" />
              <span>Single Doc</span>
            </button>
          </div>

          <div className="text-[9px] text-white/40 leading-tight">
            {chatScopeMode === 'all'
              ? '⚡ All workspace documents will be searched together for answers.'
              : `🎯 Constrained to: ${documents.find((d) => d.id === singleDocId)?.name || 'Selected document'}`}
          </div>
        </div>

        {/* Document Items List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {documents.length === 0 ? (
            <div className="p-5 text-center text-white/40 text-xs">
              <FileText className="w-8 h-8 text-white/20 mx-auto mb-2" />
              <div className="font-bold text-white uppercase tracking-wider">Workspace is clean</div>
              <p className="text-[11px] text-white/50 mt-1 font-body">
                No documents found. Upload your files or load 4 sample documents (PDF, DOCX, TXT, MD) anytime.
              </p>
              <div className="flex flex-col gap-2 mt-4">
                <button
                  onClick={onUploadClick}
                  className="w-full py-2 rounded-full bg-white text-black text-[10px] font-bold uppercase tracking-wider hover:bg-white/90 transition-all cursor-pointer"
                >
                  Upload Document
                </button>
                {onSeedDemo && (
                  <button
                    onClick={onSeedDemo}
                    disabled={isSeeding}
                    className="w-full py-2 rounded-full bg-[#F27D26] hover:bg-[#ff8e38] text-black text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isSeeding ? 'Loading...' : 'Load Sample Docs (PDF, DOCX, TXT, MD)'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            documents.map((doc) => {
              const isSingleTarget = chatScopeMode === 'single' && singleDocId === doc.id;
              const isReaderActive = readerDocument?.id === doc.id;

              return (
                <div
                  key={doc.id}
                  className={`p-3 rounded-xl border transition-all ${
                    isSingleTarget
                      ? 'bg-[#18130d] border-[#F27D26] ring-1 ring-[#F27D26]/60 shadow-lg'
                      : isReaderActive
                      ? 'bg-[#161616] border-white/30'
                      : 'bg-[#101010] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        {isSingleTarget && (
                          <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-[#F27D26] text-black">
                            Chat Target
                          </span>
                        )}
                        <span className="uppercase font-bold text-[9px] text-[#F27D26] font-mono">
                          {doc.file_type}
                        </span>
                      </div>

                      <div
                        onClick={() => {
                          setReaderDocument(doc);
                          setReaderPage(1);
                          setRightPanelTab('reader');
                        }}
                        className="text-xs font-bold text-white hover:text-[#F27D26] truncate cursor-pointer uppercase tracking-wide"
                        title={doc.name}
                      >
                        {doc.name}
                      </div>

                      <div className="flex items-center gap-2 text-[10px] text-white/40 mt-1 font-mono">
                        <span>{doc.page_count} pgs</span>
                        <span>•</span>
                        <span>{formatBytes(doc.file_size)}</span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteDocument(doc.id);
                      }}
                      className="text-white/30 hover:text-rose-400 p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                      title="Delete document"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Scope Button & Document Actions */}
                  <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[10px]">
                    {isSingleTarget ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setChatScopeMode('all');
                        }}
                        className="text-[9px] font-bold text-white/50 hover:text-white uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                        title="Switch back to chatting with all documents"
                      >
                        <span>✓ Chatting here</span>
                        <span className="text-[#F27D26]">(reset)</span>
                      </button>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setChatScopeMode('single');
                          setSingleDocId(doc.id);
                          setReaderDocument(doc);
                        }}
                        className="text-[9px] font-bold text-[#F27D26] hover:underline uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                        title="Chat only with this document"
                      >
                        <span>🎯 Chat with doc</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1 text-white/60 font-bold uppercase text-[9px] tracking-wider">
                      <button
                        onClick={() => onOpenSummarizeModal(doc)}
                        className="hover:text-[#F27D26] px-1.5 py-0.5 rounded hover:bg-white/5"
                        title="Summarize"
                      >
                        Sum
                      </button>
                      <button
                        onClick={() => onOpenExtractModal(doc)}
                        className="hover:text-white px-1.5 py-0.5 rounded hover:bg-white/5"
                        title="Extract Entities"
                      >
                        Entities
                      </button>
                      <button
                        onClick={() => onOpenQuizModal(doc)}
                        className="hover:text-[#F27D26] px-1.5 py-0.5 rounded hover:bg-white/5"
                        title="Generate Quiz"
                      >
                        Quiz
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Threads Switcher */}
        <div className="p-4 border-t border-white/10 bg-[#080808]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold text-white/40 uppercase tracking-[0.2em]">
              Threads ({conversations.length})
            </span>
            <div className="flex items-center gap-2">
              {conversations.length > 0 && (
                <button
                  onClick={() => setShowClearConfirm(true)}
                  className="text-[10px] text-rose-400 hover:text-rose-300 hover:underline font-bold uppercase tracking-wider cursor-pointer"
                  title="Clear all past chats for this workspace"
                >
                  Clear
                </button>
              )}
              <button
                onClick={handleNewConversation}
                className="text-[10px] text-[#F27D26] hover:underline font-bold uppercase tracking-wider cursor-pointer"
              >
                + New
              </button>
            </div>
          </div>
          <div className="max-h-28 overflow-y-auto space-y-1">
            {conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors uppercase tracking-wide font-medium ${
                  activeConversation?.id === conv.id
                    ? 'bg-white text-black font-bold'
                    : 'text-white/60 hover:bg-white/5 hover:text-white'
                }`}
              >
                <button
                  onClick={() => setActiveConversation(conv)}
                  className="flex-1 text-left truncate pr-1"
                >
                  {conv.title}
                </button>
                <button
                  onClick={(e) => handleDeleteSingleConversation(conv.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-rose-500 transition-opacity text-white/40"
                  title="Delete thread"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CENTER PANEL: Grounded Intelligence Chat (flex-1) */}
      {/* ========================================================================= */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#050505]">
        {/* Chat Header Scope Bar */}
        <div className="h-12 border-b border-white/10 bg-[#0a0a0a] px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-white">
              {activeConversation?.title || 'RESEARCH THREAD'}
            </span>
            <span className="text-[10px] text-white/40 font-mono">
              ({messages.length} msgs)
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Retrieval Scope Mode Switcher */}
            <div className="flex items-center bg-[#141414] p-0.5 rounded-full border border-white/15 text-[10px]">
              <button
                onClick={() => setChatScopeMode('all')}
                className={`px-3 py-1 rounded-full font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                  chatScopeMode === 'all'
                    ? 'bg-white text-black shadow-sm font-black'
                    : 'text-white/60 hover:text-white'
                }`}
                title="Search and chat across all documents in this workspace simultaneously"
              >
                <Layers className="w-3 h-3 text-[#F27D26]" />
                <span>All Docs ({documents.length})</span>
              </button>

              <button
                onClick={() => {
                  setChatScopeMode('single');
                  if (!singleDocId && documents.length > 0) {
                    setSingleDocId(documents[0].id);
                    setReaderDocument(documents[0]);
                  }
                }}
                className={`px-3 py-1 rounded-full font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                  chatScopeMode === 'single'
                    ? 'bg-white text-black shadow-sm font-black'
                    : 'text-white/60 hover:text-white'
                }`}
                title="Search and chat with only a particular document"
              >
                <FileText className="w-3 h-3 text-[#F27D26]" />
                <span>Single Doc</span>
              </button>
            </div>

            {/* Dropdown if in Single Doc mode */}
            {chatScopeMode === 'single' && documents.length > 0 && (
              <select
                value={singleDocId || ''}
                onChange={(e) => {
                  setSingleDocId(e.target.value);
                  const chosen = documents.find((d) => d.id === e.target.value);
                  if (chosen) setReaderDocument(chosen);
                }}
                className="bg-[#161616] text-white border border-white/20 text-[10px] rounded-lg px-2.5 py-1 uppercase tracking-wide font-medium focus:outline-none focus:border-[#F27D26] max-w-[170px] truncate cursor-pointer"
                title="Selected document to chat with"
              >
                {documents.map((d) => (
                  <option key={d.id} value={d.id} className="bg-[#111] text-white">
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            <button
              onClick={onToggleStrictMode}
              className={`text-[9px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border flex items-center gap-1.5 transition-colors cursor-pointer ${
                strictMode
                  ? 'bg-emerald-950/50 text-emerald-400 border-emerald-500/40'
                  : 'bg-[#121212] text-white/50 border-white/15'
              }`}
            >
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              <span>Strict: {strictMode ? 'ON' : 'OFF'}</span>
            </button>

            {/* Clear Past Chats Button */}
            <button
              onClick={() => setShowClearConfirm(true)}
              className="text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border border-rose-500/30 text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Clear all past chats in this workspace"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Clear Chats</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 space-y-6">
          {messages.length === 0 && !streamingText && (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 max-w-xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-[#F27D26] mb-4 shadow-xl">
                <Brain className="w-7 h-7" />
              </div>
              <h2 className="text-2xl font-display font-black text-white uppercase tracking-wide">
                Grounded Document Intelligence
              </h2>
              <p className="text-xs text-white/60 mt-2 leading-relaxed font-body">
                Ask any question about your indexed documents. DocuMind extracts page-level citations, cross-checks numerical metrics deterministically, and validates claims.
              </p>

              {/* Quick Prompts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full mt-8">
                {quickPrompts.map((qp, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendMessage(qp.prompt)}
                    className="p-3.5 rounded-xl bg-[#0f0f0f] border border-white/10 hover:border-[#F27D26]/50 text-left transition-all group"
                  >
                    <div className="text-xs font-bold uppercase tracking-wider text-white group-hover:text-[#F27D26]">{qp.label}</div>
                    <div className="text-[11px] text-white/50 mt-1 line-clamp-1 font-body">
                      {qp.prompt}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';

            return (
              <div
                key={msg.id}
                className={`flex gap-3.5 max-w-3xl ${
                  isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold uppercase ${
                    isUser
                      ? 'bg-white text-black font-display font-black'
                      : 'bg-[#F27D26] text-black font-display font-black'
                  }`}
                >
                  {isUser ? 'U' : <Sparkles className="w-4 h-4 text-black" />}
                </div>

                {/* Bubble Container */}
                <div className="flex-1 space-y-2 min-w-0">
                  <div
                    className={`p-5 rounded-2xl text-xs leading-relaxed ${
                      isUser
                        ? 'bg-[#181818] border border-white/20 text-white shadow-lg'
                        : 'bg-[#0e0e0e] border border-white/10 text-white/90 shadow-2xl'
                    }`}
                  >
                    {/* Assistant Header Badge */}
                    {!isUser && (
                      <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-white/10 text-[10px]">
                        <span className="font-bold text-[#F27D26] flex items-center gap-1.5 uppercase tracking-wider">
                          <FileCheck className="w-3.5 h-3.5" />
                          <span>Grounded Answer</span>
                        </span>

                        {msg.evidenceStrength && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                              msg.evidenceStrength === 'strong'
                                ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/40'
                                : msg.evidenceStrength === 'limited'
                                ? 'bg-amber-950/60 text-amber-400 border-amber-500/40'
                                : 'bg-rose-950/60 text-rose-400 border-rose-500/40'
                            }`}
                          >
                            {msg.evidenceStrength === 'strong'
                              ? 'Strong evidence'
                              : msg.evidenceStrength === 'limited'
                              ? 'Limited evidence'
                              : 'Insufficient evidence'}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Markdown Content */}
                    <div className="prose prose-invert prose-xs max-w-none prose-p:my-1.5 prose-headings:text-white prose-ul:my-1.5 prose-li:my-0.5 font-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>

                    {/* Deterministic Arithmetic Breakout */}
                    {msg.calculations && msg.calculations.length > 0 && (
                      <div className="mt-3.5 p-3 rounded-xl bg-[#14100c] border border-[#F27D26]/40 text-xs">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#F27D26] mb-1.5">
                          <Calculator className="w-3.5 h-3.5" />
                          <span>Deterministic Arithmetic Check</span>
                        </div>
                        {msg.calculations.map((calc, i) => (
                          <div key={i} className="text-[11px] font-mono text-white/90">
                            {calc.expression} = <span className="text-[#F27D26] font-bold">{calc.calculatedResult}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Conflict Banner */}
                    {msg.conflicts && msg.conflicts.length > 0 && (
                      <div className="mt-3.5 p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 text-[11px] text-amber-200">
                        <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-400 mb-1 text-[10px]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Document Discrepancy Note</span>
                        </div>
                        {msg.conflicts.map((c, i) => (
                          <div key={i} className="text-white/70 text-[10px] font-body">
                            {c.summary}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Source Citations Badges */}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
                        <span className="text-[9px] text-white/40 uppercase font-bold tracking-[0.2em]">
                          Sources:
                        </span>
                        {msg.citations.map((cite) => (
                          <button
                            key={cite.id}
                            onClick={() =>
                              handleCitationClick(cite.document_id, cite.page_number, cite.quoted_text)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 hover:bg-[#F27D26]/20 border border-white/15 hover:border-[#F27D26]/40 text-[10px] text-white hover:text-[#F27D26] transition-all"
                          >
                            <FileText className="w-3 h-3 text-[#F27D26]" />
                            <span className="font-semibold uppercase tracking-wide truncate max-w-[130px]">
                              {cite.document_name}
                            </span>
                            <span className="text-white/50 font-mono">p.{cite.page_number}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Assistant Footer Action */}
                  {!isUser && (
                    <div className="flex items-center gap-2 text-[10px] text-white/40 px-2">
                      <button
                        onClick={() => {
                          setInspectorMessage(msg);
                          setRightPanelTab('inspector');
                        }}
                        className="hover:text-[#F27D26] flex items-center gap-1.5 font-bold uppercase tracking-wider transition-colors"
                      >
                        <ShieldCheck className="w-3 h-3 text-[#F27D26]" />
                        <span>Inspect Evidence & Claims</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Streaming Assistant Response */}
          {isLoading && (
            <div className="flex gap-3.5 max-w-3xl mr-auto">
              <div className="w-8 h-8 rounded-lg bg-[#F27D26] text-black flex items-center justify-center shrink-0 font-bold">
                <Sparkles className="w-4 h-4 animate-spin text-black" />
              </div>
              <div className="p-5 rounded-2xl bg-[#0e0e0e] border border-white/10 text-xs text-white/90 flex-1 space-y-2 shadow-2xl">
                {streamingStatus && (
                  <div className="flex items-center gap-2 text-[#F27D26] text-[11px] font-mono animate-pulse uppercase tracking-wider font-bold">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>{streamingStatus}</span>
                  </div>
                )}
                {streamingText && (
                  <div className="prose prose-invert prose-xs max-w-none font-body">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {streamingText}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Chat Input Box */}
        <div className="p-4 md:p-6 border-t border-white/10 bg-[#0a0a0a]">
          {/* Active Retrieval Scope Indicator */}
          {chatScopeMode === 'all' ? (
            <div className="flex items-center justify-between px-3.5 py-1.5 mb-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
              <div className="flex items-center gap-2 text-white/80 min-w-0">
                <Layers className="w-3.5 h-3.5 text-[#F27D26] shrink-0" />
                <span className="text-[11px] font-medium text-white/90 truncate">
                  Searching <strong className="text-white">all {documents.length} documents</strong> in this workspace simultaneously.
                </span>
              </div>
              {documents.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setChatScopeMode('single');
                    if (!singleDocId && documents.length > 0) setSingleDocId(documents[0].id);
                  }}
                  className="text-[10px] text-[#F27D26] hover:underline uppercase font-bold tracking-wider shrink-0 ml-2 cursor-pointer"
                >
                  Chat with 1 doc only →
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between px-3.5 py-1.5 mb-2.5 rounded-xl bg-[#F27D26]/10 border border-[#F27D26]/40 text-xs">
              <div className="flex items-center gap-2 text-white min-w-0">
                <FileText className="w-3.5 h-3.5 text-[#F27D26] shrink-0" />
                <span className="text-[11px] text-white/60 shrink-0">Constrained to:</span>
                <span className="text-[11px] font-bold text-[#F27D26] truncate">
                  {documents.find((d) => d.id === singleDocId)?.name || 'Selected Document'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setChatScopeMode('all')}
                className="text-[10px] text-white/90 hover:text-white uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 transition-all shrink-0 ml-2 cursor-pointer"
                title="Switch back to chatting with all documents together"
              >
                ✕ Switch to all docs
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="relative flex items-center rounded-2xl bg-[#121212] border border-white/15 focus-within:border-[#F27D26] shadow-2xl transition-colors"
          >
            <input
              type="text"
              placeholder="Ask a grounded question about your documents..."
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              disabled={isLoading}
              className="w-full px-5 py-3.5 bg-transparent text-xs text-white placeholder-white/40 focus:outline-none font-body"
            />

            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="m-2 p-2.5 rounded-xl bg-[#F27D26] hover:bg-[#ff8e38] text-black disabled:opacity-30 disabled:hover:bg-[#F27D26] transition-all shadow-md"
              title="Send grounded question"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="flex items-center justify-between text-[10px] text-white/40 mt-2.5 px-2 font-mono uppercase tracking-wider">
            <span>
              DocuMind validates claims against document excerpts before answering.
            </span>
            <span className="text-[#F27D26]">pgvector RAG</span>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RIGHT PANEL: Evidence Inspector & Document Reader (w-96) */}
      {/* ========================================================================= */}
      <div className="w-96 border-l border-white/10 bg-[#0a0a0a] flex flex-col shrink-0 hidden lg:flex">
        {/* Right Panel Tab Switcher */}
        <div className="h-12 border-b border-white/10 bg-[#080808] flex items-center px-4 gap-2">
          <button
            onClick={() => setRightPanelTab('inspector')}
            className={`flex-1 py-2 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
              rightPanelTab === 'inspector'
                ? 'bg-white text-black shadow-md'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Inspector</span>
          </button>

          <button
            onClick={() => setRightPanelTab('reader')}
            className={`flex-1 py-2 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
              rightPanelTab === 'reader'
                ? 'bg-white text-black shadow-md'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Reader</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-hidden bg-[#0a0a0a]">
          {rightPanelTab === 'inspector' ? (
            <EvidenceInspector
              selectedMessage={inspectorMessage}
              documents={documents}
              onNavigateToPage={(docId, pNum) => {
                const doc = documents.find((d) => d.id === docId) || documents[0];
                if (doc) {
                  setReaderDocument(doc);
                  setReaderPage(pNum);
                  setRightPanelTab('reader');
                }
              }}
            />
          ) : (
            <DocumentReader
              document={readerDocument}
              initialPage={readerPage}
              highlightText={highlightExcerpt}
            />
          )}
        </div>
      </div>

      {/* Clear Past Chats Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-[#0e0e0e] border border-rose-500/30 p-6 shadow-2xl">
            <div className="w-10 h-10 rounded-xl bg-rose-950/50 border border-rose-500/40 flex items-center justify-center text-rose-400 mb-4">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="font-display font-bold text-base text-white uppercase tracking-wider mb-2">
              Clear Workspace Chat History?
            </h3>
            <p className="text-xs text-white/60 leading-relaxed mb-6 font-body">
              Are you sure you want to delete all past conversations and messages in{' '}
              <span className="text-white font-bold">{workspace?.name || 'this workspace'}</span>?
              This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setShowClearConfirm(false)}
                disabled={isClearingChats}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white/60 hover:text-white hover:bg-white/10 transition-colors uppercase tracking-wider cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleClearWorkspaceChats}
                disabled={isClearingChats}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-rose-950/50 transition-all cursor-pointer"
              >
                {isClearingChats ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Clearing...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Yes, Clear All Chats</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
