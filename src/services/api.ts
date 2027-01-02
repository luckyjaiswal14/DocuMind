import type { Session } from '@supabase/supabase-js';
import type {
  ActivityItem,
  Conversation,
  DashboardStats,
  DocumentComparison,
  DocumentInsight,
  DocumentItem,
  DocumentPage,
  DocumentSummary,
  EntityExtractionResult,
  Message,
  QuizQuestion,
  SearchHit,
  Workspace,
} from '../types';
import { supabase } from '../lib/supabase';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let refreshing: ReturnType<typeof supabase.auth.refreshSession> | undefined;

async function authenticatedFetch(url: string, init: RequestInit, restored?: Session) {
  // AuthProvider has just restored this session. Avoid reacquiring the shared
  // browser auth lock on first paint. Retries always consult the current session.
  const session = restored ?? (await supabase.auth.getSession()).data.session;
  const send = (token?: string) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', 'Bearer ' + token);
    return fetch(url, { ...init, headers });
  };
  init.signal?.throwIfAborted();
  const response = await send(session?.access_token);
  if (response.status !== 401 || !session) return response;
  const { data: { session: current } } = await supabase.auth.getSession();
  if (!current || current.user.id !== session.user.id) return response;
  // A concurrent request may already have refreshed this session.
  if (current.access_token !== session.access_token) return send(current.access_token);
  refreshing ??= supabase.auth.refreshSession().finally(() => { refreshing = undefined; });
  const { data, error } = await refreshing;
  if (error || data.session?.user.id !== session.user.id) return response;
  return send(data.session.access_token);
}

async function readError(res: Response): Promise<ApiError> {
  const text = await res.text();
  let message = `Request failed (${res.status})`;
  try {
    const parsed = JSON.parse(text);
    if (parsed?.error) message = parsed.error;
  } catch {
    // Vercel platform errors (timeouts, 413) are plain text/HTML.
    if (res.status === 504) message = 'The server took too long to respond. Please try again.';
    else if (res.status === 413) message = 'The request was too large.';
  }
  return new ApiError(res.status, message);
}

export async function request<T = any>(path: string, init: RequestInit = {}, restored?: Session): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  // Keep writes and model jobs single-shot. Only navigation reads can be replayed.
  const retryable = (init.method ?? 'GET') === 'GET' &&
    /^\/(workspaces|documents|controls|conversations)(?:[/?]|$)/.test(path) &&
    !path.endsWith('/evaluate');
  if (!retryable) {
    let res: Response;
    try {
      res = await authenticatedFetch(`/api${path}`, { ...init, headers });
    } catch {
      throw new ApiError(0, 'Network error. Check your connection and try again.');
    }
    if (!res.ok) throw await readError(res);
    return await res.json() as T;
  }

  // Recover sooner from a stalled initial read without replaying a write.
  const startup = path.startsWith('/workspaces?initial=1');
  const deadlines = startup ? [7500, 8500] : [8000, 15000];
  for (const [attempt, deadline] of deadlines.entries()) {
    const timeout = AbortSignal.timeout(deadline);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      signal.throwIfAborted();
      // Session restoration may itself be waiting on a browser lock.
      const cancelled = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
      // Include response decoding in the deadline. A response can stall after headers.
      const read = async (url: string, readSignal: AbortSignal) => {
        const res = await authenticatedFetch(url, {
          ...init, headers, signal: readSignal, ...(startup ? { cache: 'no-store' as const } : {}),
        }, attempt === 0 ? restored : undefined);
        if (!res.ok) throw await readError(res);
        return await res.json() as T;
      };
      const url = `/api${path}`;
      if (!startup || attempt > 0) {
        return await Promise.race([read(startup ? url + '&retry=' + crypto.randomUUID() : url, signal), cancelled]);
      }

      // A slow first response is still useful. Allow one independent read only
      // after the normal fast path has elapsed, and cancel the slower request.
      const pending = new AbortController();
      const shared = AbortSignal.any([signal, pending.signal]);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const primary = read(url, shared);
        const delayed = new Promise<null>(resolve => {
          timer = setTimeout(() => resolve(null), 1550 + Math.random() * 350);
        });
        const early = await Promise.race([primary, delayed, cancelled]);
        if (early !== null) return early;
        const secondary = read(url + '&retry=' + crypto.randomUUID(), shared);
        // Access and validation errors are final even when a second read is in flight.
        const recover = (other: Promise<T>) => (error: unknown) => {
          if (error instanceof TypeError ||
              (error instanceof ApiError && [502, 503, 504].includes(error.status))) return other;
          throw error;
        };
        return await Promise.race([primary.catch(recover(secondary)), secondary.catch(recover(primary)), cancelled]);
      } finally {
        clearTimeout(timer);
        pending.abort();
      }
    } catch (error) {
      if (init.signal?.aborted) throw error;
      const transient = timeout.aborted || error instanceof TypeError ||
        (error instanceof ApiError && [502, 503, 504].includes(error.status));
      if (!transient) throw error;
      if (attempt === deadlines.length - 1 && error instanceof ApiError) throw error;
    }
  }
  throw new ApiError(0, 'The connection stalled. Check your network and retry.');
}

