import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/auth/AuthProvider', () => ({
  useAuth: () => ({ user: null, session: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() }),
}));

import { AuthScreen, ConfigMissingScreen } from '../src/components/auth/AuthScreen';
import { Sidebar } from '../src/components/layout/Sidebar';
import { Header } from '../src/components/layout/Header';
import { DocumentLibraryView } from '../src/components/documents/DocumentLibraryView';
import { InsightsHub } from '../src/components/insights/InsightsHub';
import { StatusBadge } from '../src/components/ui/StatusBadge';
import type { DocumentItem } from '../src/types';

const noop = () => undefined;
const doc = (over: Partial<DocumentItem> = {}): DocumentItem => ({
  id: 'd1', workspace_id: 'w1', workspace_name: 'Research', name: 'Report.pdf', file_type: 'pdf', file_size: 2048,
  page_count: 3, word_count: 900, processing_status: 'ready', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z', ...over,
});

describe('UI smoke (server-render, no browser)', () => {
  it('renders the sign-in screen with the tagline and form fields', () => {
    const html = renderToString(<AuthScreen />);
    expect(html).toContain('From question to proof.');
    expect(html).toContain('type="password"');
    for (const label of ['Continue with Google','Sign in with email','Ask a question.','the source.','/favicon.svg']) expect(html).toContain(label);
    expect(html.match(/Continue with /g)).toHaveLength(1);
    expect(html).not.toContain('SOP-QA-014');
  });

  it('offers password confirmation and a way to exit recovery without changing credentials', () => {
    const html = renderToString(<AuthScreen recovery />);
    expect(html.match(/autocomplete="new-password"/gi)).toHaveLength(2);
    expect(html).toContain('Cancel reset and sign out');
    expect(html).not.toContain('Continue with Google');
  });

  it('renders the missing-config screen', () => {
    expect(renderToString(<ConfigMissingScreen />)).toContain('Supabase is not configured');
  });

  it('renders the sidebar nav, workspace and an empty conversation state', () => {
    const html = renderToString(
      <Sidebar activeTab="dashboard" onTabChange={noop} onOpenSettings={noop} documentCount={2}
        workspaces={[{ id: 'w1', name: 'Research', description: '', document_count: 2, created_at: '', updated_at: '' }]}
        currentWorkspace={{ id: 'w1', name: 'Research', description: '', document_count: 2, created_at: '', updated_at: '' }}
        onSelectWorkspace={noop} onCreateWorkspace={noop} onRenameWorkspace={async () => undefined} onDeleteWorkspace={noop}
        conversations={[]} activeConversationId={null} onSelectConversation={noop} onNewConversation={noop}
        onRenameConversation={async () => undefined} onDeleteConversation={noop}
        collapsed={false} onToggleCollapse={noop} mobileOpen={false} onCloseMobile={noop} />
    );
    for (const label of ['Overview', 'Document library', 'Reviews', 'Saved runs', 'Evidence workspace', 'Activity', 'Version history', 'Insights', 'Search', 'Settings']) expect(html).toContain(label);
    expect(html).toContain('No conversations yet');
  });

  it('renders the header with breadcrumbs', () => {
    const html = renderToString(<Header crumbs={['Research', 'Dashboard']} user={null} onMenu={noop} onUpload={noop} onSearch={noop} onOpenSettings={noop} onSignOut={noop} canUpload />);
    expect(html).toContain('Research');
    expect(html).toContain('Upload');
  });

  it('library shows documents, a failed doc with its real error, and the empty state', () => {
    const props = { title: 'All documents', description: '', onUpload: noop, onOpen: noop, onChat: noop, onDelete: noop, onRetry: noop, onDownload: noop, onSummarize: noop, onInsights: noop, onQuiz: noop, onExtract: noop };
    const html = renderToString(<DocumentLibraryView {...props} documents={[doc(), doc({ id: 'd2', name: 'Scan.pdf', processing_status: 'failed', processing_error: 'No extractable text was found.' })]} />);
    expect(html).toContain('Report.pdf');
    expect(html).toContain('No extractable text was found.');
    expect(renderToString(<DocumentLibraryView {...props} documents={[]} />)).toContain('No documents in this workspace');
  });

  it('insights hub shows an honest empty state with no documents', () => {
    expect(renderToString(<InsightsHub documents={[]} onSummarize={noop} onInsights={noop} onExtract={noop} onQuiz={noop} onCompare={noop} onUpload={noop} />)).toContain('Nothing to analyse yet');
  });

  it('status badge reflects real indexing progress', () => {
    const html = renderToString(<StatusBadge doc={{ processing_status: 'embedding', chunks_total: 10, chunks_embedded: 4 }} />).replace(/<!-- -->/g, '');
    expect(html).toContain('Indexing 40%');
  });
});
