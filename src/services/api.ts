import {
  AuthResponse,
  Conversation,
  DocumentComparison,
  DocumentInsight,
  DocumentItem,
  DocumentPage,
  DocumentSummary,
  EntityExtractionResult,
  Message,
  QuizQuestion,
  UserProfile,
  Workspace,
} from '../types';

async function safeJson<T = any>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : ({} as T);
  } catch (err) {
    if (!res.ok) {
      throw new Error(`Server error ${res.status}: ${text.slice(0, 100)}`);
    }
    throw new Error(`Malformed response from server: ${text.slice(0, 100)}`);
  }
}

async function fetchWithRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  maxRetries = 3
): Promise<Response> {
  let lastError: any;
  const token = typeof window !== 'undefined' ? localStorage.getItem('documind_auth_token') : null;
  const customInit = { ...(init || {}) };

  if (token) {
    customInit.headers = {
      ...(customInit.headers || {}),
      Authorization: `Bearer ${token}`,
    };
  }

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const res = await fetch(input, customInit);
      return res;
    } catch (err: any) {
      lastError = err;
      if (attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, 350 * Math.pow(1.5, attempt)));
      }
    }
  }
  throw lastError;
}

export const api = {
  // Workspaces
  async getWorkspaces(): Promise<Workspace[]> {
    const res = await fetchWithRetry('/api/workspaces');
    if (!res.ok) throw new Error('Failed to fetch workspaces');
    const data = await safeJson(res);
    return data.workspaces || [];
  },

  async createWorkspace(name: string, description?: string): Promise<Workspace> {
    const res = await fetchWithRetry('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    });
    if (!res.ok) throw new Error('Failed to create workspace');
    const data = await safeJson(res);
    return data.workspace;
  },

  async deleteWorkspace(id: string): Promise<void> {
    const res = await fetchWithRetry(`/api/workspaces/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete workspace');
  },

  // Documents
  async getDocuments(workspaceId?: string): Promise<DocumentItem[]> {
    const url = workspaceId ? `/api/documents?workspaceId=${workspaceId}` : '/api/documents';
    const res = await fetchWithRetry(url);
    if (!res.ok) throw new Error('Failed to fetch documents');
    const data = await safeJson(res);
    return data.documents || [];
  },

  async getDocument(id: string): Promise<DocumentItem & { pages: DocumentPage[]; chunk_count: number }> {
    const res = await fetchWithRetry(`/api/documents/${id}`);
    if (!res.ok) throw new Error('Failed to fetch document');
    const data = await safeJson(res);
    return data.document;
  },

  async uploadDocument(file: File, workspaceId: string): Promise<DocumentItem> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('workspaceId', workspaceId);

    const res = await fetchWithRetry('/api/documents/upload', {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const err = await safeJson(res).catch(() => ({ error: 'Failed to upload document' }));
      throw new Error(err.error || 'Failed to upload document');
    }
    const data = await safeJson(res);
    return data.document;
  },

  async deleteDocument(id: string): Promise<void> {
    const res = await fetchWithRetry(`/api/documents/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete document');
  },

  // Conversations & Chat
  async getConversations(workspaceId: string): Promise<Conversation[]> {
    const res = await fetchWithRetry(`/api/conversations?workspaceId=${workspaceId}`);
    if (!res.ok) throw new Error('Failed to fetch conversations');
    const data = await safeJson(res);
    return data.conversations || [];
  },

  async createConversation(workspaceId: string, title?: string): Promise<Conversation> {
    const res = await fetchWithRetry('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId, title }),
    });
    if (!res.ok) throw new Error('Failed to create conversation');
    const data = await safeJson(res);
    return data.conversation;
  },

  async getMessages(conversationId: string): Promise<Message[]> {
    const res = await fetchWithRetry(`/api/conversations/${conversationId}/messages`);
    if (!res.ok) throw new Error('Failed to fetch messages');
    const data = await safeJson(res);
    return data.messages || [];
  },

  async deleteConversation(id: string): Promise<void> {
    const res = await fetchWithRetry(`/api/conversations/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete conversation');
  },

  async clearWorkspaceConversations(workspaceId: string): Promise<void> {
    const res = await fetchWithRetry(`/api/workspaces/${workspaceId}/conversations`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to clear workspace chats');
  },

  async sendMessage(params: {
    conversationId: string;
    workspaceId: string;
    query: string;
    documentIds?: string[];
    strictMode?: boolean;
    onChunk?: (text: string) => void;
  }): Promise<Message> {
    const { conversationId, workspaceId, query, documentIds, strictMode, onChunk } = params;

    if (onChunk) {
      const response = await fetchWithRetry('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          workspaceId,
          query,
          documentIds,
          strictMode,
          stream: true,
        }),
      });

      if (!response.ok) {
        const err = await safeJson(response).catch(() => ({ error: 'Failed to send message' }));
        throw new Error(err.error || 'Failed to send message');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let finalMessage: Message | null = null;

      if (reader) {
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.type === 'chunk') {
                  onChunk(data.text);
                } else if (data.type === 'done') {
                  finalMessage = data.message;
                }
              } catch (e) {
                // Ignore parse errors
              }
            }
          }
        }
      }

      if (finalMessage) return finalMessage;
    }

    const res = await fetchWithRetry('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId,
        workspaceId,
        query,
        documentIds,
        strictMode,
        stream: false,
      }),
    });

    if (!res.ok) {
      const err = await safeJson(res).catch(() => ({ error: 'Failed to send message' }));
      throw new Error(err.error || 'Failed to send message');
    }

    const data = await safeJson(res);
    return data.message;
  },

  // Document Intelligence
  async summarize(documentId: string): Promise<DocumentSummary> {
    const res = await fetchWithRetry('/api/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId }),
    });
    if (!res.ok) throw new Error('Failed to summarize document');
    const data = await safeJson(res);
    return data.summary;
  },

  async compare(documentIdA: string, documentIdB: string): Promise<DocumentComparison> {
    const res = await fetchWithRetry('/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentIdA, documentIdB }),
    });
    if (!res.ok) throw new Error('Failed to compare documents');
    const data = await safeJson(res);
    return data.comparison;
  },

  async extract(documentId: string): Promise<EntityExtractionResult> {
    const res = await fetchWithRetry('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId }),
    });
    if (!res.ok) throw new Error('Failed to extract entities');
    return await safeJson(res);
  },

  async quiz(documentId: string): Promise<QuizQuestion[]> {
    const res = await fetchWithRetry('/api/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId }),
    });
    if (!res.ok) throw new Error('Failed to generate quiz');
    const data = await safeJson(res);
    return data.questions || [];
  },

  async insights(documentId: string): Promise<DocumentInsight> {
    const res = await fetchWithRetry('/api/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId }),
    });
    if (!res.ok) throw new Error('Failed to generate insights');
    const data = await safeJson(res);
    return data.insights;
  },

  async seedDemoDocuments(workspaceId: string): Promise<DocumentItem[]> {
    const res = await fetchWithRetry('/api/seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId }),
    });
    if (!res.ok) throw new Error('Failed to seed demo documents');
    const data = await safeJson(res);
    return data.documents || [];
  },

  async getHealth() {
    const res = await fetchWithRetry('/api/health');
    return await safeJson(res);
  },

  // Authentication & Users
  async socialLogin(provider: 'google', email?: string, name?: string): Promise<AuthResponse> {
    const { supabase } = await import('../lib/supabase');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: provider,
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
      throw new Error(`Failed to sign in with ${provider}: ${error.message}`);
    }

    // signInWithOAuth initiates a redirect, so the function will not return a resolved user immediately.
    // The main App component will need to capture the session on redirect.
    // We return a dummy response here just to satisfy the type, but the page will redirect.
    return { user: { id: '', email: '', display_name: '', role: 'Researcher', created_at: '' }, token: '' };
  },

  
  async resetPassword(email: string): Promise<void> {
    const { supabase } = await import('../lib/supabase');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/reset-password',
    });
    if (error) throw new Error(error.message);
  },
async login(email: string, password?: string): Promise<AuthResponse> {
    const { supabase } = await import('../lib/supabase');
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: password || '',
    });

    if (error || !data.user || !data.session) {
      throw new Error(error?.message || 'Login failed');
    }

    const userProfile: UserProfile = {
      id: data.user.id,
      email: data.user.email || '',
      display_name: data.user.user_metadata?.name || data.user.user_metadata?.full_name || data.user.email?.split('@')[0],
      role: 'Researcher',
      created_at: data.user.created_at,
    };

    if (typeof window !== 'undefined') {
      localStorage.setItem('documind_auth_token', data.session.access_token);
      localStorage.setItem('documind_user', JSON.stringify(userProfile));
    }

    return { user: userProfile, token: data.session.access_token };
  },

  async signup(email: string, password?: string, name?: string): Promise<AuthResponse> {
    const { supabase } = await import('../lib/supabase');
    const { data, error } = await supabase.auth.signUp({
      email,
      password: password || '',
      options: {
        data: {
          name: name || email.split('@')[0],
        }
      }
    });

    if (error || !data.user) {
      throw new Error(error?.message || 'Sign up failed');
    }
    
    // Supabase returns session on auto-confirm
    const session = data.session;
    const userProfile: UserProfile = {
      id: data.user.id,
      email: data.user.email || '',
      display_name: name || data.user.user_metadata?.name || data.user.email?.split('@')[0],
      role: 'Researcher',
      created_at: data.user.created_at,
    };

    if (session && typeof window !== 'undefined') {
      localStorage.setItem('documind_auth_token', session.access_token);
      localStorage.setItem('documind_user', JSON.stringify(userProfile));
      return { user: userProfile, token: session.access_token };
    }
    
    return { user: userProfile, token: '' };
  },

  async getMe(): Promise<UserProfile | null> {
    try {
      const res = await fetchWithRetry('/api/auth/me');
      if (!res.ok) return null;
      const data = await safeJson(res);
      return data.user || null;
    } catch {
      return null;
    }
  },

  async logout(): Promise<void> {
    try {
      await fetchWithRetry('/api/auth/logout', { method: 'POST' });
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('documind_auth_token');
        localStorage.removeItem('documind_user');
      }
      try {
        const { supabase } = await import('../lib/supabase');
        await supabase.auth.signOut();
      } catch (err) {
        // ignore
      }
    }
  },
};
