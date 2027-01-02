import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityItem,
  Conversation,
  DashboardStats,
  DocumentChunk,
  DocumentItem,
  DocumentPage,
  Message,
  ProcessingStatus,
  Workspace,
} from '../src/types.js';
import { config } from './config.js';
import { HttpError, notFound } from './errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

function fail(error: { message: string } | null, what: string): never {
  throw new HttpError(500, `${what}: ${error?.message ?? 'unknown database error'}`);
}

function toDocument(row: any): DocumentItem {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    workspace_name: row.workspaces?.name,
    record_id:row.record_id, revision:row.revision, effective_on:row.effective_on,ends_on:row.ends_on,
    collection:row.collection,content_sha256:row.content_sha256,parser_version:row.parser_version,
    user_id: row.user_id,
    name: row.name,
    file_path: row.file_path ?? undefined,
    file_type: row.file_type,
    file_size: Number(row.file_size) || 0,
    page_count: Number(row.page_count) || 0,
    word_count: Number(row.word_count) || 0,
    chunks_total: Number(row.chunks_total) || 0,
    chunks_embedded: Number(row.chunks_embedded) || 0,
    processing_status: row.processing_status as ProcessingStatus,
    processing_error: row.processing_error ?? null,
    retry_at: row.processing_status === 'embedding' && row.processing_error?.startsWith('Indexing paused')
      ? row.lock_until : undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toChunk(row: any): DocumentChunk {
  return {
    id: row.id,
    document_id: row.document_id,
    page_number: row.page_number,
    chunk_index: row.chunk_index,
    content: row.content,
    token_count: row.token_count ?? undefined,
    metadata: row.metadata || { document_name: '' },
  };
}

/**
 * Data access for one authenticated user. All queries run through a user-scoped Supabase client,
 * so Row Level Security (not application code alone) enforces tenant isolation.
 */
export class Repo {
  constructor(
    public readonly db: SupabaseClient,
    public readonly userId: string
  ) {}

  // ---------------------------------------------------------------- workspaces
  async listWorkspaces(): Promise<Workspace[]> {
    const { data, error } = await this.db
      .from('workspaces')
      .select('*, documents(count), workspace_members(role)')
      .eq('workspace_members.member_id', this.userId)
      .order('created_at', { ascending: true });
    if (error) fail(error, 'Could not load workspaces');
    return (data || []).map((w: any) => ({
      id: w.id,
      user_id: w.user_id,
      role: w.user_id === this.userId ? 'admin' : w.workspace_members?.[0]?.role,
      name: w.name,
      description: w.description || '',
      document_count: w.documents?.[0]?.count ?? 0,
      created_at: w.created_at,
      updated_at: w.updated_at,
    }));
  }

  async getWorkspace(id: string): Promise<Workspace | null> {
    if (!isUuid(id)) return null;
    const { data, error } = await this.db.from('workspaces').select('*').eq('id', id).maybeSingle();
    if (error) fail(error, 'Could not load workspace');
    return data ? { ...(data as any), document_count: 0 } : null;
  }

  async createWorkspace(name: string, description = ''): Promise<Workspace> {
    const { data, error } = await this.db
      .from('workspaces')
      .insert({ user_id: this.userId, name: name.trim().slice(0, 120), description: description.trim().slice(0, 500) })
      .select('*')
      .single();
    if (error || !data) fail(error, 'Could not create workspace');
    return { ...(data as any), document_count: 0 };
  }

  async updateWorkspace(id: string, patch: { name?: string; description?: string }): Promise<Workspace> {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) update.name = patch.name.trim().slice(0, 120);
    if (patch.description !== undefined) update.description = patch.description.trim().slice(0, 500);
    const { data, error } = await this.db.from('workspaces').update(update).eq('id', id).select('*').maybeSingle();
    if (error) fail(error, 'Could not update workspace');
    if (!data) throw notFound('Workspace not found');
    return { ...(data as any), document_count: 0 };
  }

  async deleteWorkspace(id: string): Promise<void> {
    // Storage authorization depends on the document rows, so remove objects first.
    const { data: docs, error: listError, count } = await this.db.from('documents')
      .select('file_path', { count: 'exact' }).eq('workspace_id', id);
    if (listError || !docs || count !== docs.length) {
      throw new HttpError(500, 'Could not verify the complete workspace file list. No files were removed.');
    }
    const paths = docs.map(d => d.file_path).filter(Boolean);
    await this.removeStoredFiles(paths);
    const { error, count: removed } = await this.db.from('workspaces').delete({ count: 'exact' }).eq('id', id);
    if (error) fail(error, 'Could not delete workspace');
    if (removed !== 1) throw notFound('Workspace unavailable. Refresh your workspace list.');
  }

  private async removeStoredFiles(paths: string[]): Promise<void> {
    if (!paths.length) return;
    const { error } = await this.db.storage.from(config.storageBucket).remove(paths);
    if (error) throw new HttpError(502, 'Storage cleanup failed. Document records were retained. Please retry.');
  }

  // ---------------------------------------------------------------- documents
  async listDocuments(workspaceId?: string, limit = 500): Promise<DocumentItem[]> {
    let q = this.db.from('documents').select('*, workspaces(name)').order('created_at', { ascending: false }).limit(limit);
    if (workspaceId) q = q.eq('workspace_id', workspaceId);
    const { data, error } = await q;
    if (error) fail(error, 'Could not load documents');
    return (data || []).map(toDocument);
  }

  async getDocument(id: string): Promise<DocumentItem | null> {
    if (!isUuid(id)) return null;
    const { data, error } = await this.db.from('documents').select('*, workspaces(name)').eq('id', id).maybeSingle();
    if (error) fail(error, 'Could not load document');
    return data ? toDocument(data) : null;
  }

  async requireDocument(id: string): Promise<DocumentItem> {
    const doc = await this.getDocument(id);
    if (!doc) throw notFound('Document not found');
    return doc;
  }

  async createDocument(input: {
    id: string;
    workspace_id: string;
    name: string;
    file_type: DocumentItem['file_type'];
    file_size: number;
    file_path: string;
    effective_on:string;
    record_id:string;
    collection:string;
  }): Promise<DocumentItem> {
    const { data, error } = await this.db
      .from('documents')
      .insert({ ...input, user_id: this.userId, processing_status: 'uploading' })
      .select('*, workspaces(name)')
      .single();
    if (error || !data) fail(error, 'Could not create document');
    return toDocument(data);
  }

  async updateDocument(id: string, patch: Record<string, unknown>): Promise<void> {
    const { error } = await this.db
      .from('documents')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error?.code === '23505' && (patch.content_sha256 || error.message?.includes('documents_unique_source'))) {
      throw new Error('Duplicate file in this workspace. Check Version history. Revoked copies remain restricted and cannot be uploaded again here.');
    }
    if (error) fail(error, 'Could not update document');
  }

  async setStatus(id: string, status: ProcessingStatus, processingError: string | null = null): Promise<void> {
    await this.updateDocument(id, { processing_status: status, processing_error: processingError });
  }

  /**
   * Atomically claims the right to process a document for `seconds`.
   * Prevents two concurrent /process calls (e.g. two tabs) from duplicating work.
   */
  async claimProcessing(id: string, seconds = 55): Promise<boolean> {
    const nowIso = new Date().toISOString();
    const until = new Date(Date.now() + seconds * 1000).toISOString();
    const { data, error } = await this.db
      .from('documents')
      .update({ lock_until: until })
      .eq('id', id)
      .or(`lock_until.is.null,lock_until.lt.${nowIso}`)
      .select('id');
    if (error) fail(error, 'Could not claim document for processing');
    return (data?.length ?? 0) > 0;
  }

  async releaseProcessing(id: string, retryAt?: string): Promise<void> {
    await this.db.from('documents').update({ lock_until: retryAt ?? null }).eq('id', id);
  }

  async downloadForProcessing(path: string) {
    const {data,error}=await this.db.storage.from(config.storageBucket).createSignedUrl(path,45)
    if(error || !data) return {data:null,error}
    const response=await fetch(data.signedUrl,{cache:'no-store',signal:AbortSignal.timeout(25000)})
    if(!response.ok)return {data:null,error:{message:'Storage returned '+response.status}}
    return {data:await response.blob(),error:null}
  }

  async deleteDocument(id: string): Promise<void> {
    const doc = await this.requireDocument(id);
    if (doc.file_path) await this.removeStoredFiles([doc.file_path]);
    const { error } = await this.db.from('documents').delete().eq('id', id);
    if (error) fail(error, 'Could not delete document');
  }

  // -------------------------------------------------------------------- pages
  async countPages(documentId: string): Promise<number> {
    const { count, error } = await this.db
      .from('document_pages')
      .select('id', { count: 'exact', head: true })
      .eq('document_id', documentId);
    if (error) fail(error, 'Could not count pages');
    return count ?? 0;
  }

  async replacePages(documentId: string, pages: Array<{ pageNumber: number; content: string }>): Promise<void> {
    await this.db.from('document_pages').delete().eq('document_id', documentId);
    const rows = pages.map((p) => ({
      id: crypto.randomUUID(),
      document_id: documentId,
      page_number: p.pageNumber,
      content: p.content,
    }));
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await this.db.from('document_pages').insert(rows.slice(i, i + 100));
      if (error) fail(error, 'Could not save pages');
    }
  }

  async getPages(documentId: string): Promise<DocumentPage[]> {
    const { data, error } = await this.db
      .from('document_pages')
      .select('id, document_id, page_number, content, created_at')
      .eq('document_id', documentId)
      .order('page_number', { ascending: true });
    if (error) fail(error, 'Could not load pages');
    return (data || []) as DocumentPage[];
  }

  // ------------------------------------------------------------------- chunks
  async replaceChunks(documentId: string, chunks: DocumentChunk[]): Promise<void> {
    await this.db.from('document_chunks').delete().eq('document_id', documentId);
    const rows = chunks.map((c) => ({
      id: c.id,
      document_id: documentId,
      page_number: c.page_number,
      chunk_index: c.chunk_index,
      content: c.content,
      token_count: c.token_count ?? 0,
      metadata: c.metadata,
    }));
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await this.db.from('document_chunks').insert(rows.slice(i, i + 100));
      if (error) fail(error, 'Could not save chunks');
    }
  }

  async getChunks(documentId: string): Promise<DocumentChunk[]> {
    const { data, error } = await this.db
      .from('document_chunks')
      .select('id, document_id, page_number, chunk_index, content, token_count, metadata')
      .eq('document_id', documentId)
      .order('chunk_index', { ascending: true });
    if (error) fail(error, 'Could not load chunks');
    return (data || []).map(toChunk);
  }

  async getUnembeddedChunks(documentId: string, limit: number): Promise<Array<{ id: string; content: string }>> {
    const { data, error } = await this.db
      .from('document_chunks')
      .select('id, content')
      .eq('document_id', documentId)
      .is('embedding', null)
      .order('chunk_index', { ascending: true })
      .limit(limit);
    if (error) fail(error, 'Could not load pending chunks');
    return (data || []) as Array<{ id: string; content: string }>;
  }

  async countEmbedded(documentId: string): Promise<number> {
    const { count, error } = await this.db
      .from('document_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('document_id', documentId)
      .not('embedding', 'is', null);
    if (error) fail(error, 'Could not count embedded chunks');
    return count ?? 0;
  }

  async setEmbeddings(items: Array<{ id: string; embedding: number[] }>): Promise<void> {
    // pgvector accepts the '[0.1,0.2,...]' text form through PostgREST.
    await Promise.all(
      items.map(async (it) => {
        const { error } = await this.db
          .from('document_chunks')
          .update({ embedding: JSON.stringify(it.embedding) })
          .eq('id', it.id);
        if (error) fail(error, 'Could not save embedding');
      })
    );
  }

  // ------------------------------------------------------------ conversations
  async listConversations(workspaceId?: string, limit = 100): Promise<Conversation[]> {
    let q = this.db
      .from('conversations')
      // Keep previews in the RLS-scoped request, limited independently per thread.
      .select('id, workspace_id, title, created_at, updated_at, workspaces(name), messages(content)')
      .order('created_at', { referencedTable: 'messages', ascending: false })
      .limit(1, { referencedTable: 'messages' })
      .order('updated_at', { ascending: false })
      .limit(limit);
    if (workspaceId) q = q.eq('workspace_id', workspaceId);
    const { data, error } = await q;
    if (error) fail(error, 'Could not load conversations');
    const convs: Conversation[] = (data || []).map((c: any) => ({
      id: c.id,
      workspace_id: c.workspace_id,
      workspace_name: c.workspaces?.name,
      title: c.title,
      last_message_preview: (c.messages?.[0]?.content || '').replace(/\s+/g, ' ').slice(0, 140),
      created_at: c.created_at,
      updated_at: c.updated_at,
    }));
    return convs;
  }

  async requireConversation(id: string): Promise<Conversation> {
    if (!isUuid(id)) throw notFound('Conversation not found');
    const { data, error } = await this.db.from('conversations').select('*').eq('id', id).maybeSingle();
    if (error) fail(error, 'Could not load conversation');
    if (!data) throw notFound('Conversation not found');
    return data as Conversation;
  }

  async createConversation(workspaceId: string, title = 'New conversation'): Promise<Conversation> {
    const { data, error } = await this.db
      .from('conversations')
      .insert({ workspace_id: workspaceId, user_id: this.userId, title: title.slice(0, 120) })
      .select('*')
      .single();
    if (error || !data) fail(error, 'Could not create conversation');
    return data as Conversation;
  }

  async renameConversation(id: string, title: string): Promise<void> {
    const { error } = await this.db
      .from('conversations')
      .update({ title: title.trim().slice(0, 120), updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) fail(error, 'Could not rename conversation');
  }

  async touchConversation(id: string): Promise<void> {
    await this.db.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', id);
  }

  async deleteConversation(id: string): Promise<void> {
    const { error } = await this.db.from('conversations').delete().eq('id', id);
    if (error) fail(error, 'Could not delete conversation');
  }

  // ----------------------------------------------------------------- messages
  async getMessages(conversationId: string, limit = 200): Promise<Message[]> {
    const { data, error } = await this.db
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) fail(error, 'Could not load messages');
    return (data || []).map((m: any) => ({
      id: m.id,
      conversation_id: m.conversation_id,
      role: m.role,
      content: m.content,
      created_at: m.created_at,
      ...(m.metadata || {}),
    }));
  }

  async saveMessage(conversationId: string, msg: Omit<Message, 'id' | 'conversation_id' | 'created_at'>): Promise<Message> {
    const { role, content, ...extras } = msg;
    const { data, error } = await this.db
      .from('messages')
      .insert({ conversation_id: conversationId, role, content, metadata: extras })
      .select('*')
      .single();
    if (error || !data) fail(error, 'Could not save message');
    const saved: Message = {
      id: (data as any).id,
      conversation_id: conversationId,
      role,
      content,
      created_at: (data as any).created_at,
      ...extras,
    };
    if (extras.citations?.length) {
      // Normalised copy for querying/auditing; the display copy lives in messages.metadata.
      const rows = extras.citations
        .filter((c) => isUuid(c.document_id))
        .map((c) => ({
          message_id: saved.id,
          document_id: c.document_id,
          page_number: c.page_number,
          chunk_id: isUuid(c.chunk_id) ? c.chunk_id : null,
          quoted_text: c.quoted_text,
          relevance_score: c.relevance_score ?? 1,
        }));
      if (rows.length) await this.db.from('citations').insert(rows);
    }
    await this.touchConversation(conversationId);
    return saved;
  }

  // ---------------------------------------------------------- analysis cache
  async saveAnalysis(kind: string, workspaceId: string, documentIds: string[], result: unknown): Promise<void> {
    const {error}=await this.db.from('analysis_runs').insert({
      user_id: this.userId,
      workspace_id: workspaceId,
      document_ids: documentIds,
      kind,
      result,
    });
    if(error) throw new HttpError(409,"Analysis unavailable. Recheck source access.");
  }

  async getCachedAnalysis(kind: string, documentIds: string[], newerThan: string): Promise<unknown | null> {
    const { data } = await this.db
      .from('analysis_runs')
      .select('result, document_ids')
      .eq('kind', kind)
      .contains('document_ids', documentIds)
      .gte('created_at', newerThan)
      .order('created_at', { ascending: false })
      .limit(5);
    const hit = (data || []).find((r: any) => (r.document_ids || []).length === documentIds.length);
    return hit ? (hit as any).result : null;
  }

  // ---------------------------------------------------------------- dashboard
  async stats(): Promise<DashboardStats> {
    const count = async (table: string, extra?: (q: any) => any) => {
      let q: any = this.db.from(table).select('id', { count: 'exact', head: true });
      if (extra) q = extra(q);
      const { count: c, error } = await q;
      if (error) fail(error, `Could not count ${table}`);
      return c ?? 0;
    };
    const dayAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [documents, workspaces, conversations, processedRecently, ready, processing, failed] = await Promise.all([
      count('documents'),
      count('workspaces'),
      count('conversations'),
      count('documents', (q) => q.eq('processing_status', 'ready').gte('updated_at', dayAgo)),
      count('documents', (q) => q.eq('processing_status', 'ready')),
      count('documents', (q) => q.not('processing_status', 'in', '(ready,failed)')),
      count('documents', (q) => q.eq('processing_status', 'failed')),
    ]);
    return { documents, workspaces, conversations, processedRecently, ready, processing, failed };
  }

  async activity(limit = 12): Promise<ActivityItem[]> {
    const [docs, runs] = await Promise.all([
      this.db
        .from('documents')
        .select('id, name, processing_status, created_at, updated_at, workspaces(name)')
        .order('updated_at', { ascending: false })
        .limit(limit),
      this.db
        .from('analysis_runs')
        .select('id, kind, created_at, workspaces(name)')
        .order('created_at', { ascending: false })
        .limit(limit),
    ]);
    const items: ActivityItem[] = [];
    for (const d of (docs.data || []) as any[]) {
      if (d.processing_status === 'ready') {
        items.push({ id: `p_${d.id}`, kind: 'processed', label: d.name, workspace: d.workspaces?.name, at: d.updated_at, document_id: d.id });
      } else if (d.processing_status === 'failed') {
        items.push({ id: `f_${d.id}`, kind: 'failed', label: d.name, workspace: d.workspaces?.name, at: d.updated_at, document_id: d.id });
      }
      items.push({ id: `u_${d.id}`, kind: 'upload', label: d.name, workspace: d.workspaces?.name, at: d.created_at, document_id: d.id });
    }
    for (const r of (runs.data || []) as any[]) {
      items.push({ id: `a_${r.id}`, kind: 'analysis', label: r.kind, workspace: r.workspaces?.name, at: r.created_at });
    }
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }
}
