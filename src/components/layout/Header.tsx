import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, LogOut, Menu, Search, Settings, Upload, User as UserIcon } from 'lucide-react';
import type { User } from '@supabase/supabase-js';

interface HeaderProps {
  crumbs: string[];
  user: User | null;
  onMenu: () => void;
  onUpload: () => void;
  onSearch: (query: string) => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  canUpload: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  crumbs,
  user,
  onMenu,
  onUpload,
  onSearch,
  onOpenSettings,
  onSignOut,
  canUpload,
}) => {
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) =>
      menuRef.current && !menuRef.current.contains(e.target as Node) && setMenuOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const [theme, setTheme] = useState(() =>
    typeof window === 'undefined' ? 'Light' : localStorage.getItem('appearance') || 'Light',
  );
  const [accent, setAccent] = useState(() =>
    typeof window === 'undefined' ? 'Lilac' : localStorage.getItem('accent') || 'Lilac',
  );
  useEffect(() => {
    const sync = () => setAccent(localStorage.getItem('accent') || 'Lilac');
    window.addEventListener('accent', sync);
    return () => window.removeEventListener('accent', sync);
  }, []);
  const name =
    (user?.user_metadata?.full_name as string | undefined) || user?.email?.split('@')[0] || 'Account';

  return (
    <header className="h-[66px] shrink-0 border-b border-white/10 bg-surface backdrop-blur flex items-center gap-3 px-3 md:px-5">
      <button
        onClick={onMenu}
        className="lg:hidden p-2 -ml-1 rounded-md text-white/70 hover:bg-white/10"
        aria-label="Open menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
        {crumbs.map((c, i) => (
          <React.Fragment key={i}>
            {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-white/25 shrink-0" />}
            <span
              className={
                i === crumbs.length - 1
                  ? 'text-white font-medium truncate'
                  : 'text-muted truncate hidden sm:inline'
              }
            >
              {c}
            </span>
          </React.Fragment>
        ))}
      </nav>

      <form
        className="hidden md:block flex-1 max-w-md mx-auto"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length >= 2) onSearch(query.trim());
        }}
        role="search"
      >
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your documents"
            aria-label="Search documents"
            className="w-full bg-raised border border-white/10 rounded-lg pl-9 pr-12 py-1.5 text-sm placeholder-white/30 focus:outline-none focus:border-accent transition-colors"
          />
          <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-muted border border-white/10 rounded px-1.5 py-0.5">
            ⌘K
          </kbd>
        </div>
      </form>

      <div className="flex items-center gap-2 ml-auto">
        <div className="hidden xl:flex gap-2 mr-3">
          {Object.entries({
            Lilac: '#66419c',
            Teal: '#167878',
            Copper: '#b36543',
            Emerald: '#24845b',
            Amber: '#bb7f17',
          }).map(([label, color]) => (
            <button
              key={label}
              title={label}
              aria-label={label + ' accent'}
              aria-pressed={label === accent}
              style={{ background: color, color: '#fff' }}
              className="size-5 text-xs rounded-full"
              onClick={() => {
                setAccent(label);
                localStorage.setItem('accent', label);
                document.documentElement.dataset.accent = label;
              }}
            >
              {label === accent ? '✓' : ''}
            </button>
          ))}
        </div>
        <select
          aria-label="Appearance"
          className="bg-surface rounded-md border border-white/10 text-sm px-1 py-1.5"
          value={theme}
          onChange={(e) => {
            setTheme(e.target.value);
            localStorage.setItem('appearance', e.target.value);
            window.dispatchEvent(new Event('appearance'));
          }}
        >
          <option>Light</option>
          <option>Dark</option>
          <option>System</option>
        </select>
        <button
          onClick={onUpload}
          disabled={!canUpload}
          aria-label="Upload files"
          className="flex items-center gap-2 rounded-lg bg-accent hover:bg-accent-strong disabled:opacity-40 text-black text-sm font-medium px-3 py-1.5 transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span className="hidden sm:inline">Upload</span>
        </button>

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Account menu"
            className="w-8 h-8 rounded-full bg-raised-2 border border-white/10 flex items-center justify-center text-xs font-semibold hover:border-white/25"
          >
            {user ? name.charAt(0).toUpperCase() : <UserIcon className="w-4 h-4" />}
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-60 rounded-lg border border-white/10 bg-raised shadow-2xl p-1 z-40"
            >
              <div className="px-3 py-2 border-b border-white/10 mb-1">
                <div className="text-sm font-medium truncate">{name}</div>
                <div className="text-xs text-muted truncate">{user?.email}</div>
              </div>
              <button
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-raised-2 text-left"
              >
                <Settings className="w-4 h-4 text-muted" /> Settings
              </button>
              <button
                role="menuitem"
                onClick={onSignOut}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-raised-2 text-left"
              >
                <LogOut className="w-4 h-4 text-muted" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
