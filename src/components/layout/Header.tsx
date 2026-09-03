import React, { useState, useRef, useEffect } from 'react';
import {
  FileText,
  ShieldCheck,
  Plus,
  FolderOpen,
  Sparkles,
  Settings,
  ChevronDown,
  Database,
  Trash2,
  FolderKanban,
  User,
  LogIn,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import { UserProfile, Workspace } from '../../types';

interface HeaderProps {
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  documentCount: number;
  onSelectWorkspace: (ws: Workspace) => void;
  onOpenNewWorkspaceModal: () => void;
  onOpenManageWorkspaces?: () => void;
  onDeleteWorkspace?: (workspaceId: string) => Promise<void>;
  onOpenSettingsModal: () => void;
  onSeedDemo: () => void;
  isSeeding: boolean;
  strictMode: boolean;
  onToggleStrictMode: () => void;
  currentUser?: UserProfile | null;
  onOpenAuthModal?: (mode: 'signin' | 'signup') => void;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  workspaces,
  currentWorkspace,
  documentCount,
  onSelectWorkspace,
  onOpenNewWorkspaceModal,
  onOpenManageWorkspaces,
  onDeleteWorkspace,
  onOpenSettingsModal,
  onSeedDemo,
  isSeeding,
  strictMode,
  onToggleStrictMode,
  currentUser,
  onOpenAuthModal,
  onLogout,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-16 border-b border-white/10 bg-[#0a0a0a] px-6 flex items-center justify-between z-30 sticky top-0">
      {/* Brand Logo & Name */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-[#F27D26] flex items-center justify-center text-black font-display font-black text-base shadow-sm">
            D
          </div>
          <div className="flex flex-col">
            <span className="font-display text-2xl tracking-wider text-white leading-none">
              DOCUMIND
            </span>
            <span className="text-[9px] font-body font-bold text-[#F27D26] uppercase tracking-[0.25em] leading-none mt-0.5">
              GROUNDED INTELLIGENCE
            </span>
          </div>
        </div>

        <div className="h-5 w-px bg-white/10 mx-2 hidden sm:block" />

        {/* Workspace Selector */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#121212] hover:bg-[#1a1a1a] border border-white/15 text-white transition-all uppercase tracking-wider cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#F27D26]" />
            <span className="max-w-[150px] truncate">{currentWorkspace?.name || 'Workspace'}</span>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white/10 text-white/70">
              {documentCount} docs
            </span>
            <ChevronDown className="w-3 h-3 text-white/40 ml-0.5" />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 mt-2 w-64 rounded-xl bg-[#0f0f0f] border border-white/15 shadow-2xl shadow-black py-2 z-50">
              <div className="px-3.5 py-1 text-[10px] font-bold tracking-[0.2em] text-white/40 uppercase">
                Workspaces
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-white/5">
                {workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className={`px-3 py-2 text-xs flex items-center justify-between group hover:bg-white/5 transition-colors ${
                      currentWorkspace?.id === ws.id ? 'text-[#F27D26] bg-[#F27D26]/10 font-bold' : 'text-white/80'
                    }`}
                  >
                    <button
                      onClick={() => {
                        onSelectWorkspace(ws);
                        setDropdownOpen(false);
                      }}
                      className="flex-1 text-left flex items-center justify-between min-w-0 pr-2 cursor-pointer"
                    >
                      <span className="truncate">{ws.name}</span>
                      <span className="text-[10px] text-white/40 font-mono shrink-0 ml-2">
                        {ws.document_count || 0} docs
                      </span>
                    </button>

                    {onDeleteWorkspace && workspaces.length > 1 && (
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (confirmDeleteId === ws.id) {
                            await onDeleteWorkspace(ws.id);
                            setConfirmDeleteId(null);
                          } else {
                            setConfirmDeleteId(ws.id);
                          }
                        }}
                        className={`p-1 rounded transition-colors shrink-0 ${
                          confirmDeleteId === ws.id
                            ? 'bg-rose-600 text-white font-bold text-[9px] px-2'
                            : 'opacity-0 group-hover:opacity-100 text-white/40 hover:text-rose-400'
                        }`}
                        title={confirmDeleteId === ws.id ? 'Click to confirm deletion' : 'Delete workspace'}
                      >
                        {confirmDeleteId === ws.id ? (
                          'Delete?'
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="border-t border-white/10 mt-1.5 pt-1.5 px-2 space-y-1">
                {onOpenManageWorkspaces && (
                  <button
                    onClick={() => {
                      setDropdownOpen(false);
                      onOpenManageWorkspaces();
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-white/80 hover:bg-white/10 flex items-center gap-2 font-semibold uppercase tracking-wider transition-colors"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-white/50" />
                    Manage Workspaces
                  </button>
                )}

                <button
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenNewWorkspaceModal();
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#F27D26] hover:bg-[#F27D26]/10 flex items-center gap-2 font-bold uppercase tracking-wider transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Workspace
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Middle Status & Controls */}
      <div className="hidden md:flex items-center gap-3">
        {/* Strict Evidence Mode Toggle */}
        <button
          onClick={onToggleStrictMode}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all border ${
            strictMode
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-400'
              : 'bg-[#121212] border-white/15 text-white/60 hover:text-white'
          }`}
          title="When enabled, DocuMind strictly refuses to guess without document evidence."
        >
          <ShieldCheck className={`w-3.5 h-3.5 ${strictMode ? 'text-emerald-400' : 'text-white/40'}`} />
          <span>Strict Evidence</span>
          <span className={`w-1.5 h-1.5 rounded-full ${strictMode ? 'bg-emerald-400' : 'bg-white/20'}`} />
        </button>

        {/* Demo Data Seeder */}
        <button
          onClick={onSeedDemo}
          disabled={isSeeding}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider border border-[#F27D26]/40 text-[#F27D26] hover:bg-[#F27D26] hover:text-black transition-all disabled:opacity-40 cursor-pointer"
          title="Loads 4 sample documents: PDF, DOCX, TXT, MD"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isSeeding ? 'Loading 4 Files...' : 'Load Demo Docs (4 Files)'}</span>
        </button>
      </div>

      {/* Right Tools & Settings */}
      <div className="flex items-center gap-2.5">
        <div className="hidden lg:flex items-center gap-2 text-xs text-white/60 bg-[#121212] px-3 py-1.5 rounded-full border border-white/10 uppercase tracking-widest font-semibold text-[10px]">
          <Database className="w-3 h-3 text-[#F27D26]" />
          <span>RAG Active</span>
        </div>

        <button
          onClick={onOpenSettingsModal}
          className="p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10 border border-white/10 transition-colors"
          title="DocuMind Settings & Architecture"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* User Profile / Auth Widget */}
        <div className="relative" ref={userMenuRef}>
          {currentUser ? (
            <div>
              <button
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-[#141414] hover:bg-[#1a1a1a] border border-white/15 text-white transition-all cursor-pointer"
              >
                <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-[#F27D26] to-[#ffaa60] text-black font-extrabold text-[10px] flex items-center justify-center uppercase shadow-sm">
                  {currentUser.display_name?.charAt(0) || currentUser.email.charAt(0)}
                </div>
                <span className="hidden md:inline text-xs font-semibold max-w-[120px] truncate text-white/90">
                  {currentUser.display_name || currentUser.email.split('@')[0]}
                </span>
                <ChevronDown className="w-3 h-3 text-white/40" />
              </button>

              {userDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#0f0f0f] border border-white/15 shadow-2xl shadow-black py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-4 py-2.5 border-b border-white/10">
                    <div className="text-xs font-bold text-white truncate">
                      {currentUser.display_name || 'DocuMind User'}
                    </div>
                    <div className="text-[11px] text-white/50 truncate font-mono mt-0.5">
                      {currentUser.email}
                    </div>
                    <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F27D26]/15 border border-[#F27D26]/30 text-[#F27D26] text-[9px] font-bold uppercase tracking-wider">
                      <ShieldCheck className="w-3 h-3" />
                      <span>{currentUser.role || 'Research Lead'}</span>
                    </div>
                  </div>

                  <div className="p-1.5 space-y-1">
                    {onOpenAuthModal && (
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          onOpenAuthModal('signin');
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-white/80 hover:bg-white/10 flex items-center gap-2 font-medium transition-colors"
                      >
                        <User className="w-3.5 h-3.5 text-white/40" />
                        <span>Switch Account</span>
                      </button>
                    )}

                    {onLogout && (
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          onLogout();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 font-medium transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => onOpenAuthModal && onOpenAuthModal('signin')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F27D26] hover:bg-[#ff8e38] text-black text-xs font-bold uppercase tracking-wider shadow-md transition-all cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
