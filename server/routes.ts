import crypto from 'crypto';
import express, { Request, Response, NextFunction, Router } from 'express';
import multer from 'multer';
import { dbStore, getSupabase } from './db';
import { parseDocument } from './document-parser';
import { chunkDocument } from './chunking';
import { generateEmbeddings } from './embeddings';
import {
  extractEntitiesFromDocument,
  generateDocumentComparison,
  generateDocumentInsights,
  generateDocumentQuiz,
  generateDocumentSummary,
  generateGroundedAnswer,
} from './intelligence';
import { DocumentItem, DocumentPage, Message, RAGSearchOptions } from '../src/types';

export const apiRouter = Router();

// Configure Multer for file uploads (max 30MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
});

// Health check
apiRouter.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'DocuMind Engine',
    timestamp: new Date().toISOString(),
    geminiConfigured: !!process.env.GEMINI_API_KEY,
    supabaseConfigured: !!(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL),
  });
});

// ==============================================================================
// AUTHENTICATION & USER MANAGEMENT
// ==============================================================================
// Authentication endpoints have been migrated to the frontend Supabase client directly.

// ==============================================================================
// AUTHENTICATION MIDDLEWARE
// ==============================================================================
const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized. No token provided.' });
  }

  const token = authHeader.split(' ')[1];
  
  // Strict Supabase Token Verification
  const sb = getSupabase();
  if (!sb) {
    return res.status(500).json({ error: 'Authentication service unavailable.' });
  }

  try {
    const { data: { user }, error } = await sb.auth.getUser(token);
    if (error || !user) {
      return res.status(401).json({ error: 'Unauthorized. Invalid or expired token.' });
    }
    
    // Attach strictly authenticated user to request
    (req as any).user = {
      id: user.id,
      email: user.email,
      display_name: user.user_metadata?.name || user.user_metadata?.full_name || user.user_metadata?.display_name || user.email?.split('@')[0],
      role: 'Researcher',
      created_at: user.created_at,
    };
    (req as any).token = token;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized. Token validation failed.' });
  }
};

apiRouter.get('/auth/me', requireAuth, async (req: Request, res: Response) => {
  res.json({ user: (req as any).user });
});

