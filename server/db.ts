import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  Workspace,
  DocumentItem,
  DocumentPage,
  DocumentChunk,
  Conversation,
  Message,
  UserProfile,
} from '../src/types';

export function getAuthenticatedSupabase(token?: string): SupabaseClient | null {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!supabaseUrl) return null;

  if (token) {
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (anonKey) {
      return createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false },
      });
    }
  }

  // Fallback to service role if no token (ONLY for internal server operations, NOT recommended for user data)
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (serviceKey) {
    return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  }
  return null;
}

export class DocuMindStore {
  // WORKSPACES
  async getWorkspaces(token: string): Promise<Workspace[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('workspaces').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(w => ({
      id: w.id,
      name: w.name,
      description: w.description || '',
      document_count: 0,
      created_at: w.created_at,
      updated_at: w.updated_at,
    }));
  }

  async createWorkspace(name: string, description: string | undefined, token: string): Promise<Workspace> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    
    // RLS uses auth.uid() automatically!
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await sb.from('workspaces').insert([{
      name,
      description: description || '',
      user_id: user.id
    }]).select().single();
    if (error) throw error;
    
    return {
      id: data.id,
      name: data.name,
      description: data.description || '',
      document_count: 0,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  }

  async getWorkspace(id: string, token: string): Promise<Workspace | null> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('workspaces').select('*').eq('id', id).single();
    if (error || !data) return null;
    return {
      id: data.id,
      name: data.name,
      description: data.description || '',
      document_count: 0,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  }

