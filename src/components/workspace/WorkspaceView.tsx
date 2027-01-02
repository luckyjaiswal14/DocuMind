import type { Citation as SourceCitation } from '../../types';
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
import { api, post } from '../../services/api';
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
  activeConversationId: string | null;
  /** Called when the server created or updated a conversation, so the sidebar list can refresh. */
  onConversationChanged: (conv?: Conversation) => void;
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
  activeConversationId,
  onConversationChanged,
}) => {
  // The sidebar owns the conversation list; this view only shows the active thread.
  const [localConversationId, setLocalConversationId] = useState<string | null>(activeConversationId);
  const activeConversation = localConversationId ? ({ id: localConversationId, title: '' } as Conversation) : null;
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputQuery, setInputQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [submissions,submitted]=useState<Record<string,string>>({});
  const [streamingText, setStreamingText] = useState<string>('');
  const [streamingStatus, setStreamingStatus] = useState<string>('');
  
  // Chat Scope: 'all' (simultaneously search all docs in workspace) or 'single' (search only a particular document)
  const [chatScopeMode, setChatScopeMode] = useState<'all' | 'single' | 'selected'>('all');
  const [selection,selectIds]=useState<string[]>([]);
  const [singleDocId, setSingleDocId] = useState<string | null>(null);
  
  // Right-hand Panel state
  const [sources,setSources]=useState(()=>window.matchMedia('(min-width: 1280px)').matches)
  const [rightPanelTab, setRightPanelTab] = useState<'inspector' | 'reader'>('reader');
  const [inspectorMessage, setInspectorMessage] = useState<Message | null>(null);
  const [readerDocument, setReaderDocument] = useState<DocumentItem | null>(null);
  const [readerPage, setReaderPage] = useState<number>(1);
  const [reference, setReference] = useState<SourceCitation>();

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // When initialSelectedDoc changes, activate single document mode on that document
  useEffect(() => {
    if (initialSelectedDoc) {
      setReference(undefined);setSources(true);setReaderDocument(initialSelectedDoc);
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

  // Follow the sidebar's selection (null = a fresh, unsaved conversation).
  useEffect(() => {
    setLocalConversationId(activeConversationId);
  }, [activeConversationId]);

  useEffect(() => {
    if (localConversationId) {
      loadMessages(localConversationId);
    } else {
      messageRequest.current++;
      setHistoryState('ready');
      setMessages([]);
      setInspectorMessage(null);
    }
  }, [localConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  function selectReader(doc: DocumentItem) {
    setReaderDocument(doc);
    setReaderPage(1);
    setReference(undefined);
    if (chatScopeMode === 'single') setSingleDocId(doc.id);
  }

  function useOpenDocument() {
    const doc = documents.find(d => d.id === readerDocument?.id) ?? documents[0];
    if (!doc) return;
    if (doc.id !== readerDocument?.id) selectReader(doc);
    setSingleDocId(doc.id);
    setChatScopeMode('single');
  }

  useEffect(() => {
    if (!readerDocument || !documents.some(d => d.id === readerDocument.id)) {
      setReaderDocument(documents[0] ?? null);
      setReaderPage(1);
      setReference(undefined);
    }
  }, [documents, readerDocument]);

  const [historyState, setHistoryState] = useState<'loading'|'error'|'ready'>('ready');
  const messageRequest = useRef(0);
  const loadMessages = async (convId: string) => {
    const request = ++messageRequest.current;
    setMessages([]);
    setInspectorMessage(null);
    setHistoryState('loading');
    try {
      const msgs = await api.getMessages(convId);
      if (request !== messageRequest.current) return;
      setHistoryState('ready');
      setMessages(msgs);
      if (msgs.length > 0) {
        const lastAsst = msgs.slice().reverse().find((m) => m.role === 'assistant');
        if (lastAsst) setInspectorMessage(lastAsst);
      }
    } catch (err) {
      if (request === messageRequest.current) setHistoryState('error');
    }
  };

  const handleSendMessage = async (queryText?: string) => {
    const query = queryText || inputQuery;
    if (!query.trim() || isLoading || !workspace) return;

    if(chatScopeMode==='selected'&&(!selection.length||selection.some(id=>!documents.some(d=>d.id===id)))){window.alert('Select available versions first.');return}
    const ready = documents.filter(doc => doc.processing_status === 'ready' &&
      (chatScopeMode === 'all' || (chatScopeMode === 'single' ? doc.id === singleDocId : selection.includes(doc.id))));
    const overview = /^(?:please\s+)?(?:(?:provide|give me|write|create|generate)\s+(?:an?\s+)?(?:executive\s+)?summary of|summari[sz]e)\s+(?:(?:the|this|my)\s+)?(?:uploaded\s+)?(?:document|book|pdf|file)(?: with key findings and structure)?[.!?]*$/i;
    if (ready.length === 1 && overview.test(query.trim())) {
      setInputQuery('');
      onOpenSummarizeModal(ready[0]);
      return;
    }
    setInputQuery('');
    setIsLoading(true);
    setStreamingText('');
    setStreamingStatus('Searching your documents…');

    const tempUserMsg: Message = {
      id: `temp_${Date.now()}`,
      conversation_id: localConversationId || '',
      role: 'user',
      content: query.trim(),
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    // Scope: one selected document, or every processed document in the workspace.
    const docIdsToSend = chatScopeMode==='selected'?selection:chatScopeMode === 'single' && singleDocId ? [singleDocId] : undefined;

    try {
      const result = await api.sendMessage({
        conversationId: localConversationId || undefined,
        workspaceId: workspace.id,
        query: query.trim(),
        documentIds: docIdsToSend,
        strictMode,
        onStatus: (status) => setStreamingStatus(status),
        onMeta: ({ conversation }) => {
          if (conversation) {
            setLocalConversationId(conversation.id);
            onConversationChanged(conversation);
          }
        },
        onChunk: (chunk) => {
          setStreamingStatus('');
          setStreamingText((prev) => prev + chunk);
        },
      });

      messageRequest.current++;
      setHistoryState('ready');
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserMsg.id && m.id !== result.userMessage?.id && m.id !== result.message.id),
        result.userMessage || tempUserMsg,
        result.message,
      ]);
      setInspectorMessage(result.message);
      onConversationChanged();
    } catch (err: any) {
      const errMsg: Message = {
        id: `err_${Date.now()}`,
        conversation_id: localConversationId || '',
        role: 'assistant',
        content: `**Could not complete the request.** ${err?.message || 'Please try again.'}`,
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

  const handleCitationClick = (docId: string, pageNumber: number, citation?: SourceCitation) => {
    const doc = documents.find((d) => d.id === docId);
    if (!doc) { window.alert('Source unavailable. Check access or refresh your library.'); return; }
    if (doc) {
      setReaderDocument(doc);
      setReaderPage(pageNumber);
      setSources(true);setReference(citation);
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
    <div className="dm-evidence flex-1 flex overflow-hidden w-full h-full bg-ink">
      {/* ========================================================================= */}
      {/* LEFT PANEL: Documents Library & Scope Selection (w-80) */}
      {/* ========================================================================= */}
      <div className="w-64 border-r border-white/10 bg-surface flex-col shrink-0 hidden min-[1480px]:flex">
        {/* Panel Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">
            <FileText className="w-4 h-4 text-accent" />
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
              className="px-3 py-1.5 rounded-full bg-accent hover:bg-accent-strong text-black text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all"
            >
              <Upload className="w-3 h-3" />
              <span>Upload</span>
            </button>
          </div>
        </div>

        {/* Scope Controller */}
        <div className="p-3 bg-surface border-b border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/50">
            <span>Retrieval Scope</span>
            <span className="text-accent font-mono">
              {chatScopeMode === 'all' ? `All (${documents.length})` : 'Single Doc'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <button
              onClick={() => setChatScopeMode('all')}
              className={`py-1.5 px-2 rounded-lg font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                chatScopeMode === 'all'
                  ? 'bg-accent text-black shadow-sm font-black'
                  : 'bg-raised-2 text-white/60 hover:text-white border border-white/10'
              }`}
              title="Simultaneously chat with all documents in this workspace"
            >
              <Layers className="w-3 h-3" />
              <span>All ({documents.length})</span>
            </button>

            <button
              onClick={useOpenDocument}
              className={`py-1.5 px-2 rounded-lg font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                chatScopeMode === 'single'
                  ? 'bg-accent text-black shadow-sm font-black'
                  : 'bg-raised-2 text-white/60 hover:text-white border border-white/10'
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
                Upload a searchable PDF or TXT file to start asking questions.
              </p>
              <div className="flex flex-col gap-2 mt-4">
                <button
                  onClick={onUploadClick}
                  className="w-full py-2 rounded-full bg-white text-black text-[10px] font-bold uppercase tracking-wider hover:bg-white/90 transition-all cursor-pointer"
                >
                  Upload Document
                </button>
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
                      ? 'bg-raised-2 border-accent ring-1 ring-accent/60 shadow-lg'
                      : isReaderActive
                      ? 'bg-surface border-white/30'
                      : 'bg-surface border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        {isSingleTarget && (
                          <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-accent text-black">
                            Chat Target
                          </span>
                        )}
                        <span className="uppercase font-bold text-[9px] text-accent font-mono">
                          {doc.file_type}
                        </span>
                      </div>

                      <div
                        onClick={() => {
                          selectReader(doc);
                          setSources(true);setRightPanelTab('reader');
                        }}
                        className="text-xs font-bold text-white hover:text-accent truncate cursor-pointer uppercase tracking-wide"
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
                        if (window.confirm(`Delete "${doc.name}"? Its file and search index will be removed.`)) onDeleteDocument(doc.id);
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
                        <span className="text-accent">(reset)</span>
                      </button>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setChatScopeMode('single');
                          setSingleDocId(doc.id);
                          selectReader(doc);
                        }}
                        className="text-[9px] font-bold text-accent hover:underline uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                        title="Chat only with this document"
                      >
                        <span>🎯 Chat with doc</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1 text-white/60 font-bold uppercase text-[9px] tracking-wider">
                      <button
                        onClick={() => onOpenSummarizeModal(doc)}
                        className="hover:text-accent px-1.5 py-0.5 rounded hover:bg-white/5"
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
                        className="hover:text-accent px-1.5 py-0.5 rounded hover:bg-white/5"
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

      </div>

      {/* ========================================================================= */}
      {/* CENTER PANEL: Grounded Intelligence Chat (flex-1) */}
      {/* ========================================================================= */}
      <div className="flex-1 flex flex-col overflow-hidden bg-ink">
        {/* Chat Header Scope Bar */}
        <button className="text-accent py-2 text-sm" aria-expanded={sources} onClick={()=>setSources(!sources)}>{sources?'Hide sources':'Sources'}</button>
        <div className="min-h-12 border-b border-white/10 bg-surface px-3 flex flex-wrap items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-white">
              {localConversationId ? 'Conversation' : 'New conversation'}
            </span>
            <span className="text-[10px] text-white/40 font-mono">
              ({messages.length} msgs)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Retrieval Scope Mode Switcher */}
            <div className="flex items-center bg-surface p-0.5 rounded-full border border-white/15 text-[10px]">
              <button
                onClick={() => setChatScopeMode('all')}
                className={`px-3 py-1 rounded-full font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                  chatScopeMode === 'all'
                    ? 'bg-white text-black shadow-sm font-black'
                    : 'text-white/60 hover:text-white'
                }`}
                title="Search and chat across all documents in this workspace simultaneously"
              >
                <Layers className="w-3 h-3 text-accent" />
                <span>All Docs ({documents.length})</span>
              </button>

              <button
                onClick={useOpenDocument}
                className={`px-3 py-1 rounded-full font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                  chatScopeMode === 'single'
                    ? 'bg-white text-black shadow-sm font-black'
                    : 'text-white/60 hover:text-white'
                }`}
                title="Search and chat with only a particular document"
              >
                <FileText className="w-3 h-3 text-accent" />
                <span>Single Doc</span>
              </button>
              <button aria-pressed={chatScopeMode==='selected'} className="px-2 py-1 rounded-full aria-pressed:bg-accent aria-pressed:text-black" onClick={()=>setChatScopeMode('selected')}>Select ({selection.length})</button>
            </div>

            {chatScopeMode==='selected'&&<div className="max-h-28 max-w-full overflow-y-auto text-xs">{documents.map(d=><label key={d.id} className="block"><input type="checkbox" checked={selection.includes(d.id)} onChange={e=>selectIds(e.target.checked?[...selection,d.id]:selection.filter(id=>id!==d.id))}/> {d.name} · v{d.revision}</label>)}</div>}
            {/* Dropdown if in Single Doc mode */}
            {chatScopeMode === 'single' && documents.length > 0 && (
              <select
                value={singleDocId || ''}
                onChange={(e) => {
                  setSingleDocId(e.target.value);
                  const chosen = documents.find((d) => d.id === e.target.value);
                  if (chosen) selectReader(chosen);
                }}
                className="bg-surface text-white border border-white/20 text-[10px] rounded-lg px-2.5 py-1 uppercase tracking-wide font-medium focus:outline-none focus:border-accent max-w-[170px] truncate cursor-pointer"
                title="Selected document to chat with"
              >
                {documents.map((d) => (
                  <option key={d.id} value={d.id} className="bg-surface text-white">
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
                  : 'bg-surface text-white/50 border-white/15'
              }`}
            >
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              <span>Strict: {strictMode ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 space-y-6">
          {historyState === 'loading' && <p role="status">Opening conversation…</p>}
          {historyState === 'error' && localConversationId && <p role="alert">Conversation unavailable. <button className="text-accent" onClick={()=>loadMessages(localConversationId)}>Retry</button></p>}
          {historyState === 'ready' && messages.length === 0 && !streamingText && (
            <div className="min-h-full flex flex-col items-center justify-center text-center p-6 max-w-xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-accent mb-4 shadow-xl">
                <Brain className="w-7 h-7" />
              </div>
              <h2 className="text-2xl font-display font-black text-white uppercase tracking-wide">
                Ask a question. Go straight to the source.
              </h2>
              <p className="text-xs text-white/60 mt-2 leading-relaxed font-body">
                See the page, the passage, and the version behind the answer.
              </p>

              {/* Quick Prompts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full mt-8">
                {quickPrompts.map((qp, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendMessage(qp.prompt)}
                    className="p-3.5 rounded-xl bg-surface border border-white/10 hover:border-accent/50 text-left transition-all group"
                  >
                    <div className="text-xs font-bold uppercase tracking-wider text-white group-hover:text-accent">{qp.label}</div>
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
                  isUser ? 'research-question' : 'research-answer'
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold uppercase ${
                    isUser
                      ? 'bg-white text-black font-display font-black'
                      : 'bg-accent text-black font-display font-black'
                  }`}
                >
                  {isUser ? 'U' : <Sparkles className="w-4 h-4 text-black" />}
                </div>

                {/* Bubble Container */}
                <div className="flex-1 space-y-2 min-w-0">
                  <div
                    className={`p-5 rounded-2xl text-base leading-relaxed ${
                      isUser
                        ? 'bg-raised-2 border border-white/20 text-white shadow-lg'
                        : 'bg-surface border border-white/10 text-white/90 shadow-2xl'
                    }`}
                  >
                    {/* Assistant Header Badge */}
                    {!isUser && (
                      <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-white/10 text-[10px]">
                        <span className="font-bold text-accent flex items-center gap-1.5 uppercase tracking-wider">
                          <FileCheck className="w-3.5 h-3.5" />
                          <span>{msg.isRefusal ? 'Insufficient evidence' : 'Answer'}</span>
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
                      {msg.selectionModel?<div className="whitespace-pre-wrap">{msg.content.split(/(\[S\d+\])/g).map((part, i) => {
                        const cite = msg.citations?.find(c => '[' + c.source_tag + ']' === part);
                        return cite ? (
                          <button key={i} className="text-accent text-xs underline underline-offset-2"
                            title={cite.quoted_text}
                            aria-label={cite.source_tag + ', ' + cite.document_name + ', page ' + cite.page_number}
                            onClick={() => handleCitationClick(cite.document_id, cite.page_number, cite)}>
                            {part}
                          </button>
                        ) : part;
                      })}</div>:<ReactMarkdown components={{img:()=>null}} remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>}
                    </div>

                    {!!msg.verification?.claims?.length && (
                      <details className="dm-claims">
                        <summary>Inspect evidence · {msg.verification.claims.length} checks</summary>
                        <p>{msg.verification.explanation}</p>
                        {msg.verification.claims.map((claim,i)=>{
                          const cite = msg.citations?.find(c=>claim.citationId && (c.source_tag===claim.citationId || c.id===claim.citationId));
                          const doc = documents.find(d=>d.id===cite?.document_id);
                          return <article key={i}>
                            <strong className={claim.isSupported?'text-success':'text-warning'}>
                              {claim.isSupported?'Supported by automated check':msg.selectionModel?'Needs review':'Unsupported'}
                            </strong>
                            <p>{claim.claim}</p>
                            {claim.contradictionNote && <small>{claim.contradictionNote}</small>}
                            {cite && doc ? <button onClick={()=>handleCitationClick(doc.id,cite.page_number,cite)}>
                              <b>{cite.source_tag} · {doc.name} · v{doc.revision??'—'} · p. {cite.page_number}</b>
                              <q>{cite.quoted_text}</q>
                            </button> : <small>Source unavailable</small>}
                          </article>
                        })}
                      </details>
                    )}
                    {/* Deterministic Arithmetic Breakout */}
                    {msg.calculations && msg.calculations.length > 0 && (
                      <div className="mt-3.5 p-3 rounded-xl bg-raised-2 border border-accent/40 text-xs">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-accent mb-1.5">
                          <Calculator className="w-3.5 h-3.5" />
                          <span>Arithmetic recomputed</span>
                        </div>
                        {msg.calculations.map((calc, i) => (
                          <div key={i} className="text-[11px] font-mono text-white/90">
                            {calc.expression} = <span className="text-accent font-bold">{calc.calculatedResult}</span>
                            {calc.isConsistent === false && (
                              <span className="ml-2 text-rose-400">(answer stated {calc.statedResult})</span>
                            )}
                            {calc.operandsInSources === false && (
                              <span className="ml-2 text-amber-400">(some numbers not found verbatim in sources)</span>
                            )}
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
                        {msg.selectionModel&&<button className="text-accent text-xs" disabled={!!submissions[msg.id]} onClick={async()=>{
                        submitted(s=>({...s,[msg.id]:'Saving…'}));
                        try{await post('/messages/'+msg.id+'/submit',{});submitted(s=>({...s,[msg.id]:'Saved in Evidence & review'}))}
                        catch(e){submitted(s=>({...s,[msg.id]:''}));window.alert(e instanceof Error?e.message:'Unable to save')}
                        }}>{submissions[msg.id]||'Submit exact quotes for review'}</button>}
                        {msg.citations.map((cite) => (
                          <button
                            key={cite.id}
                            onClick={() =>
                              handleCitationClick(cite.document_id, cite.page_number, cite)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 hover:bg-accent/20 border border-white/15 hover:border-accent/40 text-[10px] text-white hover:text-accent transition-all"
                          >
                            <FileText className="w-3 h-3 text-accent" />
                            <span className="font-semibold uppercase tracking-wide truncate max-w-[130px]">
                              {cite.source_tag} · {cite.document_name}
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
                          setSources(true);setRightPanelTab('inspector');
                        }}
                        className="hover:text-accent flex items-center gap-1.5 font-bold uppercase tracking-wider transition-colors"
                      >
                        <ShieldCheck className="w-3 h-3 text-accent" />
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
              <div className="w-8 h-8 rounded-lg bg-accent text-black flex items-center justify-center shrink-0 font-bold">
                <Sparkles className="w-4 h-4 animate-spin text-black" />
              </div>
              <div className="p-5 rounded-2xl bg-surface border border-white/10 text-xs text-white/90 flex-1 space-y-2 shadow-2xl">
                {streamingStatus && (
                  <div className="flex items-center gap-2 text-accent text-[11px] font-mono animate-pulse uppercase tracking-wider font-bold">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>{streamingStatus}</span>
                  </div>
                )}
                {streamingText && (
                  <div className="prose prose-invert prose-xs max-w-none font-body">
<div className="whitespace-pre-wrap">
                      {streamingText.replace(/\s*\[S\d+(?:\s*[,;]\s*S\d+)*\]/gi, '')}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Chat Input Box */}
        <div className="p-4 md:p-6 border-t border-white/10 bg-surface">
          {/* Active Retrieval Scope Indicator */}
          {chatScopeMode === 'all' ? (
            <div className="flex items-center justify-between px-3.5 py-1.5 mb-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
              <div className="flex items-center gap-2 text-white/80 min-w-0">
                <Layers className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="text-[11px] font-medium text-white/90 truncate">
                  Searching <strong className="text-white">all {documents.length} documents</strong> in this workspace simultaneously.
                </span>
              </div>
              {documents.length > 1 && (
                <button
                  type="button"
                  onClick={useOpenDocument}
                  className="text-[10px] text-accent hover:underline uppercase font-bold tracking-wider shrink-0 ml-2 cursor-pointer"
                >
                  Chat with 1 doc only →
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between px-3.5 py-1.5 mb-2.5 rounded-xl bg-accent/10 border border-accent/40 text-xs">
              <div className="flex items-center gap-2 text-white min-w-0">
                <FileText className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="text-[11px] text-white/60 shrink-0">Constrained to:</span>
                <span className="text-[11px] font-bold text-accent truncate">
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
            className="relative flex items-center rounded-2xl bg-surface border border-white/15 focus-within:border-accent shadow-2xl transition-colors"
          >
            <input
              type="text"
              placeholder="What would you like to check next?"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              disabled={isLoading}
              className="w-full px-5 py-3.5 bg-transparent text-base text-white placeholder-white/40 focus:outline-none font-body"
            />

            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="m-2 p-2.5 rounded-xl bg-accent hover:bg-accent-strong text-black disabled:opacity-30 disabled:hover:bg-accent transition-all shadow-md"
              title="Send grounded question"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="flex items-center justify-between text-[10px] text-white/40 mt-2.5 px-2 font-mono uppercase tracking-wider">
            <span>
              Answers are checked against the cited passages but can still be wrong. Open a source to confirm.
            </span>
            <span className="text-accent">hybrid search</span>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RIGHT PANEL: Evidence Inspector & Document Reader (w-96) */}
      {/* ========================================================================= */}
      <div className={`border-l border-white/10 bg-surface flex-col shrink-0 ${sources?'flex fixed inset-0 z-50 xl:static xl:w-[37vw] xl:max-w-[570px]':'hidden'}`}>
        <button className="order-last text-accent p-3 text-sm" onClick={()=>setSources(false)}>← Return to answer</button>
        {/* Right Panel Tab Switcher */}
        <div className="h-12 border-b border-white/10 bg-surface flex items-center px-4 gap-2">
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
            <span>{readerDocument?.file_type==='pdf'?'PDF Reader':'Reader'}</span>
          </button>
        </div>

        {rightPanelTab==='reader' && documents.length>0&&<select className="bg-surface border-b border-white/10 text-sm p-3" aria-label="Select source document" value={readerDocument?.id||''}
          onChange={e=>{const doc = documents.find(d => d.id === e.target.value); if (doc) selectReader(doc)}}>
          {documents.map(d=><option key={d.id} value={d.id}>{d.name} · v{d.revision||1}</option>)}
        </select>}
        {/* Tab Content */}
        <div className="flex-1 overflow-hidden bg-surface">
          {rightPanelTab === 'inspector' ? (
            <EvidenceInspector
              selectedMessage={inspectorMessage}
              documents={documents}
              onNavigateToPage={handleCitationClick}
            />
          ) : (
            <DocumentReader
              key={[readerDocument?.id,readerPage,reference?.id].join('/')}
              document={readerDocument}
              initialPage={readerPage}
              citation={reference?.document_id===readerDocument?.id && reference?.page_number===readerPage ? reference : undefined}
            />
          )}
        </div>
      </div>
    </div>
  );
};
