import { budget, IndexingPause, quotaDelay } from './embedding-limit.js';
import {createHash} from 'node:crypto';
import { chunkDocument } from './chunking.js';
import { config } from './config.js';
import { parseDocument } from './document-parser.js';
import { embedDocuments } from './embeddings.js';
import { Repo } from './repo.js';
import type { DocumentItem } from '../src/types.js';

export interface ProcessResult {
  document: DocumentItem;
  /** true when the client should call process again to continue (time budget exhausted). */
  more: boolean;
  retryAfterMs?: number;
}

/**
 * Resumable ingestion for serverless execution.
 *
 *   uploading -> extracting -> chunking -> embedding -> ready   (or failed)
 *
 * A Vercel function cannot keep working after it responds, and has a hard time limit, so
 * the pipeline is a state machine driven by repeated POST /documents/:id/process calls.
 * Each call does as much as fits in `processBudgetMs`, persists progress to Postgres, and
 * returns `more: true` if work remains. Calls are idempotent and guarded by a DB lock.
 */
export async function processDocument(repo: Repo, documentId: string): Promise<ProcessResult> {
  let doc = await repo.requireDocument(documentId);
  if (doc.processing_status === 'ready') return { document: doc, more: false };

  const remainingPause = Date.parse(doc.retry_at || '') - Date.now();
  if (remainingPause > 0) return { document: doc, more: true, retryAfterMs: remainingPause };
  const claimed = await repo.claimProcessing(documentId);
  if (!claimed) {
    // Another invocation is already working on it; the caller should simply poll again.
    return { document: doc, more: true };
  }

  let retryAt: string | undefined;
  let attempts = Number(doc.processing_error?.match(/attempt (\d+)/)?.[1] || 0);
  const started = Date.now();
  const timeLeft = () => config.processBudgetMs - (Date.now() - started);

  try {
    // Stage 1+2: extract text and chunk (only once).
    const pageCount = await repo.countPages(documentId);
    const needsExtraction = pageCount === 0 || !doc.chunks_total || doc.processing_status === 'uploading';
    if (needsExtraction) {
      if (!doc.file_path) throw new Error('Document has no stored file.');
      const { data: blob, error } = await repo.downloadForProcessing(doc.file_path);
      if (error || !blob) {
        // The browser may still be uploading (e.g. a second tab polling). Don't fail young uploads.
        const ageMs = Date.now() - new Date(doc.created_at).getTime();
        if (doc.processing_status === 'uploading' && ageMs < 3 * 60_000) return { document: doc, more: true };
        throw new Error(
          'The uploaded file was not found in storage. Please re-upload it. ' + (error?.message ?? '')
        );
      }
      await repo.setStatus(documentId, 'extracting');
      const buffer = Buffer.from(await blob.arrayBuffer());
      if (buffer.length > 25 * 1024 * 1024) throw new Error('File exceeds 25 MB.');
      const fingerprint = createHash('sha256').update(buffer).digest('hex');
      const parsed = await parseDocument(buffer, doc.name);

      const text = parsed.pages.map((p) => p.content).join('').replace(/\[Empty (Document|Page \d+)\]/g, '').trim();
      if (text.length < 20) {
        throw new Error(
          'No extractable text was found. The file may be empty, password-protected, or a scan without searchable text.'
        );
      }

      await repo.updateDocument(documentId, {content_sha256: fingerprint, parser_version: 'documind-page-v1'});
      await repo.replacePages(documentId, parsed.pages);
      await repo.setStatus(documentId, 'chunking');
      const chunks = chunkDocument(parsed, documentId);
      await repo.replaceChunks(documentId, chunks);
      await repo.updateDocument(documentId, {
        page_count: parsed.pageCount,
        word_count: parsed.wordCount,
        chunks_total: chunks.length,
        chunks_embedded: 0,
      });
      doc = await repo.requireDocument(documentId);
    }

    // Stage 3: embed in batches until done or out of time.
    await repo.setStatus(documentId, 'embedding');
    while (timeLeft() > 6_000) {
      const pending = await repo.getUnembeddedChunks(documentId, 16);
      if (pending.length === 0) break;
      let vectors: number[][];
      try {
        vectors = await embedDocuments(pending.map((p) => p.content));
        attempts = 0;
      } catch (error) {
        if (error instanceof IndexingPause) throw error;
        const wait = quotaDelay(error);
        if (wait === null) throw error;
        if (!wait || ++attempts > 5) {
          throw new Error('Gemini indexing quota exceeded. Progress is saved. Check your Gemini quota and retry when it resets.');
        }
        budget.pause(wait);
        throw new IndexingPause(wait);
      }
      await repo.setEmbeddings(pending.map((p, i) => ({ id: p.id, embedding: vectors[i] })));
      await repo.updateDocument(documentId, { chunks_embedded: await repo.countEmbedded(documentId) });
    }

    const remaining = await repo.getUnembeddedChunks(documentId, 1);
    if (remaining.length === 0) {
      await repo.updateDocument(documentId, {
        chunks_embedded: await repo.countEmbedded(documentId),
        processing_status: 'ready',
        processing_error: null,
      });
      return { document: await repo.requireDocument(documentId), more: false };
    }
    return { document: await repo.requireDocument(documentId), more: true };
  } catch (err: any) {
    if (err instanceof IndexingPause) {
      retryAt = new Date(Date.now() + err.waitMs).toISOString();
      const note = 'Indexing paused for Gemini’s rate limit. Resuming automatically' +
        (attempts ? ' (attempt ' + attempts + ')' : '') + '.';
      await repo.setStatus(documentId, 'embedding', note);
      const document = { ...await repo.requireDocument(documentId), retry_at: retryAt };
      return { document, more: true, retryAfterMs: err.waitMs };
    }
    const message = String(err?.message || err).slice(0, 500);
    await repo.setStatus(documentId, 'failed', message);
    return { document: await repo.requireDocument(documentId), more: false };
  } finally {
    await repo.releaseProcessing(documentId, retryAt);
  }
}
