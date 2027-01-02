import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from './auth/AuthProvider';
import { isSupabaseConfigured } from './lib/supabase';
import { AuthScreen, ConfigMissingScreen } from './components/auth/AuthScreen';
import { Header } from './components/layout/Header';
import { Sidebar, type ActiveTab } from './components/layout/Sidebar';
import { DashboardHome } from './components/dashboard/DashboardHome';
import { DocumentUploadModal } from './components/documents/DocumentUploadModal';
import { NewWorkspaceModal } from './components/modals/NewWorkspaceModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { api } from './services/api';
import type { Conversation, DocumentItem, Workspace } from './types';

const Controls = React.lazy(() => import('./Controls').then(m => ({ default: m.Controls })));
const WorkspaceView = React.lazy(() => import('./components/workspace/WorkspaceView').then(m => ({ default: m.WorkspaceView })));
const DocumentLibraryView = React.lazy(() => import('./components/documents/DocumentLibraryView').then(m => ({ default: m.DocumentLibraryView })));
const SearchView = React.lazy(() => import('./components/search/SearchView').then(m => ({ default: m.SearchView })));
const InsightsHub = React.lazy(() => import('./components/insights/InsightsHub').then(m => ({ default: m.InsightsHub })));
const DocumentSummarizerModal = React.lazy(() => import('./components/intelligence/DocumentSummarizerModal').then(m => ({ default: m.DocumentSummarizerModal })));
const DocumentComparatorModal = React.lazy(() => import('./components/intelligence/DocumentComparatorModal').then(m => ({ default: m.DocumentComparatorModal })));
const EntityExtractorModal = React.lazy(() => import('./components/intelligence/EntityExtractorModal').then(m => ({ default: m.EntityExtractorModal })));
const QuizModal = React.lazy(() => import('./components/intelligence/QuizModal').then(m => ({ default: m.QuizModal })));
const InsightsModal = React.lazy(() => import('./components/intelligence/InsightsModal').then(m => ({ default: m.InsightsModal })));
class ViewBoundary extends React.Component<React.PropsWithChildren, {failed:boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section role="alert" className="m-auto p-6 bg-surface rounded-lg">
      <h2>Unable to open this view</h2>
      <p className="my-3 text-muted">Check your connection or reload to get the latest release.</p>
      <button className="outline" onClick={()=>location.reload()}>Reload DocuMind</button>
    </section>;
  }
}
const TAB_LABEL: Record<ActiveTab, string> = {
  controls:'Version history', review:'Reviews', runs:'Saved runs', activity:'Activity',
  dashboard: 'Overview',
  documents: 'Document library',
  recent: 'Recent documents',
  chat: 'Evidence workspace',
  insights: 'Insights',
  search: 'Search',
};

const firstWorkspaceByUser = new Map<string, Promise<Workspace>>();
const WS_KEY = 'documind.currentWorkspace'; // UI preference only; data always comes from the database.
const isBusy = (d: DocumentItem) => d.processing_status !== 'ready' && d.processing_status !== 'failed';

export default function App() {
  const [attempt, retry] = useState(0);
  const { user, loading, signOut, recovery, finishRecovery } = useAuth();

  if (!isSupabaseConfigured) return <ConfigMissingScreen />;
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-ink text-muted">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }
  if (!user) return <AuthScreen />;
  if(recovery)return <AuthScreen key="recovery" recovery onReset={finishRecovery}/>;
  return <Shell key={user.id + ":" + attempt} onRetry={() => retry(n => n + 1)} onSignOut={signOut} />;
}

