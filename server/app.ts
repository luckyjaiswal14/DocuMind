import {controls,admin,dateOnly} from './controls.js';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import type { Message } from '../src/types.js';
import { config, configStatus } from './config.js';
import { badRequest, HttpError, notFound } from './errors.js';
import { processDocument } from './ingest.js';
import {
  extractEntitiesFromDocument,
  generateDocumentComparison,
  generateDocumentInsights,
  generateDocumentQuiz,
  generateDocumentSummary,
  generateGroundedAnswer,
} from './intelligence.js';
import { isUuid, Repo } from './repo.js';
import { hybridRetrieve } from './retrieval.js';
import { embedQuery } from './embeddings.js';
import { generateContentSafe } from './gemini.js';
import { authenticate } from './supabase.js';

const ALLOWED_TYPES = ['pdf', 'txt'] as const;

type AuthedHandler = (req: Request, res: Response, repo: Repo) => Promise<unknown> | unknown;

/** Wraps a handler: authenticates, builds the RLS-scoped repo, and funnels errors to one place. */
const secured = (fn: AuthedHandler): RequestHandler => async (req, res, next) => {
  try {
    const start = performance.now();
    const auth = await authenticate(req);
    res.locals.authMs = Math.round(performance.now() - start);
    await fn(req, res, new Repo(auth.db, auth.user.id));
  } catch (err) {
    next(err);
  }
};