export const post = <T = any>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) });
const patch = <T = any>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  md: 'text/markdown',
};
/** Browsers report inconsistent MIME types (e.g. '' for .md); derive from the extension so bucket rules always match. */
const contentTypeFor = (file: File) => MIME[file.name.split('.').pop()?.toLowerCase() || ''] || 'application/octet-stream';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ChatResult {
  message: Message;
  userMessage?: Message;
  conversation?: Conversation;
  retrieval?: { usedVectorSearch: boolean; sources: number };
}

export const api = {
  // ---- workspaces
  async startWorkspace(saved: string | null, restored?: Session, signal?: AbortSignal) {
    const params = new URLSearchParams({ initial: '1' });
    if (saved) params.set('workspaceId', saved);
    return request<{
      workspaces: Workspace[];
      initial?: { id: string; documents: DocumentItem[]; conversations: Conversation[] };
    }>('/workspaces?' + params, { signal }, restored);
  },
  async getWorkspaces(): Promise<Workspace[]> {
    return (await request('/workspaces')).workspaces || [];
  },
  async createWorkspace(name: string, description?: string): Promise<Workspace> {
    return (await post('/workspaces', { name, description })).workspace;
  },
  async renameWorkspace(id: string, name: string): Promise<Workspace> {
    return (await patch(`/workspaces/${id}`, { name })).workspace;
  },
  async deleteWorkspace(id: string): Promise<void> {
    await request(`/workspaces/${id}`, { method: 'DELETE' });
  },

  // ---- dashboard
  async getDashboard(): Promise<{
    stats: DashboardStats;
    recentDocuments: DocumentItem[];
    recentConversations: Conversation[];
    activity: ActivityItem[];
  }> {
    return request('/dashboard');
  },

  // ---- documents
  async getDocuments(workspaceId?: string): Promise<DocumentItem[]> {
    return (await request(workspaceId ? `/documents?workspaceId=${workspaceId}` : '/documents')).documents || [];
  },
  async getDocument(id: string, signal?: AbortSignal): Promise<DocumentItem & { pages: DocumentPage[]; chunk_count: number }> {
    return (await request(`/documents/${id}`, { signal })).document;
  },
  async getDocumentDownloadUrl(id: string): Promise<string> {
    return (await request(`/documents/${id}/download-url`)).url;
  },
  async deleteDocument(id: string): Promise<void> {
    await request(`/documents/${id}`, { method: 'DELETE' });
  },
  /** Continue/finish server-side ingestion. Idempotent. */
  async processDocument(id: string): Promise<{ document: DocumentItem; more: boolean; retryAfterMs?: number }> {
    return post(`/documents/${id}/process`, {});
  },

  /**
   * Direct-to-storage upload (bypasses the ~4.5 MB Vercel body limit), then drives ingestion
   * until the document is ready or failed. `onUpdate` fires with every real status change.
   */
  async uploadDocument(
    file: File,
    workspaceId: string,
    onUpdate?: (doc: DocumentItem) => void,
    version?: {recordId?:string;effectiveOn:string;collection:string}
  ): Promise<DocumentItem> {
    const { document, upload } = await post('/documents/upload-url', {
      workspaceId,
      filename: file.name,
      size: file.size,...version,
    });
    const { error } = await supabase.storage
      .from('documents')
      .uploadToSignedUrl(upload.path, upload.token, file, { contentType: contentTypeFor(file),cacheControl:"0" });
    if (error) {
      await api.deleteDocument(document.id).catch(() => undefined);
      throw new ApiError(0, `Upload failed: ${error.message}`);
    }

    // A retry can now resume this exact stored file, even if the first process request fails.
    onUpdate?.(document);
    return api.finishProcessing(document.id, onUpdate);
  },

  async finishProcessing(id: string, onUpdate?: (doc: DocumentItem) => void): Promise<DocumentItem> {
    let lastProgress = -1;
    for (let idle = 0; idle < 120; idle++) {
      const { document, more, retryAfterMs } = await api.processDocument(id);
      if ((document.chunks_embedded ?? 0) > lastProgress) {
        lastProgress = document.chunks_embedded ?? 0;
        idle = 0;
      }
      onUpdate?.(document);
      if (!more || document.processing_status === 'ready' || document.processing_status === 'failed') return document;
      await sleep(Math.max(1000, retryAfterMs ?? 0));
    }
    throw new ApiError(0, 'Processing is taking unusually long. It will resume when you reopen DocuMind.');
  },

  // ---- conversations & chat
  async getConversations(workspaceId?: string): Promise<Conversation[]> {
    return (await request(workspaceId ? `/conversations?workspaceId=${workspaceId}` : '/conversations')).conversations || [];
  },
  async createConversation(workspaceId: string, title?: string): Promise<Conversation> {
    return (await post('/conversations', { workspaceId, title })).conversation;
  },
  async renameConversation(id: string, title: string): Promise<void> {
    await patch(`/conversations/${id}`, { title });
  },
  async deleteConversation(id: string): Promise<void> {
    await request(`/conversations/${id}`, { method: 'DELETE' });
  },
  async getMessages(conversationId: string): Promise<Message[]> {
    return (await request(`/conversations/${conversationId}/messages`)).messages || [];
  },

  /** Streams a grounded answer over SSE. The server creates the conversation if none is given. */
  async sendMessage(params: {
    conversationId?: string;
    workspaceId: string;
    query: string;
    documentIds?: string[];
    strictMode?: boolean;
    onChunk?: (text: string) => void;
    onStatus?: (status: string) => void;
    onMeta?: (meta: { conversation?: Conversation; userMessage?: Message }) => void;
  }): Promise<ChatResult> {
    const { onChunk, onStatus, onMeta, ...body } = params;
    const headers = { 'Content-Type': 'application/json' };
    let res: Response;
    try {
      res = await authenticatedFetch('/api/chat', { method: 'POST', headers, body: JSON.stringify({ ...body, stream: true }) });
    } catch {
      throw new ApiError(0, 'Network error. Check your connection and try again.');
    }
    if (!res.ok) throw await readError(res);
    if (!res.body) throw new ApiError(0, 'Streaming is not supported by this browser.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result: ChatResult | null = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() || '';
      for (const evt of events) {
        if (!evt.startsWith('data: ')) continue;
        let data: any;
        try {
          data = JSON.parse(evt.slice(6));
        } catch {
          continue;
        }
        if (data.type === 'meta') onMeta?.(data);
        else if (data.type === 'status') onStatus?.(data.message);
        else if (data.type === 'chunk') onChunk?.(data.text);
        else if (data.type === 'error') throw new ApiError(502, data.error || 'The request failed.');
        else if (data.type === 'done') result = data;
      }
    }
    if (!result) throw new ApiError(0, 'The connection was interrupted before the answer finished.');
    return result;
  },

  async search(workspaceId: string, q: string,documentId?:string): Promise<SearchHit[]> {
    return (await request(`/search?workspaceId=${workspaceId}&q=${encodeURIComponent(q)}${documentId?"&documentId="+encodeURIComponent(documentId):""}`)).hits || [];
  },

  // ---- intelligence (server caches results; pass force to regenerate)
  async summarize(documentId: string, force = false): Promise<DocumentSummary> {
    return (await post('/summarize', { documentId, force })).result;
  },
  async compare(documentIdA: string, documentIdB: string, force = false): Promise<DocumentComparison> {
    return (await post('/compare', { documentIdA, documentIdB, force })).result;
  },
  async extract(documentId: string, force = false): Promise<EntityExtractionResult> {
    return (await post('/extract', { documentId, force })).result;
  },
  async quiz(documentId: string, force = false): Promise<QuizQuestion[]> {
    return (await post('/quiz', { documentId, force })).result;
  },
  async insights(documentId: string, force = false): Promise<DocumentInsight> {
    return (await post('/insights', { documentId, force })).result;
  },

  async runDiagnostics(): Promise<{ ok: boolean; checks: Array<{ name: string; ok: boolean; detail: string }> }> {
    return post('/diagnostics', {});
  },

  async getHealth(): Promise<{ status: string; geminiConfigured: boolean; supabaseConfigured: boolean }> {
    const res = await fetch('/api/health');
    return res.json();
  },
};