  async deleteWorkspace(id: string, token: string): Promise<boolean> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { error } = await sb.from('workspaces').delete().eq('id', id);
    if (error) throw error;
    return true;
  }

  async getActiveWorkspaceId(token: string): Promise<string> {
    const w = await this.getWorkspaces(token);
    if (w.length > 0) return w[0].id;
    const nw = await this.createWorkspace('DocuMind Research', 'Default workspace', token);
    return nw.id;
  }

  // DOCUMENTS
  async getDocuments(workspaceId: string | undefined, token: string): Promise<DocumentItem[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    let query = sb.from('documents').select('*').order('created_at', { ascending: false });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map(this.mapDbDoc);
  }

  async getDocument(id: string, token: string): Promise<DocumentItem | null> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('documents').select('*').eq('id', id).single();
    if (error || !data) return null;
    return this.mapDbDoc(data);
  }

  async deleteDocument(id: string, token: string): Promise<boolean> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { error } = await sb.from('documents').delete().eq('id', id);
    if (error) throw error;
    return true;
  }

  async saveDocument(doc: DocumentItem, token: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) throw new Error('Not authenticated');

    let mime = 'text/plain';
    if (doc.file_type === 'pdf') mime = 'application/pdf';
    else if (doc.file_type === 'docx') mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (doc.file_type === 'md') mime = 'text/markdown';

    let dbStatus = 'PROCESSING';
    if (doc.processing_status === 'failed') dbStatus = 'FAILED';
    else if (doc.processing_status === 'uploading') dbStatus = 'UPLOADING';
    else if (doc.processing_status === 'ready') dbStatus = 'READY';

    const { error } = await sb.from('documents').upsert([{
      id: doc.id,
      workspace_id: doc.workspace_id,
      user_id: user.id,
      filename: doc.name,
      storage_path: `documents/${doc.id}/${doc.name}`,
      mime_type: mime,
      file_size: doc.file_size || 1024,
      page_count: doc.page_count || 1,
      status: dbStatus,
      error_message: doc.processing_error || null
    }]);
    if (error) throw error;
  }

  async updateDocumentStatus(docId: string, status: string, errorMsg?: string, token?: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) return;
    let dbStatus = 'PROCESSING';
    if (status === 'failed') dbStatus = 'FAILED';
    else if (status === 'uploading') dbStatus = 'UPLOADING';
    else if (status === 'ready') dbStatus = 'READY';

    await sb.from('documents').update({ status: dbStatus, error_message: errorMsg || null }).eq('id', docId);
  }

  async getPages(documentId: string, token: string): Promise<DocumentPage[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('document_pages').select('*').eq('document_id', documentId).order('page_number', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async savePages(docId: string, pages: DocumentPage[], token: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb || pages.length === 0) return;
    const { error } = await sb.from('document_pages').upsert(pages.map(p => ({
      id: p.id,
      document_id: docId,
      page_number: p.page_number,
      content: p.content,
      metadata: p.metadata || {}
    })));
    if (error) throw error;
  }

  async getChunks(documentId: string, token: string): Promise<DocumentChunk[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('document_chunks').select('*').eq('document_id', documentId).order('chunk_index', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async getAllWorkspaceChunks(workspaceId: string, token: string): Promise<DocumentChunk[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data: docs } = await sb.from('documents').select('id').eq('workspace_id', workspaceId);
    if (!docs || docs.length === 0) return [];
    
    const docIds = docs.map(d => d.id);
    const { data, error } = await sb.from('document_chunks').select('*').in('document_id', docIds);
    if (error) throw error;
    return data || [];
  }

  async saveChunks(docId: string, chunks: DocumentChunk[], token: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb || chunks.length === 0) return;
    const { error } = await sb.from('document_chunks').upsert(chunks.map(c => ({
      id: c.id,
      document_id: docId,
      
      chunk_index: c.chunk_index,
      content: c.content,
      embedding: c.embedding || null,
      metadata: c.metadata || {},
      token_count: c.token_count || 0
    })));
    if (error) throw error;
  }

  // CONVERSATIONS & CHAT
  async getConversations(workspaceId: string, token: string): Promise<Conversation[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('conversations').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async createConversation(workspaceId: string, title: string, token: string): Promise<Conversation> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await sb.from('conversations').insert([{
      workspace_id: workspaceId,
      user_id: user.id,
      title
    }]).select().single();
    if (error) throw error;
    return data;
  }

  async getMessages(conversationId: string, token?: string): Promise<Message[]> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) throw new Error('Supabase not configured');
    const { data, error } = await sb.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async saveMessage(conversationId: string, msg: Message, token?: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) return;
    await sb.from('messages').insert([{
      id: msg.id,
      conversation_id: conversationId,
      role: msg.role,
      content: msg.content,
      metadata: msg.metadata || {}
    }]);
  }

  async deleteConversation(id: string, token: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) return;
    await sb.from('conversations').delete().eq('id', id);
  }

  async clearWorkspaceConversations(workspaceId: string, token: string): Promise<void> {
    const sb = getAuthenticatedSupabase(token);
    if (!sb) return;
    await sb.from('conversations').delete().eq('workspace_id', workspaceId);
  }

  // AUTH (Legacy / Removed)
  async authenticateUser(email: string, pass: string) { throw new Error("Use frontend Supabase auth"); }
  async registerUser(u: any) { throw new Error("Use frontend Supabase auth"); }
  async authenticateSocial(p: any, e: any, n: any, a: any) { throw new Error("Use frontend Supabase auth"); }
  async getUserByToken(t: string) { throw new Error("Use Supabase client getUser()"); }
  async invalidateSession(t: string) { return true; }
  async seedDefaultDocuments() {}

  private mapDbDoc(row: any): DocumentItem {
    return {
      id: row.id,
      workspace_id: row.workspace_id,
      name: row.name || 'Document',
      file_type: row.file_type || 'txt',
      file_size: Number(row.file_size) || 0,
      page_count: Number(row.page_count) || 1,
      word_count: Number(row.word_count) || 0,
      processing_status: row.processing_status || 'ready',
      processing_error: row.processing_error || null,
      created_at: row.created_at || new Date().toISOString(),
      updated_at: row.updated_at || new Date().toISOString(),
    };
  }
}

export const dbStore = new DocuMindStore();
export function getSupabase(): SupabaseClient | null {
  return getAuthenticatedSupabase();
}
