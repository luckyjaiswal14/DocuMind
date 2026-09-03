import React, { useState, useEffect } from 'react';
import { Header } from './components/layout/Header';
import { Sidebar, ActiveTab } from './components/layout/Sidebar';
import { DashboardHome } from './components/dashboard/DashboardHome';
import { WorkspaceView } from './components/workspace/WorkspaceView';
import { DocumentLibraryView } from './components/documents/DocumentLibraryView';
import { DocumentUploadModal } from './components/documents/DocumentUploadModal';
import { DocumentSummarizerModal } from './components/intelligence/DocumentSummarizerModal';
import { DocumentComparatorModal } from './components/intelligence/DocumentComparatorModal';
import { EntityExtractorModal } from './components/intelligence/EntityExtractorModal';
import { QuizModal } from './components/intelligence/QuizModal';
import { InsightsModal } from './components/intelligence/InsightsModal';
import { NewWorkspaceModal } from './components/modals/NewWorkspaceModal';
import { ManageWorkspacesModal } from './components/modals/ManageWorkspacesModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { AuthModal } from './components/modals/AuthModal';
import { api } from './services/api';
import { Conversation, DocumentItem, UserProfile, Workspace } from './types';

export function App() {
  // Navigation & Workspace State
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [currentWorkspace, setCurrentWorkspace] = useState<Workspace | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [strictMode, setStrictMode] = useState<boolean>(true);
  const [isSeeding, setIsSeeding] = useState<boolean>(false);

  // User Authentication & Sync State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem('documind_user');
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signin');

  // Modals state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [isNewWorkspaceModalOpen, setIsNewWorkspaceModalOpen] = useState<boolean>(false);
  const [isManageWorkspacesModalOpen, setIsManageWorkspacesModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState<boolean>(false);

  const [activeModalDoc, setActiveModalDoc] = useState<DocumentItem | null>(null);
  const [modalType, setModalType] = useState<'summary' | 'insights' | 'quiz' | 'extract' | null>(null);
  const [selectedDocForReader, setSelectedDocForReader] = useState<DocumentItem | null>(null);

  // Initial Load
  useEffect(() => {
    loadInitialData();
  }, []);

  // Reload documents whenever workspace changes
  useEffect(() => {
    if (currentWorkspace?.id) {
      loadDocuments(currentWorkspace.id);
      loadConversations(currentWorkspace.id);
    }
  }, [currentWorkspace?.id]);

  // Poll only while documents are actively processing
  const hasProcessingDocs = documents.some(
    (d) => d.processing_status !== 'ready' && d.processing_status !== 'failed'
  );

  useEffect(() => {
    if (!currentWorkspace?.id || !hasProcessingDocs) return;

    const interval = setInterval(() => {
      loadDocuments(currentWorkspace.id);
    }, 2500);

    return () => clearInterval(interval);
  }, [currentWorkspace?.id, hasProcessingDocs]);

  const loadInitialData = async () => {
    try {
      // Check for Supabase session (handles OAuth redirects)
      try {
        const { supabase } = await import('./lib/supabase');
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const profile = {
            id: session.user.id,
            email: session.user.email || '',
            display_name: session.user.user_metadata?.name || session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
            role: 'Researcher',
            created_at: session.user.created_at,
          };
          localStorage.setItem('documind_auth_token', session.access_token);
          localStorage.setItem('documind_user', JSON.stringify(profile));
          setCurrentUser(profile);
        }
      } catch (err) {
        // ignore
      }

      // Authenticate / refresh current user profile
      try {
        const profile = await api.getMe();
        if (profile) {
          setCurrentUser(profile);
        } else if (localStorage.getItem('documind_auth_token')) {
          // If we had a token but getMe() failed, the session is expired/invalid.
          setCurrentUser(null);
          localStorage.removeItem('documind_auth_token');
          localStorage.removeItem('documind_user');
        }
      } catch (authErr) {
        console.warn('User profile fetch note:', authErr);
      }

      let wsList = await api.getWorkspaces();
      if (wsList.length === 0) {
        // Create initial default workspace
        const newWs = await api.createWorkspace('DocuMind Research Workspace', 'Primary workspace for grounded document intelligence.');
        wsList = [newWs];
      }
      setWorkspaces(wsList);
      // Prefer workspace that already has documents, otherwise the first workspace
      const activeWs = wsList.find((w) => (w.document_count || 0) > 0) || wsList[0];
      setCurrentWorkspace(activeWs);
      if (activeWs?.id) {
        await loadDocuments(activeWs.id);
      }
    } catch (err) {
      console.warn('Could not load initial workspaces:', err);
    }
  };

  const loadDocuments = async (wsId?: string) => {
    try {
      const targetId = wsId || currentWorkspace?.id;
      const docs = await api.getDocuments(targetId);
      const safeDocs = docs || [];
      setDocuments(safeDocs);
      if (targetId) {
        setWorkspaces((prev) =>
          prev.map((w) => (w.id === targetId ? { ...w, document_count: safeDocs.length } : w))
        );
        setCurrentWorkspace((prev) =>
          prev && prev.id === targetId ? { ...prev, document_count: safeDocs.length } : prev
        );
      }
    } catch (err: any) {
      console.warn('Could not refresh documents:', err?.message || err);
      // Retain existing documents in state on transient network error
    }
  };

  const handleUploadSuccess = (newDoc?: DocumentItem) => {
    if (newDoc) {
      setDocuments((prev) => {
        const filtered = prev.filter((d) => d.id !== newDoc.id);
        return [newDoc, ...filtered];
      });
    }
    if (currentWorkspace?.id) {
      loadDocuments(currentWorkspace.id);
    } else {
      api.getDocuments().then(setDocuments).catch(console.error);
    }
  };

  const loadConversations = async (wsId: string) => {
    try {
      const convs = await api.getConversations(wsId);
      setConversations(convs);
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  };

  const handleSeedDemo = async () => {
    if (isSeeding) return;
    const targetWsId = currentWorkspace?.id || 'ws_default_project';
    setIsSeeding(true);
    try {
      const seeded = await api.seedDemoDocuments(targetWsId);
      if (seeded && seeded.length > 0) {
        setDocuments(seeded);
      }
      await loadDocuments(targetWsId);
      const updatedWorkspaces = await api.getWorkspaces();
      setWorkspaces(updatedWorkspaces);
    } catch (err) {
      console.error('Failed to seed demo documents:', err);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    try {
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      if (selectedDocForReader?.id === docId) {
        setSelectedDocForReader(null);
      }
      await api.deleteDocument(docId);
      if (currentWorkspace?.id) {
        await loadDocuments(currentWorkspace.id);
        const updatedWorkspaces = await api.getWorkspaces();
        setWorkspaces(updatedWorkspaces);
      }
    } catch (err) {
      console.error('Failed to delete document:', err);
      if (currentWorkspace?.id) {
        loadDocuments(currentWorkspace.id);
      }
    }
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    try {
      await api.deleteWorkspace(workspaceId);
      const remaining = workspaces.filter((w) => w.id !== workspaceId);
      if (remaining.length === 0) {
        const fresh = await api.createWorkspace(
          'DocuMind Intelligence Workspace',
          'Primary workspace for grounded enterprise research and AI document intelligence.'
        );
        setWorkspaces([fresh]);
        setCurrentWorkspace(fresh);
        await loadDocuments(fresh.id);
      } else {
        setWorkspaces(remaining);
        if (currentWorkspace?.id === workspaceId) {
          const nextWs = remaining[0];
          setCurrentWorkspace(nextWs);
          await loadDocuments(nextWs.id);
        }
      }
    } catch (err) {
      console.error('Failed to delete workspace:', err);
    }
  };

  const handleOpenDocModal = (doc: DocumentItem, type: 'summary' | 'insights' | 'quiz' | 'extract') => {
    setActiveModalDoc(doc);
    setModalType(type);
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
  };

  if (!currentUser) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#0b0f17] text-slate-100 antialiased overflow-hidden select-none font-sans relative">
         <div className="absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.05),transparent_50%)] pointer-events-none" />
         <div className="z-10 flex flex-col items-center gap-6">
           <div className="flex items-center gap-3">
             <div className="w-12 h-12 bg-[#F27D26] rounded-xl flex items-center justify-center">
               <span className="font-bold text-2xl text-black font-display tracking-tighter">D</span>
             </div>
             <h1 className="text-4xl font-display font-bold tracking-tight">DocuMind</h1>
           </div>
           <p className="text-slate-400 text-sm mb-4">Enterprise Document Intelligence Platform</p>
           <div className="flex gap-4">
             <button onClick={() => { setAuthModalMode('signin'); setIsAuthModalOpen(true); }} className="px-6 py-2.5 rounded-lg bg-[#F27D26] hover:bg-[#ff903b] text-black font-semibold transition-colors cursor-pointer">
               Sign In
             </button>
             <button onClick={() => { setAuthModalMode('signup'); setIsAuthModalOpen(true); }} className="px-6 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-white font-semibold border border-white/10 transition-colors cursor-pointer">
               Create Account
             </button>
           </div>
         </div>
         <AuthModal
           isOpen={isAuthModalOpen}
           onClose={() => setIsAuthModalOpen(false)}
           onSuccess={(user) => {
             setCurrentUser(user);
             setIsAuthModalOpen(false);
           }}
           initialMode={authModalMode}
         />
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0b0f17] text-slate-100 antialiased overflow-hidden select-none font-sans">
      {/* Top Application Header */}
      <Header
        workspaces={workspaces}
        currentWorkspace={currentWorkspace}
        documentCount={documents.length}
        onSelectWorkspace={(ws) => {
          setCurrentWorkspace(ws);
          loadDocuments(ws.id);
          loadConversations(ws.id);
        }}
        onOpenNewWorkspaceModal={() => setIsNewWorkspaceModalOpen(true)}
        onOpenManageWorkspaces={() => setIsManageWorkspacesModalOpen(true)}
        onDeleteWorkspace={handleDeleteWorkspace}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        onSeedDemo={handleSeedDemo}
        isSeeding={isSeeding}
        strictMode={strictMode}
        onToggleStrictMode={() => setStrictMode((prev) => !prev)}
        currentUser={currentUser}
        onOpenAuthModal={(mode) => {
          setAuthModalMode(mode);
          setIsAuthModalOpen(true);
        }}
        onLogout={handleLogout}
      />

      {/* Main Workspace Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Navigation Sidebar */}
        <Sidebar
          activeTab={activeTab}
          onTabChange={(tab) => {
            if (tab === 'compare') {
              setIsCompareModalOpen(true);
            } else {
              setActiveTab(tab);
            }
          }}
          documentCount={documents.length}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        />

        {/* Tab View Router */}
        <main className="flex-1 flex overflow-hidden bg-[#0b0f17]">
          {activeTab === 'dashboard' && (
            <DashboardHome
              workspace={currentWorkspace}
              documents={documents}
              conversations={conversations}
              onUploadClick={() => setIsUploadModalOpen(true)}
              onOpenWorkspaceTab={() => setActiveTab('workspace')}
              onSelectDocument={(doc) => {
                setSelectedDocForReader(doc);
                setActiveTab('workspace');
              }}
              onOpenCompareModal={() => setIsCompareModalOpen(true)}
              onOpenSummarizeModal={(doc) => handleOpenDocModal(doc, 'summary')}
              onOpenInsightsModal={(doc) => handleOpenDocModal(doc, 'insights')}
            />
          )}

          {activeTab === 'workspace' && (
            <WorkspaceView
              workspace={currentWorkspace}
              documents={documents}
              initialSelectedDoc={selectedDocForReader}
              onUploadClick={() => setIsUploadModalOpen(true)}
              onRefreshDocuments={() => currentWorkspace && loadDocuments(currentWorkspace.id)}
              onDeleteDocument={handleDeleteDocument}
              onOpenSummarizeModal={(doc) => handleOpenDocModal(doc, 'summary')}
              onOpenInsightsModal={(doc) => handleOpenDocModal(doc, 'insights')}
              onOpenQuizModal={(doc) => handleOpenDocModal(doc, 'quiz')}
              onOpenExtractModal={(doc) => handleOpenDocModal(doc, 'extract')}
              strictMode={strictMode}
              onToggleStrictMode={() => setStrictMode((prev) => !prev)}
              onSeedDemo={handleSeedDemo}
              isSeeding={isSeeding}
            />
          )}

          {activeTab === 'documents' && (
            <DocumentLibraryView
              documents={documents}
              onUploadClick={() => setIsUploadModalOpen(true)}
              onSelectDocument={(doc) => {
                setSelectedDocForReader(doc);
                setActiveTab('workspace');
              }}
              onChatWithDocument={(doc) => {
                setSelectedDocForReader(doc);
                setActiveTab('workspace');
              }}
              onDeleteDocument={handleDeleteDocument}
              onSummarize={(doc) => handleOpenDocModal(doc, 'summary')}
              onInsights={(doc) => handleOpenDocModal(doc, 'insights')}
              onQuiz={(doc) => handleOpenDocModal(doc, 'quiz')}
              onExtract={(doc) => handleOpenDocModal(doc, 'extract')}
              onSeedDemo={handleSeedDemo}
              isSeeding={isSeeding}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <DocumentUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        workspaceId={currentWorkspace?.id || 'ws_default_project'}
        onUploadSuccess={handleUploadSuccess}
      />

      <NewWorkspaceModal
        isOpen={isNewWorkspaceModalOpen}
        onClose={() => setIsNewWorkspaceModalOpen(false)}
        onWorkspaceCreated={(newWs) => {
          setWorkspaces((prev) => [...prev, newWs]);
          setCurrentWorkspace(newWs);
        }}
      />

      <ManageWorkspacesModal
        isOpen={isManageWorkspacesModalOpen}
        onClose={() => setIsManageWorkspacesModalOpen(false)}
        workspaces={workspaces}
        currentWorkspace={currentWorkspace}
        onSelectWorkspace={(ws) => {
          setCurrentWorkspace(ws);
          loadDocuments(ws.id);
        }}
        onDeleteWorkspace={handleDeleteWorkspace}
        onOpenNewWorkspaceModal={() => setIsNewWorkspaceModalOpen(true)}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
      />

      <DocumentComparatorModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        documents={documents}
      />

      <DocumentSummarizerModal
        isOpen={modalType === 'summary'}
        onClose={() => {
          setModalType(null);
          setActiveModalDoc(null);
        }}
        document={activeModalDoc}
      />

      <InsightsModal
        isOpen={modalType === 'insights'}
        onClose={() => {
          setModalType(null);
          setActiveModalDoc(null);
        }}
        document={activeModalDoc}
      />

      <QuizModal
        isOpen={modalType === 'quiz'}
        onClose={() => {
          setModalType(null);
          setActiveModalDoc(null);
        }}
        document={activeModalDoc}
      />

      <EntityExtractorModal
        isOpen={modalType === 'extract'}
        onClose={() => {
          setModalType(null);
          setActiveModalDoc(null);
        }}
        document={activeModalDoc}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(user) => {
          setCurrentUser(user);
          loadInitialData();
        }}
        initialMode={authModalMode}
      />
    </div>
  );
}

export default App;