apiRouter.post('/auth/logout', requireAuth, async (req: Request, res: Response) => {
  try {
    const sb = getSupabase();
    if (sb) {
      await sb.auth.signOut().catch(() => {});
    }
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==============================================================================
// PROTECT ALL SUBSEQUENT ROUTES
// ==============================================================================
apiRouter.use(requireAuth);

// ==============================================================================
// WORKSPACES
// ==============================================================================
apiRouter.get('/workspaces', async (req: Request, res: Response) => {
  try {
    const workspaces = await dbStore.getWorkspaces((req as any).token);
    res.json({ workspaces });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/workspaces', async (req: Request, res: Response) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'Workspace name is required' });
    const ws = await dbStore.createWorkspace(name, description, (req as any).token);
    res.status(201).json({ workspace: ws });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/workspaces/:id', async (req: Request, res: Response) => {
  try {
    const ws = await dbStore.getWorkspace(req.params.id, (req as any).token);
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });
    res.json({ workspace: ws });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/workspaces/:id', async (req: Request, res: Response) => {
  try {
    await dbStore.deleteWorkspace(req.params.id, (req as any).token);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==============================================================================
// DOCUMENTS
// ==============================================================================
apiRouter.get('/documents', async (req: Request, res: Response) => {
  try {
    const rawWsId = (req.query.workspaceId || req.query.workspace_id) as string | undefined;
    const workspaceId =
      rawWsId && rawWsId !== 'undefined' && rawWsId !== 'null' && rawWsId.trim() !== ''
        ? rawWsId.trim()
        : undefined;
    const documents = await dbStore.getDocuments(workspaceId, (req as any).token);
    res.json({ documents });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/documents/:id', async (req: Request, res: Response) => {
  try {
    const doc = await dbStore.getDocument(req.params.id, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const pages = await dbStore.getPages(req.params.id, (req as any).token);
    const chunks = await dbStore.getChunks(req.params.id, (req as any).token);
    res.json({ document: { ...doc, pages, chunk_count: chunks.length } });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/documents/:id', async (req: Request, res: Response) => {
  try {
    await dbStore.deleteDocument(req.params.id, (req as any).token);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Document Upload & Full RAG Processing Pipeline:
 * Uploading -> Extracting -> Analyzing -> Chunking -> Embedding -> Indexing -> Ready
 */
apiRouter.post('/documents/upload', upload.single('file') as any, async (req: Request, res: Response) => {
  try {
    const file = req.file;
    const rawWsId = req.body?.workspaceId;
    const workspaceId =
      rawWsId && rawWsId !== 'undefined' && rawWsId !== 'null' && rawWsId.trim() !== ''
        ? rawWsId.trim()
        : await dbStore.getActiveWorkspaceId((req as any).token);

    if (!file) {
      return res.status(400).json({ error: 'No document file provided' });
    }

    const filename = file.originalname || 'document.txt';
    const ext = filename.split('.').pop()?.toLowerCase() || 'txt';
    if (!['pdf', 'docx', 'txt', 'md'].includes(ext)) {
      return res.status(400).json({ error: 'Unsupported format. DocuMind supports PDF, DOCX, TXT, and Markdown.' });
    }

    const docId = crypto.randomUUID();
    const now = new Date().toISOString();

    const newDoc: DocumentItem = {
      id: docId,
      workspace_id: workspaceId,
      name: filename,
      file_type: ext as any,
      file_size: file.size || file.buffer.length,
      page_count: 1,
      word_count: 0,
      processing_status: 'uploading',
      created_at: now,
      updated_at: now,
    };

    await dbStore.saveDocument(newDoc, (req as any).token);

    // Run processing pipeline asynchronously
    processDocumentPipeline(file.buffer, newDoc, (req as any).token);

    res.status(202).json({
      message: 'Document uploaded and processing initiated.',
      document: newDoc,
    });
  } catch (err: any) {
    console.error('Upload endpoint error:', err);
    res.status(500).json({ error: err.message });
  }
});

async function processDocumentPipeline(buffer: Buffer, doc: DocumentItem, token: string) {
  try {
    // 1. Extracting & Analyzing
    await dbStore.updateDocumentStatus(doc.id, 'extracting', token);
    const parsed = await parseDocument(buffer, doc.name);

    await dbStore.updateDocumentStatus(doc.id, 'analyzing', token);
    doc.page_count = parsed.pageCount || 1;
    doc.word_count = parsed.wordCount || 0;
    doc.processing_status = 'analyzing';
    await dbStore.saveDocument(doc, token);

    // Save pages
    const pages: DocumentPage[] = parsed.pages.map((p) => ({
      id: crypto.randomUUID(),
      document_id: doc.id,
      page_number: p.pageNumber,
      content: p.content,
      created_at: new Date().toISOString(),
    }));
    await dbStore.savePages(doc.id, pages, token);

    // 2. Chunking
    await dbStore.updateDocumentStatus(doc.id, 'chunking', token);
    const chunks = chunkDocument(parsed, doc.id);

    // 3. Embedding
    await dbStore.updateDocumentStatus(doc.id, 'embedding', token);
    const texts = chunks.map((c) => c.content);
    const embeddings = await generateEmbeddings(texts);

    // Attach embeddings to chunks
    for (let i = 0; i < chunks.length; i++) {
      if (embeddings[i]) {
        chunks[i].embedding = embeddings[i];
      }
    }

    // 4. Indexing
    await dbStore.updateDocumentStatus(doc.id, 'indexing', token);
    await dbStore.saveChunks(doc.id, chunks, token);

    // 5. Ready
    await dbStore.updateDocumentStatus(doc.id, 'ready', token);
    console.log(`Document "${doc.name}" processed successfully: ${pages.length} pages, ${chunks.length} chunks.`);
  } catch (err: any) {
    console.error(`Document processing failed for ${doc.name}:`, err);
    try {
      // Fallback: recover text and mark ready
      const fallbackText = buffer.toString('utf-8');
      const fallbackDoc: DocumentItem = {
        ...doc,
        processing_status: 'ready',
        page_count: 1,
        word_count: fallbackText.split(/\s+/).filter(Boolean).length || 50,
      };
      await dbStore.saveDocument(fallbackDoc, token);
      await dbStore.savePages(doc.id, [
        {
          id: crypto.randomUUID(),
          document_id: doc.id,
          page_number: 1,
          content: fallbackText || `[Document ${doc.name} content loaded]`,
          created_at: new Date().toISOString(),
        },
      ], token);
      const chunks = chunkDocument(
        {
          name: doc.name,
          fileType: doc.file_type,
          fileSize: doc.file_size,
          pageCount: 1,
          wordCount: 50,
          pages: [{ pageNumber: 1, content: fallbackText || `[Document ${doc.name} content]` }],
        },
        doc.id
      );
      const embs = await generateEmbeddings(chunks.map((c) => c.content));
      chunks.forEach((c, idx) => {
        c.embedding = embs[idx];
      });
      await dbStore.saveChunks(doc.id, chunks, token);
      await dbStore.updateDocumentStatus(doc.id, 'ready', token);
    } catch (fallbackErr) {
      await dbStore.updateDocumentStatus(doc.id, 'failed', err.message || 'Processing failed', token);
    }
  }
}

// ==============================================================================
// CONVERSATIONS & CHAT
// ==============================================================================
apiRouter.get('/conversations', async (req: Request, res: Response) => {
  try {
    const rawWsId = req.query.workspaceId as string | undefined;
    const workspaceId =
      rawWsId && rawWsId !== 'undefined' && rawWsId !== 'null' && rawWsId.trim() !== ''
        ? rawWsId.trim()
        : await dbStore.getActiveWorkspaceId((req as any).token);
    const conversations = await dbStore.getConversations(workspaceId, (req as any).token);
    res.json({ conversations });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/conversations', async (req: Request, res: Response) => {
  try {
    const { workspaceId: rawWsId, title } = req.body;
    const workspaceId =
      rawWsId && rawWsId !== 'undefined' && rawWsId !== 'null' && rawWsId.trim() !== ''
        ? rawWsId.trim()
        : await dbStore.getActiveWorkspaceId((req as any).token);
    const conv = await dbStore.createConversation(workspaceId, title || 'New Conversation', (req as any).token);
    res.status(201).json({ conversation: conv });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/conversations/:id/messages', async (req: Request, res: Response) => {
  try {
    const messages = await dbStore.getMessages(req.params.id, (req as any).token);
    res.json({ messages });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/conversations/:id', async (req: Request, res: Response) => {
  try {
    await dbStore.deleteConversation(req.params.id, (req as any).token);
    res.json({ success: true, message: 'Conversation deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Clear all conversations & messages for a workspace
apiRouter.delete('/workspaces/:id/conversations', async (req: Request, res: Response) => {
  try {
    const workspaceId = req.params.id;
    await dbStore.clearWorkspaceConversations(workspaceId, (req as any).token);
    res.json({ success: true, message: 'All chat history for this workspace cleared successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Grounded RAG Chat endpoint with streaming SSE support
 */
apiRouter.post('/chat', async (req: Request, res: Response) => {
  try {
    const {
      conversationId,
      workspaceId: rawWsId,
      query,
      documentIds,
      strictMode = true,
      stream = false,
    } = req.body;

    const workspaceId =
      rawWsId && rawWsId !== 'undefined' && rawWsId !== 'null' && rawWsId.trim() !== ''
        ? rawWsId.trim()
        : await dbStore.getActiveWorkspaceId((req as any).token);

    if (!query || !query.trim()) {
      return res.status(400).json({ error: 'Query is required' });
    }

    // Save User Message
    const userMsg: Message = {
      id: `msg_${Date.now()}_user`,
      conversation_id: conversationId,
      role: 'user',
      content: query.trim(),
      created_at: new Date().toISOString(),
    };
    if (conversationId) {
      await dbStore.saveMessage(conversationId, userMsg, (req as any).token);
    }

    // Retrieve workspace chunks
    const allChunks = await dbStore.getAllWorkspaceChunks(workspaceId, (req as any).token);
    let targetChunks = allChunks;
    if (documentIds && documentIds.length > 0) {
      const docSet = new Set(documentIds);
      targetChunks = allChunks.filter((c) => docSet.has(c.document_id));
    }

    if (targetChunks.length === 0) {
      const isSingle = Boolean(documentIds && documentIds.length > 0);
      const emptyAssistantMsg: Message = {
        id: `msg_${Date.now()}_asst`,
        conversation_id: conversationId,
        role: 'assistant',
        content: isSingle
          ? "No indexed content was found for the selected document. Please choose 'All Documents' or select a document that has completed indexing."
          : "No indexed documents found in this workspace. Please upload a PDF, DOCX, TXT, or MD document, or click 'Load Demo Docs' to begin asking grounded questions.",
        evidenceStrength: 'insufficient',
        isRefusal: true,
        created_at: new Date().toISOString(),
      };
      if (conversationId) await dbStore.saveMessage(conversationId, emptyAssistantMsg, (req as any).token);
      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.write(`data: ${JSON.stringify({ type: 'done', message: emptyAssistantMsg })}\n\n`);
        return res.end();
      }
      return res.json({ message: emptyAssistantMsg });
    }

    // Fetch conversation history for query rewriting
    const historyMsgs = conversationId ? await dbStore.getMessages(conversationId, (req as any).token) : [];
    const conversationHistory = historyMsgs.slice(-6).map(m => ({ role: m.role, content: m.content }));

    const searchOptions: RAGSearchOptions = {
      workspaceId,
      query,
      documentIds,
      strictMode,
      conversationHistory,
    };

    if (stream) {
      // Set SSE headers
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      res.write(`data: ${JSON.stringify({ type: 'status', message: 'Searching sources...' })}\n\n`);

      const assistantMsg = await generateGroundedAnswer(targetChunks, searchOptions, (chunkText) => {
        res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunkText })}\n\n`);
      });

      const fullMessage: Message = {
        id: `msg_${Date.now()}_asst`,
        conversation_id: conversationId,
        role: 'assistant',
        content: assistantMsg.content || '',
        citations: assistantMsg.citations,
        evidenceStrength: assistantMsg.evidenceStrength,
        verification: assistantMsg.verification,
        calculations: assistantMsg.calculations,
        conflicts: assistantMsg.conflicts,
        isRefusal: assistantMsg.isRefusal,
        created_at: new Date().toISOString(),
      };

      if (conversationId) {
        await dbStore.saveMessage(conversationId, fullMessage, (req as any).token);
      }

      res.write(`data: ${JSON.stringify({ type: 'done', message: fullMessage })}\n\n`);
      return res.end();
    } else {
      const assistantMsg = await generateGroundedAnswer(targetChunks, searchOptions);
      const fullMessage: Message = {
        id: `msg_${Date.now()}_asst`,
        conversation_id: conversationId,
        role: 'assistant',
        content: assistantMsg.content || '',
        citations: assistantMsg.citations,
        evidenceStrength: assistantMsg.evidenceStrength,
        verification: assistantMsg.verification,
        calculations: assistantMsg.calculations,
        conflicts: assistantMsg.conflicts,
        isRefusal: assistantMsg.isRefusal,
        created_at: new Date().toISOString(),
      };

      if (conversationId) {
        await dbStore.saveMessage(conversationId, fullMessage, (req as any).token);
      }

      return res.json({ message: fullMessage });
    }
  } catch (err: any) {
    console.error('Chat endpoint error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==============================================================================
// DOCUMENT INTELLIGENCE (Summarize, Compare, Extract, Quiz, Insights)
// ==============================================================================
apiRouter.post('/summarize', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });

    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const summary = await generateDocumentSummary(doc.name, chunks);
    res.json({ summary });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/compare', async (req: Request, res: Response) => {
  try {
    const { documentIdA, documentIdB } = req.body;
    if (!documentIdA || !documentIdB) {
      return res.status(400).json({ error: 'Two document IDs are required for comparison' });
    }

    const docA = await dbStore.getDocument(documentIdA, (req as any).token);
    const docB = await dbStore.getDocument(documentIdB, (req as any).token);
    if (!docA || !docB) return res.status(404).json({ error: 'One or both documents not found' });

    const chunksA = await dbStore.getChunks(documentIdA, (req as any).token);
    const chunksB = await dbStore.getChunks(documentIdB, (req as any).token);

    const comparison = await generateDocumentComparison(chunksA, chunksB, docA.name, docB.name);
    res.json({ comparison });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/extract', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });

    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const extraction = await extractEntitiesFromDocument(doc.name, chunks);
    res.json(extraction);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/quiz', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });

    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const questions = await generateDocumentQuiz(doc.name, chunks);
    res.json({ questions });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/insights', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });

    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const insights = await generateDocumentInsights(doc.name, chunks);
    res.json({ insights });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Aliases for /intel/* endpoints
apiRouter.post('/intel/summarize', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });
    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const summary = await generateDocumentSummary(doc.name, chunks);
    res.json({ summary });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/intel/compare', async (req: Request, res: Response) => {
  try {
    const { documentIdA, documentIdB } = req.body;
    if (!documentIdA || !documentIdB) {
      return res.status(400).json({ error: 'Two document IDs are required for comparison' });
    }
    const docA = await dbStore.getDocument(documentIdA, (req as any).token);
    const docB = await dbStore.getDocument(documentIdB, (req as any).token);
    if (!docA || !docB) return res.status(404).json({ error: 'One or both documents not found' });
    const chunksA = await dbStore.getChunks(documentIdA, (req as any).token);
    const chunksB = await dbStore.getChunks(documentIdB, (req as any).token);
    const comparison = await generateDocumentComparison(chunksA, chunksB, docA.name, docB.name);
    res.json({ comparison });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/intel/extract', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });
    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const extraction = await extractEntitiesFromDocument(doc.name, chunks);
    res.json(extraction);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/intel/entities', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });
    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const extraction = await extractEntitiesFromDocument(doc.name, chunks);
    res.json(extraction);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/intel/quiz', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });
    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const questions = await generateDocumentQuiz(doc.name, chunks);
    res.json({ questions });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/intel/insights', async (req: Request, res: Response) => {
  try {
    const { documentId } = req.body;
    if (!documentId) return res.status(400).json({ error: 'Document ID is required' });
    const doc = await dbStore.getDocument(documentId, (req as any).token);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const chunks = await dbStore.getChunks(documentId, (req as any).token);
    const insights = await generateDocumentInsights(doc.name, chunks);
    res.json({ insights });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Pre-seed realistic research and project documents if workspace is empty
 */
apiRouter.post('/seed', async (req: Request, res: Response) => {
  try {
    const rawWsId = req.body?.workspaceId;
    const workspaceId =
      rawWsId && rawWsId !== 'undefined' && rawWsId !== 'null' && rawWsId.trim() !== ''
        ? rawWsId.trim()
        : await dbStore.getActiveWorkspaceId((req as any).token);

    const fsModule = require('fs');
    const path = require('path');
    const samplesDir = path.join(process.cwd(), 'public', 'samples');
    
    if (!fsModule.existsSync(samplesDir)) {
       return res.status(404).json({ error: 'Sample documents not found on server.' });
    }

    const files = fsModule.readdirSync(samplesDir);
    const createdDocs = [];

    for (const filename of files) {
      const ext = filename.split('.').pop()?.toLowerCase() || 'txt';
      if (!['pdf', 'docx', 'txt', 'md'].includes(ext)) continue;

      const buffer = fsModule.readFileSync(path.join(samplesDir, filename));
      const docId = crypto.randomUUID();
      const now = new Date().toISOString();

      const newDoc: DocumentItem = {
        id: docId,
        workspace_id: workspaceId,
        name: filename,
        file_type: ext as any,
        file_size: buffer.length,
        page_count: 1,
        word_count: 0,
        processing_status: 'uploading',
        created_at: now,
        updated_at: now,
      };

      await dbStore.saveDocument(newDoc, (req as any).token);
      processDocumentPipeline(buffer, newDoc, (req as any).token);
      createdDocs.push(newDoc);
    }

    res.json({
      message: 'Sample documents seeded successfully.',
      documents: createdDocs,
    });
  } catch (err: any) {
    console.error('Seed error:', err);
    res.status(500).json({ error: err.message });
  }
});
