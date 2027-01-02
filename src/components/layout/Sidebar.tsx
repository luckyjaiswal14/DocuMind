import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Clock, History, Activity,

  Files,
  LayoutDashboard,
  Lightbulb,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation, Workspace } from '../../types';
import { cn } from '../../lib/utils';

export type ActiveTab = 'dashboard' | 'documents' | 'recent' | 'chat' | 'insights' | 'search' | 'controls' | 'review' | 'runs' | 'activity';

interface SidebarProps {
  userId?:string;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenSettings: () => void;
  documentCount: number;

  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  onSelectWorkspace: (ws: Workspace) => void;
  onCreateWorkspace: () => void;
  onRenameWorkspace: (id: string, name: string) => Promise<void>;
  onDeleteWorkspace: (id: string) => void;

  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => void;

  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function accessLabel(ws: Workspace, userId?: string) {
  if (userId && ws.user_id === userId) return 'Owner';
  if (ws.role === 'reviewer') return 'Reviewer';
  if (ws.role === 'requester') return 'Requester';
  return 'Shared';
}

const NAV: Array<{ id: ActiveTab; label: string; icon: React.ElementType }> = [
  { id:'dashboard',label:'Overview',icon:LayoutDashboard },
  { id:'documents',label:'Document library',icon:Files },
  { id:'chat',label:'Evidence workspace',icon:MessageSquare },
  { id:'search',label:'Search',icon:Search },
  { id:'insights',label:'Insights',icon:Lightbulb },
  { id:'review',label:'Reviews',icon:Check },
  { id:'controls',label:'Version history',icon:History },
  { id:'runs',label:'Saved runs',icon:Clock },
  { id:'activity',label:'Activity',icon:Activity },
];

export const Sidebar: React.FC<SidebarProps> = (p) => {
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [renamingWs, setRenamingWs] = useState<string | null>(null);
  const [wsDraft, setWsDraft] = useState('');
  const [renamingConv, setRenamingConv] = useState<string | null>(null);
  const [convDraft, setConvDraft] = useState('');
  const [convQuery, setConvQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const collapsed = p.collapsed && !p.mobileOpen;
  const wsButtonRef = useRef<HTMLButtonElement>(null);

  const filteredConversations = useMemo(() => {
    const q = convQuery.trim().toLowerCase();
    return q ? p.conversations.filter((c) => c.title.toLowerCase().includes(q)) : p.conversations;
  }, [p.conversations, convQuery]);

  const go = (tab: ActiveTab) => {
    p.onTabChange(tab);
    p.onCloseMobile();
  };

  const saveWsName = async (id: string) => {
    const name = wsDraft.trim();
    setRenamingWs(null);
    if (name) await p.onRenameWorkspace(id, name);
  };
  const saveConvName = async (id: string) => {
    const title = convDraft.trim();
    setRenamingConv(null);
    if (title) await p.onRenameConversation(id, title);
  };

  const body = (
    <div className="dm-rail h-full flex flex-col bg-surface border-r border-white/10">
      {/* Logo */}
      <div className={cn('h-[66px] flex items-center gap-2.5 border-b border-white/10 shrink-0', collapsed ? 'justify-center' : 'px-4')}>
        <img src="/favicon.svg" alt="" width="32"/>
        {!collapsed && <span className="font-display text-2xl">DocuMind</span>}
      </div>

      {/* Workspace selector */}
      <div className="p-3 border-b border-white/10 relative shrink-0">
        <button
          ref={wsButtonRef}
          onClick={() => (collapsed ? p.onToggleCollapse() : setWsMenuOpen((o) => !o))}
          title={collapsed ? p.currentWorkspace?.name || 'Workspace' : undefined}
          aria-haspopup="listbox"
          aria-expanded={wsMenuOpen}
          className={cn(
            'w-full flex items-center gap-2 rounded-lg bg-raised border border-white/10 hover:border-white/20 transition-colors',
            collapsed ? 'justify-center p-2' : 'px-3 py-2'
          )}
        >
          <span className="w-5 h-5 rounded bg-accent/15 text-accent text-[11px] font-semibold flex items-center justify-center shrink-0">
            {(p.currentWorkspace?.name || '?').charAt(0).toUpperCase()}
          </span>
          {!collapsed && (
            <>
              <span className="flex-1 text-left text-sm truncate">{p.currentWorkspace?.name || 'No workspace'}</span>
              {p.currentWorkspace && <span className="text-[11px] text-muted">{accessLabel(p.currentWorkspace, p.userId)}</span>}
              <ChevronDown className={cn('w-4 h-4 text-muted transition-transform', wsMenuOpen && 'rotate-180')} />
            </>
          )}
        </button>

        <AnimatePresence>
          {wsMenuOpen && !collapsed && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12 }}
              role="listbox"
              className="absolute left-3 right-3 top-full mt-1 z-30 rounded-lg border border-white/10 bg-raised shadow-2xl p-1 max-h-72 overflow-y-auto"
            >
              {p.workspaces.map((ws) => (
                <div key={ws.id} className="group flex items-center gap-1 rounded-md hover:bg-raised-2">
                  {renamingWs === ws.id ? (
                    <form
                      className="flex-1 flex items-center gap-1 p-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveWsName(ws.id);
                      }}
                    >
                      <input
                        autoFocus
                        value={wsDraft}
                        onChange={(e) => setWsDraft(e.target.value)}
                        onKeyDown={(e) => e.key === 'Escape' && setRenamingWs(null)}
                        className="flex-1 min-w-0 bg-ink border border-white/15 rounded px-2 py-1 text-sm focus:outline-none focus:border-accent"
                        aria-label="Workspace name"
                      />
                      <button type="submit" className="p-1 text-success" aria-label="Save name"><Check className="w-4 h-4" /></button>
                    </form>
                  ) : confirmDelete === ws.id ? (
                    <div className="flex-1 flex items-center gap-2 px-2 py-1.5 text-xs">
                      <span className="min-w-0 break-words flex-1 text-danger">Permanently delete “{ws.name}”, including versions, conversations and reviews?</span>
                      <button onClick={() => { p.onDeleteWorkspace(ws.id); setConfirmDelete(null); setWsMenuOpen(false); }} className="px-2 py-0.5 rounded bg-danger text-black font-medium">Delete</button>
                      <button onClick={() => setConfirmDelete(null)} className="px-2 py-0.5 rounded bg-white/10">Cancel</button>
                    </div>
                  ) : (
                    <>
                      <button
                        role="option"
                        aria-selected={ws.id === p.currentWorkspace?.id}
                        onClick={() => { p.onSelectWorkspace(ws); setWsMenuOpen(false); }}
                        className="flex-1 text-left px-2.5 py-1.5 text-sm truncate flex items-center gap-2"
                      >
                        {ws.id === p.currentWorkspace?.id ? <Check className="w-3.5 h-3.5 text-accent shrink-0" /> : <span className="w-3.5 shrink-0" />}
                        <span className="min-w-0">
                          <span className="block truncate">{ws.name}</span>
                          <span className="block text-[11px] text-muted">{accessLabel(ws, p.userId)}</span>
                        </span>
                        <span className="ml-auto text-[11px] text-muted font-mono">{ws.document_count}</span>
                      </button>
                      {ws.user_id===p.userId&&<> <button onClick={() => { setRenamingWs(ws.id); setWsDraft(ws.name); }} title="Rename workspace" aria-label={`Rename ${ws.name}`} className="p-1.5 text-muted hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setConfirmDelete(ws.id)} title="Delete workspace" aria-label={`Delete ${ws.name}`} className="p-1.5 text-muted hover:text-danger opacity-0 group-hover:opacity-100 focus:opacity-100"><Trash2 className="w-3.5 h-3.5" /></button></>}
                    </>
                  )}
                </div>
              ))}
              <button
                onClick={() => { setWsMenuOpen(false); p.onCreateWorkspace(); }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 mt-1 text-sm text-accent rounded-md hover:bg-raised-2 border-t border-white/10"
              >
                <Plus className="w-3.5 h-3.5" /> New workspace
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navigation */}
      <nav className="p-2 space-y-0.5 shrink-0" aria-label="Main">
        {NAV.map(({ id, label, icon: Icon }) => {
          const active = p.activeTab === id || (p.activeTab === 'recent' && id === 'documents');
          return (
            <button
              key={id}
              onClick={() => go(id)}
              aria-label={label}
              title={collapsed ? label : undefined}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'w-full flex items-center gap-3 rounded-lg text-sm transition-colors',
                collapsed ? 'justify-center p-2.5' : 'px-3 py-2',
                active ? 'bg-raised-2 text-accent font-semibold' : 'text-white/60 hover:text-white hover:bg-white/5'
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', active && 'text-accent')} />
              {!collapsed && <span className="flex-1 text-left truncate">{label}</span>}
              {!collapsed && id === 'documents' && <span className="text-[11px] font-mono text-muted">{p.documentCount}</span>}
            </button>
          );
        })}
      </nav>

      {/* Conversations */}
      {!collapsed ? (
        <div className="flex-1 min-h-0 flex flex-col border-t border-white/10 mt-1">
          <div className="px-4 pt-3 pb-2 flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-muted">Conversations</span>
            <button onClick={() => { p.onNewConversation(); p.onCloseMobile(); }} title="New conversation" aria-label="New conversation" className="p-1 rounded text-muted hover:text-white hover:bg-white/10">
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="px-3 pb-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={convQuery}
                onChange={(e) => setConvQuery(e.target.value)}
                placeholder="Search conversations"
                aria-label="Search conversations"
                className="w-full bg-raised border border-white/10 rounded-md pl-8 pr-2 py-1.5 text-xs placeholder-white/30 focus:outline-none focus:border-white/25"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
            {filteredConversations.length === 0 && (
              <p className="px-3 py-4 text-xs text-muted">{p.conversations.length === 0 ? 'No conversations yet. Ask your first question in Research.' : 'No matches.'}</p>
            )}
            {filteredConversations.map((c) => (
              <div key={c.id} className={cn('group flex items-center rounded-md', p.activeConversationId === c.id && p.activeTab === 'chat' ? 'bg-white/10' : 'hover:bg-white/5')}>
                {renamingConv === c.id ? (
                  <form className="flex-1 flex items-center gap-1 p-1" onSubmit={(e) => { e.preventDefault(); saveConvName(c.id); }}>
                    <input
                      autoFocus
                      value={convDraft}
                      onChange={(e) => setConvDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Escape' && setRenamingConv(null)}
                      aria-label="Conversation title"
                      className="flex-1 min-w-0 bg-ink border border-white/15 rounded px-2 py-1 text-xs focus:outline-none focus:border-accent"
                    />
                    <button type="submit" className="p-1 text-success" aria-label="Save title"><Check className="w-3.5 h-3.5" /></button>
                  </form>
                ) : confirmDelete === c.id ? (
                  <div className="flex-1 flex items-center gap-2 px-2 py-1.5 text-xs">
                    <span className="flex-1 text-danger">Delete this chat?</span>
                    <button onClick={() => { p.onDeleteConversation(c.id); setConfirmDelete(null); }} className="px-2 py-0.5 rounded bg-danger text-black font-medium">Delete</button>
                    <button onClick={() => setConfirmDelete(null)} aria-label="Cancel" className="p-0.5 rounded bg-white/10"><X className="w-3 h-3" /></button>
                  </div>
                ) : (
                  <>
                    <button onClick={() => { p.onSelectConversation(c.id); p.onCloseMobile(); }} className="flex-1 min-w-0 text-left px-2.5 py-1.5 text-[13px] text-white/80 truncate" title={c.title}>
                      {c.title}
                    </button>
                    <button onClick={() => { setRenamingConv(c.id); setConvDraft(c.title); }} title="Rename" aria-label={`Rename ${c.title}`} className="p-1 text-muted hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100"><Pencil className="w-3 h-3" /></button>
                    <button onClick={() => setConfirmDelete(c.id)} title="Delete" aria-label={`Delete ${c.title}`} className="p-1 mr-1 text-muted hover:text-danger opacity-0 group-hover:opacity-100 focus:opacity-100"><Trash2 className="w-3 h-3" /></button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Footer */}
      <div className="p-2 border-t border-white/10 space-y-0.5 shrink-0">
        <button
          onClick={() => { p.onOpenSettings(); p.onCloseMobile(); }}
          title={collapsed ? 'Settings' : undefined}
          className={cn('w-full flex items-center gap-3 rounded-lg text-sm text-white/60 hover:text-white hover:bg-white/5', collapsed ? 'justify-center p-2.5' : 'px-3 py-2')}
        >
          <Settings className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Settings</span>}
        </button>
        <button
          onClick={p.onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex w-full items-center justify-center gap-2 rounded-lg p-2 text-xs text-muted hover:text-white hover:bg-white/5"
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" /> : <><ChevronsLeft className="w-4 h-4" /><span>Collapse</span></>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className={cn('hidden lg:block shrink-0 transition-[width] duration-200 ease-out', p.collapsed ? 'w-[68px]' : 'w-64')}>{body}</aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {p.mobileOpen && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/60 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={p.onCloseMobile}
              aria-hidden
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] lg:hidden"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.2 }}
            >
              {body}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