const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const uuidParam = (v: unknown, label: string): string => {
  if (!isUuid(v)) throw badRequest(`Invalid ${label}`);
  return v;
};

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const api = express.Router();
  let firstRequest = true;
  api.use((req, res, next) => {
    const first = firstRequest;
    firstRequest = false;
    const boot = req.path === '/workspaces' && req.query.initial === '1';
    if (boot || first) {
      const started = performance.now();
      res.on('finish', () => {
        // First request per process is a proxy, not platform initialization time.
        console.info('dm-boot ' + JSON.stringify({
          first, boot, region: process.env.VERCEL_REGION, status: res.statusCode,
          authMs: res.locals.authMs, totalMs: Math.round(performance.now() - started),
        }));
      });
    }
    next();
  });
  api.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next()});
  controls(api,secured);

  api.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'DocuMind', timestamp: new Date().toISOString(), ...configStatus() });
  });

  // ----------------------------------------------------------- diagnostics
  /** First-run self test: proves schema, storage and both Gemini models work with the real keys. */
  api.post('/diagnostics', secured(async (_req, res, repo) => {
    const checks: Array<{ name: string; ok: boolean; detail: string }> = [];
    const run = async (name: string, fn: () => Promise<string>) => {
      try {
        checks.push({ name, ok: true, detail: await fn() });
      } catch (e: any) {
        checks.push({ name, ok: false, detail: String(e?.message || e).slice(0, 300) });
      }
    };
    await run('Database schema (migrations applied)', async () => {
      const a = await repo.db.from('analysis_runs').select('id', { head: true, count: 'exact' });
      if (a.error) throw new Error(`${a.error.message}. Apply the project migrations in order.`);
      const d = await repo.db.from('documents').select('lock_until, chunks_total, chunks_embedded, record_id, revoked_at, content_sha256').limit(1);
      if (d.error) throw new Error(`${d.error.message}. Apply the project migrations in order.`);
      const r = await repo.db.rpc('match_document_chunks', {
        query_embedding: null, query_text: 'x', match_workspace_id: crypto.randomUUID(), filter_document_ids: null, match_count: 1,
      });
      if (r.error) throw new Error(`Search function missing or invalid: ${r.error.message}`);
      return 'Tables, columns and match_document_chunks() are present';
    });
    await run('Storage bucket "documents"', async () => {
      const l = await repo.db.storage.from(config.storageBucket).list(repo.userId, { limit: 1 });
      if (l.error) throw new Error(`${l.error.message}. Check the private bucket exists and storage policies were applied.`);
      return 'Bucket reachable with your session';
    });
    await run(`Gemini embeddings (${config.models.embedding})`, async () => {
      const v = await embedQuery('connection test');
      return `OK, ${v.length}-dimensional vector`;
    });
    await run(`Gemini text model (${config.models.text})`, async () => {
      const r = await generateContentSafe({ contents: 'Reply with the single word OK.', config: { temperature: 0 } });
      return `OK, replied "${String(r.text || '').trim().slice(0, 40)}"`;
    });
    res.json({ ok: checks.every((c) => c.ok), checks });
  }));

  // ------------------------------------------------------------- dashboard
  api.get('/dashboard', secured(async (_req, res, repo) => {
    const [stats, recentDocuments, recentConversations, activity] = await Promise.all([
      repo.stats(),
      repo.listDocuments(undefined, 8),
      repo.listConversations(undefined, 6),
      repo.activity(10),
    ]);
    res.json({ stats, recentDocuments, recentConversations, activity });
  }));

  // ------------------------------------------------------------ workspaces
  api.get('/workspaces', secured(async (req, res, repo) => {
    if (req.query.initial !== '1') {
      res.json({ workspaces: await repo.listWorkspaces() });
      return;
    }
    // One authenticated round trip for initial navigation. The stored ID is
    // only a preference. RLS and the current membership list govern access.
    const saved = isUuid(req.query.workspaceId) ? String(req.query.workspaceId) : undefined;
    const list = repo.listWorkspaces();
    const load = (id: string) => Promise.all([repo.listDocuments(id), repo.listConversations(id)]);
    const [workspaces, prefetched] = await Promise.all([list, saved ? load(saved) : null]);
    const active = workspaces.find(w => w.id === saved) ?? workspaces[0];
    if (!active) {
      res.json({ workspaces });
      return;
    }
    const [documents, conversations] = active.id === saved && prefetched ? prefetched : await load(active.id);
    res.json({ workspaces, initial: { id: active.id, documents, conversations } });
  }));

  api.post('/workspaces', secured(async (req, res, repo) => {
    const name = str(req.body?.name, 120);
    if (!name) throw badRequest('Workspace name is required');
    res.status(201).json({ workspace: await repo.createWorkspace(name, str(req.body?.description)) });
  }));

  api.patch('/workspaces/:id', secured(async (req, res, repo) => {
    const id = uuidParam(req.params.id, 'workspace id');
    await admin(repo,id);
    const name = req.body?.name !== undefined ? str(req.body.name, 120) : undefined;
    if (name !== undefined && !name) throw badRequest('Workspace name cannot be empty');
    res.json({ workspace: await repo.updateWorkspace(id, { name, description: req.body?.description !== undefined ? str(req.body.description) : undefined }) });
  }));

  api.delete('/workspaces/:id', secured(async (req, res, repo) => {
    await admin(repo,req.params.id);
    await repo.deleteWorkspace(uuidParam(req.params.id, 'workspace id'));
    res.json({ success: true });
  }));

  // ------------------------------------------------------------- documents
  api.get('/documents', secured(async (req, res, repo) => {
    const ws = isUuid(req.query.workspaceId) ? (req.query.workspaceId as string) : undefined;
    res.json({ documents: await repo.listDocuments(ws) });
  }));

  api.get('/documents/:id', secured(async (req, res, repo) => {
    const id = uuidParam(req.params.id, 'document');
    // Both queries use the caller's RLS policies. Return nothing until both succeed.
    const [doc, pages] = await Promise.all([repo.requireDocument(id), repo.getPages(id)]);
    res.json({ document: { ...doc, pages, chunk_count: doc.chunks_total ?? 0 } });
  }));

  api.get('/documents/:id/status', secured(async (req, res, repo) => {
    res.json({ document: await repo.requireDocument(req.params.id) });
  }));

  /**
   * Step 1 of upload. Vercel functions cap request bodies at ~4.5 MB, so files never pass through
   * the API: we create the row and hand back a signed Supabase Storage upload token.
   */
  api.post('/documents/upload-url', secured(async (req, res, repo) => {
    const workspaceId = uuidParam(req.body?.workspaceId, 'workspace id');
    const filename = str(req.body?.filename, 200);
    const size = Number(req.body?.size) || 0;
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    if (!filename) throw badRequest('Filename is required');
    if (!(ALLOWED_TYPES as readonly string[]).includes(ext)) {
      throw badRequest('Unsupported format. DocuMind supports searchable PDF and UTF-8 TXT.');
    }
    if (size <= 0) throw badRequest('The file is empty.');
    if (size > config.maxUploadBytes) {
      throw badRequest(`File is too large. The limit is ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`);
    }
    if (!(await repo.getWorkspace(workspaceId))) throw notFound('Workspace not found');

    const id = crypto.randomUUID();
    const safeName = filename.replace(/[^\w.\-]+/g, '_').slice(-120) || `document.${ext}`;
    const path = `${repo.userId}/${id}/${safeName}`;
    await admin(repo,workspaceId);
    const record_id=req.body.recordId ? uuidParam(req.body.recordId,'record') : id;
    const effective_on=dateOnly(req.body.effectiveOn??new Date().toISOString().slice(0,10));
    const collection=str(req.body.collection,80)||'General';
    const document = await repo.createDocument({
      id,
      workspace_id: workspaceId,
      name: filename,
      file_type: ext as (typeof ALLOWED_TYPES)[number],
      file_size: size,
      file_path: path,record_id,effective_on,collection,
    });
    const { data, error } = await repo.db.storage.from(config.storageBucket).createSignedUploadUrl(path);
    if(error||!data) await repo.db.from("documents").delete().eq("id",id);
    if (error || !data) throw new HttpError(500, `Could not prepare upload: ${error?.message ?? 'storage error'}`);

    res.status(201).json({ document, upload: { path: data.path, token: data.token } });
  }));

  /** Step 2: drive ingestion. Idempotent; call repeatedly while `more` is true. */
  api.post('/documents/:id/process', secured(async (req, res, repo) => {
    await admin(repo,(await repo.requireDocument(uuidParam(req.params.id,'document'))).workspace_id);
    const result = await processDocument(repo, uuidParam(req.params.id, 'document id'));
    res.json(result);
  }));

  api.get('/documents/:id/download-url', secured(async (req, res, repo) => {
    const doc = await repo.requireDocument(req.params.id);
    if (!doc.file_path || doc.processing_status!== 'ready') throw notFound('No available stored file for this document');
    const { data, error } = await repo.db.storage.from(config.storageBucket).createSignedUrl(doc.file_path, 45);
    if (error || !data) throw new HttpError(500, error?.message ?? 'Could not create download link');
    res.json({ url: data.signedUrl, expiresIn: 45 });
  }));

  api.delete('/documents/:id', secured(async (req, res, repo) => {
    await admin(repo,(await repo.requireDocument(uuidParam(req.params.id,'document'))).workspace_id);
    await repo.deleteDocument(uuidParam(req.params.id, 'document id'));
    res.json({ success: true });
  }));

  // --------------------------------------------------------- conversations
  api.get('/conversations', secured(async (req, res, repo) => {
    const ws = isUuid(req.query.workspaceId) ? (req.query.workspaceId as string) : undefined;
    res.json({ conversations: await repo.listConversations(ws) });
  }));

  api.post('/conversations', secured(async (req, res, repo) => {
    const workspaceId = uuidParam(req.body?.workspaceId, 'workspace id');
    res.status(201).json({ conversation: await repo.createConversation(workspaceId, str(req.body?.title, 120) || 'New conversation') });
  }));

  api.patch('/conversations/:id', secured(async (req, res, repo) => {
    const title = str(req.body?.title, 120);
    if (!title) throw badRequest('Title is required');
    await repo.requireConversation(req.params.id);
    await repo.renameConversation(req.params.id, title);
    res.json({ success: true });
  }));

  api.get('/conversations/:id/messages', secured(async (req, res, repo) => {
    await repo.requireConversation(req.params.id);
    res.json({ messages: await repo.getMessages(req.params.id) });
  }));

  api.delete('/conversations/:id', secured(async (req, res, repo) => {
    await repo.requireConversation(req.params.id);
    await repo.deleteConversation(req.params.id);
    res.json({ success: true });
  }));

  // ------------------------------------------------------------------ chat
  api.post('/chat', secured(async (req, res, repo) => {
    const query = str(req.body?.query, 4000);
    if (!query) throw badRequest('Query is required');
    const workspaceId = uuidParam(req.body?.workspaceId, 'workspace id');
    const documentIds: string[] = Array.isArray(req.body?.documentIds) ? req.body.documentIds.filter(isUuid).slice(0, 50) : [];
    const strictMode = req.body?.strictMode !== false;
    const stream = req.body?.stream === true;

    if (!(await repo.getWorkspace(workspaceId))) throw notFound('Workspace not found');

    if(req.body?.documentIds!==undefined && (!Array.isArray(req.body.documentIds)||req.body.documentIds.length!==documentIds.length))throw badRequest('Invalid document scope');
    for(const v of documentIds){const doc=await repo.requireDocument(v);if(doc.workspace_id!==workspaceId||doc.processing_status!=='ready')throw notFound('Source unavailable')}
    // Create the conversation on first message so the client never needs a separate round trip.
    let conversationId: string | undefined = req.body?.conversationId;
    let conversation = undefined as Awaited<ReturnType<Repo['createConversation']>> | undefined;
    if (conversationId) {
      const existing = await repo.requireConversation(conversationId);
      if (existing.workspace_id !== workspaceId) throw badRequest('Conversation belongs to a different workspace');
      if (existing.title === 'New conversation') await repo.renameConversation(existing.id, query.slice(0, 60));
    } else {
      conversation = await repo.createConversation(workspaceId, query.slice(0, 60));
      conversationId = conversation.id;
    }

    const history = (await repo.getMessages(conversationId!)).slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const userMessage = await repo.saveMessage(conversationId!, { role: 'user', content: query });

    const send = (payload: unknown) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      send({ type: 'meta', conversation, userMessage });
      send({ type: 'status', message: 'Searching your documents…' });
    }

    try {
      const { retrieval, ...answer } = await generateGroundedAnswer(
        repo,
        { workspaceId, query, documentIds, strictMode, conversationHistory: history },
        stream ? (text) => send({ type: 'chunk', text }) : undefined
      );
      const saved: Message = await repo.saveMessage(conversationId!, {
        role: 'assistant',
        content: answer.content || '',query,selectionModel:answer.selectionModel,
        citations: answer.citations,
        evidenceStrength: answer.evidenceStrength,
        verification: answer.verification,
        calculations: answer.calculations,
        conflicts: answer.conflicts,
        isRefusal: answer.isRefusal,
      });
      const payload = { message: saved, conversation, userMessage, retrieval };
      if (stream) {
        send({ type: 'done', ...payload });
        res.end();
      } else {
        res.json(payload);
      }
    } catch (err: any) {
      if (stream) {
        send({ type: 'error', error: err?.message || 'Chat failed' });
        res.end();
      } else {
        throw err;
      }
    }
  }));

  // ---------------------------------------------------------------- search
  api.get('/search', secured(async (req, res, repo) => {
    const q = str(req.query.q, 300);
    const workspaceId = uuidParam(req.query.workspaceId, 'workspace id');
    if (q.length < 2) return res.json({ hits: [] });
    const ids=req.query.documentId?[uuidParam(req.query.documentId,'document id')]:undefined
    const { evidence } = await hybridRetrieve(repo, { workspaceId, query: q, documentIds:ids,topK: 10 });
    res.json({
      hits: evidence.map((e) => ({
        document_id: e.chunk.document_id,
        document_name: e.chunk.metadata.document_name,
        page_number: e.chunk.page_number,
        snippet: e.chunk.content.slice(0, 280),
        citation:{id:e.chunk.id,chunk_id:e.chunk.id,document_name:e.chunk.metadata.document_name,document_id:e.chunk.document_id,page_number:e.chunk.page_number,quoted_text:e.chunk.content,
        anchor:{version:e.chunk.document_id,page:e.chunk.page_number,start:e.chunk.metadata.start,end:e.chunk.metadata.end,quote:e.chunk.content}},
        score: e.score,
      })),
    });
  }));

  // ---------------------------------------------------------- intelligence
  async function analysis<T>(
    repo: Repo,
    res: Response,
    req: Request,
    kind: 'summary' | 'entities' | 'quiz' | 'insights',
    run: (name: string, chunks: Awaited<ReturnType<Repo['getChunks']>>) => Promise<T>
  ) {
    const doc = await repo.requireDocument(uuidParam(req.body?.documentId, 'document id'));
    if (doc.processing_status !== 'ready') throw new HttpError(409, 'This document is still processing.');
    if (req.body?.force !== true) {
      const cached = await repo.getCachedAnalysis(kind, [doc.id], doc.updated_at);
      const entry = cached as {studyVersion?:number; value?:unknown}|null;
      if (entry?.studyVersion===2 && entry.value) return res.json({result:entry.value,cached:true});
    }
    const result = await run(doc.name, await repo.getChunks(doc.id));
    await repo.saveAnalysis(kind, doc.workspace_id, [doc.id], {studyVersion:2,value:result});
    res.json({ result, cached: false });
  }

  api.post('/summarize', secured((req, res, repo) => analysis(repo, res, req, 'summary', generateDocumentSummary)));
  api.post('/extract', secured((req, res, repo) => analysis(repo, res, req, 'entities', extractEntitiesFromDocument)));
  api.post('/quiz', secured((req, res, repo) => analysis(repo, res, req, 'quiz', generateDocumentQuiz)));
  api.post('/insights', secured((req, res, repo) => analysis(repo, res, req, 'insights', generateDocumentInsights)));

  api.post('/compare', secured(async (req, res, repo) => {
    const a = await repo.requireDocument(uuidParam(req.body?.documentIdA, 'document id A'));
    const b = await repo.requireDocument(uuidParam(req.body?.documentIdB, 'document id B'));
    if(a.workspace_id!==b.workspace_id) throw badRequest('Choose versions in the same workspace.');
    if (a.id === b.id) throw badRequest('Choose two different documents.');
    if (a.processing_status !== 'ready' || b.processing_status !== 'ready') throw new HttpError(409, 'Both documents must finish processing first.');
    const ids = [a.id, b.id].sort();
    const newer = a.updated_at > b.updated_at ? a.updated_at : b.updated_at;
    if (req.body?.force !== true) {
      const cached = await repo.getCachedAnalysis('comparison', ids, newer);
      if (cached) return res.json({ result: cached, cached: true });
    }
    const result = await generateDocumentComparison(await repo.getChunks(a.id), await repo.getChunks(b.id), a.name, b.name);
    await repo.saveAnalysis('comparison', a.workspace_id, ids, result);
    res.json({ result, cached: false });
  }));

  api.use((_req, _res, next) => next(notFound('Unknown API route')));
  app.use('/api', api);

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(`[api] ${req.method} ${req.path}:`, err);
    if (res.headersSent) return res.end();
    res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? 'Internal server error' : err.message });
  });

  return app;
}