function Shell({ onRetry, onSignOut }: { onRetry: () => void; onSignOut: () => Promise<void> }) {
  const { user, session } = useAuth();
  const [tab, setTab] = useState<ActiveTab>('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [currentWorkspace, setCurrentWorkspace] = useState<Workspace | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [strictMode, setStrictMode] = useState(true);
  const [exitState, setExitState] = useState<'idle' | 'pending' | 'error'>('idle');
  const handleSignOut = async () => {
    if (exitState === 'pending') return;
    setExitState('pending');
    try {
      await onSignOut();
      setExitState('idle');
    } catch {
      setExitState('error');
    }
  };
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [modalDoc, setModalDoc] = useState<DocumentItem | null>(null);
  const [modalType, setModalType] = useState<'summary' | 'insights' | 'quiz' | 'extract' | null>(null);
  const [readerDoc, setReaderDoc] = useState<DocumentItem | null>(null);

  const hydrated = useRef<string | null>(null);
  const driven = useRef(new Set<string>()); // documents whose ingestion this tab is already driving
  const bump = () => setRefreshKey((k) => k + 1);
  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  // ---------------------------------------------------------------- loading
  const refreshWorkspaces = useCallback(async () => {
    const list = await api.getWorkspaces();
    setWorkspaces(list);
    return list;
  }, []);

  const loadDocuments = useCallback(async (wsId: string) => {
    try {
      const list=await api.getDocuments(wsId);if(currentWorkspaceIdRef.current===wsId)setDocuments(list);
    } catch (e: any) {
      flash(e?.message || 'Could not refresh documents.');
    }
  }, []);

  const loadConversations = useCallback(async (wsId: string) => {
    try {
      const list=await api.getConversations(wsId);if(currentWorkspaceIdRef.current===wsId)setConversations(list);
    } catch {
      /* non-fatal: sidebar list simply stays as is */
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const started = performance.now();
    (async () => {
      try {
        const saved = localStorage.getItem(WS_KEY);
        const boot = await api.startWorkspace(saved, session ?? undefined, controller.signal);
        if (!active) return;
        let list = boot.workspaces;
        if (list.length === 0) {
          // Shared promise: React StrictMode runs effects twice in dev and must not create two workspaces.
          const uid = user?.id ?? '';
          if (!firstWorkspaceByUser.has(uid)) firstWorkspaceByUser.set(uid, api.createWorkspace('My workspace', 'Your first workspace.'));
          const first = await firstWorkspaceByUser.get(uid)!;
          list = [first];
        }
        if (!active) return;
        const selected = list.find(w => w.id === saved) || list[0];
        setWorkspaces(list);
        if (boot.initial && boot.initial.id === selected.id) {
          hydrated.current = selected.id;
          setDocuments(boot.initial.documents);
          setConversations(boot.initial.conversations);
        }
        setCurrentWorkspace(selected);
        // Local timing only. Navigation includes asset loading and session restoration.
        performance.clearMeasures('dm-workspace');
        performance.measure('dm-workspace', { start: started });
      } catch (e: any) {
        if (active) setBootError(e?.message || 'Could not load your workspaces.');
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [user?.id]);

  useEffect(() => {
    if (!currentWorkspace) return;
    localStorage.setItem(WS_KEY, currentWorkspace.id);
    if (hydrated.current === currentWorkspace.id) {
      hydrated.current = null;
      return;
    }
    let active = true;
    const id = currentWorkspace.id;
    setBooting(true);
    const controller = new AbortController();
    api.startWorkspace(id, undefined, controller.signal).then(({ workspaces, initial }) => {
      if (!active) return;
      const selected = workspaces.find(w => w.id === id);
      if (!selected || initial?.id !== id) {
        throw new Error('Workspace unavailable. Retry to refresh your access.');
      }
      setWorkspaces(workspaces);
      setCurrentWorkspace(selected);
      setDocuments(initial.documents);
      setConversations(initial.conversations);
    }).catch(error => {
      if (active) setBootError(error?.message || 'Could not load this workspace.');
    }).finally(() => {
      if (active) setBooting(false);
    });
    return () => { active = false; controller.abort(); };
  }, [currentWorkspace?.id]);

  // Discard previously rendered content if a workspace grant or source disappears.
  useEffect(()=>{
    if(!currentWorkspace)return
    let alive=true
    let syncing = false;
    const sync=async()=>{
      if (syncing) return;
      syncing = true;
      try{
        const [grants, sources] = await Promise.allSettled([
          api.getWorkspaces(), api.getDocuments(currentWorkspace.id),
        ]);
        if(!alive)return
        // A removed membership must clear the screen even if the documents request fails.
        if (grants.status === 'fulfilled') {
          const active = grants.value.find(w => w.id === currentWorkspace.id);
          if (!active) return window.location.reload();
          setWorkspaces(grants.value);
          setCurrentWorkspace(prev => prev?.id === active.id && prev.role !== active.role ? active : prev);
        }
        if (sources.status === 'fulfilled' && documents.some(d =>
          d.processing_status === 'ready' && !sources.value.some(row => row.id === d.id)
        )) window.location.reload();
      } finally { syncing = false; }
    }
    const handle=setInterval(sync,30000)
    window.addEventListener('focus',sync)
    return ()=>{alive=false;clearInterval(handle);window.removeEventListener('focus',sync)}
  },[currentWorkspace?.id,documents])

  // Real status polling: refetch while anything is processing.
  const anyBusy = documents.some(isBusy);
  useEffect(() => {
    if (!currentWorkspace || !anyBusy) return;
    const t = window.setInterval(() => loadDocuments(currentWorkspace.id), 2500);
    return () => window.clearInterval(t);
  }, [anyBusy, currentWorkspace?.id, loadDocuments]);

  // Resume ingestion for documents left unfinished (e.g. the tab was closed mid-upload).
  useEffect(() => {
    for (const d of documents) {
      if (isBusy(d) && !driven.current.has(d.id)) {
        driven.current.add(d.id);
        api
          .finishProcessing(d.id, onDocumentUpdate)
          .catch(() => undefined)
          .finally(() => driven.current.delete(d.id));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documents]);

  const onDocumentUpdate = useCallback((doc: DocumentItem) => {
    driven.current.add(doc.id);
    setDocuments((prev) => {
      if (doc.workspace_id !== currentWorkspaceIdRef.current) return prev;
      const exists = prev.some((d) => d.id === doc.id);
      return exists ? prev.map((d) => (d.id === doc.id ? { ...d, ...doc } : d)) : [doc, ...prev];
    });
    if (doc.processing_status === 'ready' || doc.processing_status === 'failed') {
      driven.current.delete(doc.id);
      refreshWorkspaces().catch(() => undefined);
      bump();
    }
  }, [refreshWorkspaces]);
  const currentWorkspaceIdRef = useRef<string | undefined>(undefined);
  currentWorkspaceIdRef.current = currentWorkspace?.id;

  // ---------------------------------------------------------------- actions
  const selectWorkspace = (ws: Workspace) => {
    if (ws.id === currentWorkspace?.id) return;
    setBooting(true);
    setModalDoc(null);setModalType(null);setCompareOpen(false);setSearchQuery('');
    setDocuments([]);setConversations([]);setCurrentWorkspace(ws);
    setActiveConversationId(null);
    setReaderDoc(null);
  };

  const createdWorkspace = (ws: Workspace) => {
    setWorkspaces((prev) => [...prev, ws]);
    selectWorkspace(ws);
  };

  const renameWorkspace = async (id: string, name: string) => {
    try {
      const updated = await api.renameWorkspace(id, name);
      setWorkspaces((prev) => prev.map((w) => (w.id === id ? { ...w, name: updated.name } : w)));
      setCurrentWorkspace((cur) => (cur?.id === id ? { ...cur, name: updated.name } : cur));
    } catch (e: any) {
      flash(e?.message || 'Could not rename workspace.');
    }
  };

  const deleteWorkspace = async (id: string) => {
    try {
      await api.deleteWorkspace(id);
      let list = (await refreshWorkspaces()).filter((w) => w.id !== id);
      if (list.length === 0) {
        const fresh = await api.createWorkspace('My workspace', 'Your first workspace.');
        list = [fresh];
        setWorkspaces(list);
      }
      if (currentWorkspace?.id === id) selectWorkspace(list[0]);
      bump();
    } catch (e: any) {
      flash(e?.message || 'Could not delete workspace.');
    }
  };

  const deleteDocument = async (id: string) => {
    try {
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      if (readerDoc?.id === id) setReaderDoc(null);
      await api.deleteDocument(id);
      refreshWorkspaces().catch(() => undefined);
      bump();
    } catch (e: any) {
      flash(e?.message || 'Could not delete the document.');
      if (currentWorkspace) loadDocuments(currentWorkspace.id);
    }
  };

  const retryDocument = (doc: DocumentItem) => {
    driven.current.add(doc.id);
    api
      .finishProcessing(doc.id, onDocumentUpdate)
      .catch((e) => flash(e?.message || 'Retry failed.'))
      .finally(() => driven.current.delete(doc.id));
  };

  const downloadDocument = async (doc: DocumentItem) => {
    try {
      window.open(await api.getDocumentDownloadUrl(doc.id), '_blank', 'noopener');
    } catch (e: any) {
      flash(e?.message || 'Could not create a download link.');
    }
  };

  const newConversation = () => {
    setActiveConversationId(null);
    setTab('chat');
  };
  const selectConversation = (id: string) => {
    setActiveConversationId(id);
    setTab('chat');
  };
  const renameConversation = async (id: string, title: string) => {
    try {
      await api.renameConversation(id, title);
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    } catch (e: any) {
      flash(e?.message || 'Could not rename the conversation.');
    }
  };
  const deleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) setActiveConversationId(null);
      bump();
    } catch (e: any) {
      flash(e?.message || 'Could not delete the conversation.');
    }
  };
  const conversationChanged = (conv?: Conversation) => {
    if (conv) setActiveConversationId(conv.id);
    if (currentWorkspace) loadConversations(currentWorkspace.id);
    bump();
  };

  const openDoc = (doc: DocumentItem) => {
    setReaderDoc({ ...doc });
    setTab('chat');
  };
  const openTool = (doc: DocumentItem, type: 'summary' | 'insights' | 'quiz' | 'extract') => {
    setModalDoc(doc);
    setModalType(type);
  };
  const closeTool = () => {
    setModalType(null);
    setModalDoc(null);
  };

  const readyDocs = useMemo(() => documents.filter((d) => d.processing_status === 'ready'), [documents]);
  const crumbs = [currentWorkspace?.name || 'DocuMind', TAB_LABEL[tab]];

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!booting) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 3500);
    return () => clearTimeout(timer);
  }, [booting]);

  if (booting) {
    return (
      <div className="h-full flex items-center justify-center bg-ink text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> {slow ? 'Still connecting to your workspace…' : 'Loading your workspace…'}
        {slow && <button type="button" onClick={onRetry} className="rounded-lg border px-3 py-2 text-sm">Retry</button>}
      </div>
    );
  }
  if (bootError) {
    return (
      <div className="h-full flex items-center justify-center bg-ink text-white p-6">
        <div className="max-w-md text-center space-y-3">
          <p className="text-danger text-sm" role="alert">{bootError}</p>
          <button onClick={onRetry} className="rounded-lg bg-accent text-black text-sm font-medium px-4 py-2">Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex bg-ink text-white overflow-hidden">
      <Sidebar userId={user?.id}
        activeTab={tab}
        onTabChange={setTab}
        onOpenSettings={() => setSettingsOpen(true)}
        documentCount={documents.length}
        workspaces={workspaces}
        currentWorkspace={currentWorkspace}
        onSelectWorkspace={selectWorkspace}
        onCreateWorkspace={() => setNewWsOpen(true)}
        onRenameWorkspace={renameWorkspace}
        onDeleteWorkspace={deleteWorkspace}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={selectConversation}
        onNewConversation={newConversation}
        onRenameConversation={renameConversation}
        onDeleteConversation={deleteConversation}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          crumbs={crumbs}
          user={user}
          onMenu={() => setMobileOpen(true)}
          onUpload={() => currentWorkspace?.user_id===user?.id ? setUploadOpen(true) : flash('Only the workspace admin can upload files.')}
          onSearch={(q) => {
            setSearchQuery(q);
            setTab('search');
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onSignOut={handleSignOut}
          canUpload={!!currentWorkspace && currentWorkspace.user_id===user?.id}
        />

        <main className="flex-1 min-h-0 flex overflow-hidden">
          <ViewBoundary key={tab}><React.Suspense fallback={<div role="status" className="m-auto text-muted">Loading view…</div>}>
          {['controls','review','runs'].includes(tab) && currentWorkspace && <Controls initialTab={tab==='controls'?'Versions':tab==='runs'?'Runs':'Reviews'} key={currentWorkspace.id+tab} workspace={currentWorkspace} userId={user!.id} onRole={role => {
              const id = currentWorkspace.id;
              if (currentWorkspaceIdRef.current !== id) return;
              setCurrentWorkspace(prev => prev?.id === id && prev.role !== role ? { ...prev, role } : prev);
              setWorkspaces(list => list.some(w => w.id === id && w.role !== role)
                ? list.map(w => w.id === id ? { ...w, role } : w)
                : list);
            }} refresh={() => {
              void loadDocuments(currentWorkspace.id);
              void loadConversations(currentWorkspace.id);
              void refreshWorkspaces().catch(() => flash('Could not refresh workspace counts.'));
              setActiveConversationId(null);
              setReaderDoc(null);
              bump();
            }}/>}
          {(tab === 'dashboard' || tab === 'activity') && (currentWorkspace?
            <DashboardHome activity={tab==='activity'} onOpen={openDoc} key={currentWorkspace.id+tab} workspace={currentWorkspace} documents={documents}
              threads={conversations} navigate={setTab}
              onUpload={currentWorkspace.user_id===user?.id?()=>setUploadOpen(true):undefined}
              onCreateWorkspace={()=>setNewWsOpen(true)} onAskAI={newConversation}
              onOpenConversation={selectConversation}/>
              :<button className="outline m-auto" onClick={()=>setNewWsOpen(true)}>+ New workspace</button>)}

          {(tab === 'documents' || tab === 'recent') && (
            <DocumentLibraryView onVersions={()=>setTab("controls")} canManage={currentWorkspace?.user_id===user?.id}
              title={tab === 'documents' ? 'Document library' : 'Recent documents'}
              description={tab === 'documents' ? 'Browse source files, effective dates and indexing status.' : 'Your most recently active documents in this workspace.'}
              recent={tab === 'recent'}
              documents={documents}
              onUpload={() => currentWorkspace?.user_id===user?.id ? setUploadOpen(true) : flash('Only the workspace admin can upload files.')}
              onOpen={openDoc}
              onChat={openDoc}
              onDelete={deleteDocument}
              onRetry={retryDocument}
              copyTargets={workspaces.filter(w => w.user_id === user?.id && w.id !== currentWorkspace?.id)}
              onCopied={() => void refreshWorkspaces().catch(() => flash('Refresh to update workspace counts.'))}
              onDownload={downloadDocument}
              onSummarize={(d) => openTool(d, 'summary')}
              onInsights={(d) => openTool(d, 'insights')}
              onQuiz={(d) => openTool(d, 'quiz')}
              onExtract={(d) => openTool(d, 'extract')}
            />
          )}

          {tab === 'chat' && (
            <WorkspaceView key={currentWorkspace?.id}
              workspace={currentWorkspace}
              documents={readyDocs}
              initialSelectedDoc={readerDoc}
              onUploadClick={() => currentWorkspace?.user_id===user?.id ? setUploadOpen(true) : flash('Only the workspace admin can upload files.')}
              onRefreshDocuments={() => currentWorkspace && loadDocuments(currentWorkspace.id)}
              onDeleteDocument={deleteDocument}
              onOpenSummarizeModal={(d) => openTool(d, 'summary')}
              onOpenInsightsModal={(d) => openTool(d, 'insights')}
              onOpenQuizModal={(d) => openTool(d, 'quiz')}
              onOpenExtractModal={(d) => openTool(d, 'extract')}
              strictMode={strictMode}
              onToggleStrictMode={() => setStrictMode((s) => !s)}
              activeConversationId={activeConversationId}
              onConversationChanged={conversationChanged}
            />
          )}

          {tab === 'insights' && (
            <InsightsHub
              documents={documents}
              onSummarize={(d) => openTool(d, 'summary')}
              onInsights={(d) => openTool(d, 'insights')}
              onExtract={(d) => openTool(d, 'extract')}
              onQuiz={(d) => openTool(d, 'quiz')}
              onCompare={() => setCompareOpen(true)}
              onUpload={() => currentWorkspace?.user_id===user?.id ? setUploadOpen(true) : flash('Only the workspace admin can upload files.')}
            />
          )}

          {tab === 'search' && (
            <SearchView key={currentWorkspace?.id}
              workspace={currentWorkspace}
              documents={documents}
              initialQuery={searchQuery}
              onOpenResult={(doc) => openDoc(doc)}
            />
          )}
          </React.Suspense></ViewBoundary>
        </main>
      </div>

      {exitState !== 'idle' && (
        <div className="fixed inset-x-0 top-0 z-[9999] flex items-center justify-center gap-3 bg-surface p-4 shadow-lg"
          role={exitState === 'error' ? 'alert' : 'status'}>
          {exitState === 'pending' ? 'Signing out…' : (
            <>
              <span>Sign-out failed. You’re still signed in.</span>
              <button className="underline" onClick={handleSignOut}>Retry sign-out</button>
              <button onClick={() => setExitState('idle')}>Dismiss</button>
            </>
          )}
        </div>
      )}
      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] rounded-lg border border-white/10 bg-raised-2 px-4 py-2.5 text-sm shadow-2xl">
          {toast}
        </div>
      )}

      <DocumentUploadModal key={currentWorkspace?.id}
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        workspaceId={currentWorkspace?.id ?? null}
        workspaceName={currentWorkspace?.name}
        onDocumentUpdate={onDocumentUpdate}
      />
      <NewWorkspaceModal isOpen={newWsOpen} onClose={() => setNewWsOpen(false)} onWorkspaceCreated={createdWorkspace} />
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} user={user} onSignOut={handleSignOut} />
      <ViewBoundary key={modalType || String(compareOpen)}><React.Suspense fallback={<div role="status" className="fixed bottom-4 right-4 bg-surface p-3">Loading tools…</div>}>
      {compareOpen && <DocumentComparatorModal isOpen={compareOpen} onClose={() => setCompareOpen(false)} documents={readyDocs} />}
      {modalType === 'summary' && <DocumentSummarizerModal isOpen={modalType === 'summary'} onClose={closeTool} document={modalDoc} />}
      {modalType === 'insights' && <InsightsModal isOpen={modalType === 'insights'} onClose={closeTool} document={modalDoc} />}
      {modalType === 'quiz' && <QuizModal isOpen={modalType === 'quiz'} onClose={closeTool} document={modalDoc} />}
      {modalType === 'extract' && <EntityExtractorModal isOpen={modalType === 'extract'} onClose={closeTool} document={modalDoc} />}
      </React.Suspense></ViewBoundary>
    </div>
  );
}
