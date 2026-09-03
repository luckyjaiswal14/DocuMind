import React from 'react';
import {
  LayoutDashboard,
  Layers,
  Files,
  GitCompare,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';

export type ActiveTab = 'workspace' | 'dashboard' | 'documents' | 'compare';

interface SidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  documentCount: number;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  documentCount,
  isCollapsed,
  onToggleCollapse,
}) => {
  const navItems = [
    {
      id: 'workspace' as ActiveTab,
      label: 'Workspace',
      icon: Layers,
      badge: documentCount > 0 ? `${documentCount}` : undefined,
    },
    {
      id: 'dashboard' as ActiveTab,
      label: 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'documents' as ActiveTab,
      label: 'Documents',
      icon: Files,
      badge: `${documentCount}`,
    },
    {
      id: 'compare' as ActiveTab,
      label: 'Matrix View',
      icon: GitCompare,
    },
  ];

  return (
    <aside
      className={`border-r border-white/10 bg-[#080808] flex flex-col justify-between transition-all duration-200 z-20 ${
        isCollapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className="p-3 space-y-1.5">
        <div className={`px-3 py-2 text-[9px] font-bold uppercase tracking-[0.25em] text-white/40 ${isCollapsed ? 'text-center' : ''}`}>
          {isCollapsed ? 'NAV' : 'NAVIGATION'}
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
                isActive
                  ? 'bg-white text-black shadow-lg font-bold'
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
              title={isCollapsed ? item.label : undefined}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-black' : 'text-white/50'}`} />
              {!isCollapsed && (
                <div className="flex-1 flex items-center justify-between truncate">
                  <span className="truncate">{item.label}</span>
                  {item.badge && (
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-[#F27D26] text-black'
                          : 'bg-white/10 text-white/70'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Footer Info & Collapse Toggle */}
      <div className="p-3 border-t border-white/10 space-y-3">
        {!isCollapsed && (
          <div className="p-3 rounded-xl bg-[#121212] border border-white/10 text-[11px] text-white/60">
            <div className="flex items-center gap-1.5 text-white font-bold uppercase tracking-wider text-[10px] mb-1">
              <Sparkles className="w-3.5 h-3.5 text-[#F27D26]" />
              <span>GROUNDED RAG</span>
            </div>
            <p className="text-[10px] text-white/40 leading-relaxed font-body">
              Verified with pgvector embeddings and strict claim citations.
            </p>
          </div>
        )}

        <button
          onClick={onToggleCollapse}
          className="w-full flex items-center justify-center p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors border border-white/5"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
};
