import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../server/embeddings', () => ({
  embedDocuments: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2])),
  embedQuery: vi.fn(),
}));
vi.mock('../server/document-parser', () => ({
  parseDocument: vi.fn(),
}));

import { processDocument } from '../server/ingest';
import { embedDocuments } from '../server/embeddings';
import { parseDocument } from '../server/document-parser';

/** Minimal in-memory stand-in for Repo covering exactly what the ingestion state machine uses. */
function fakeRepo(initial: Partial<any> = {}, storage: { blob: Blob | null; error?: string } = { blob: new Blob(['x']) }) {
  const doc: any = {
    id: 'doc1', name: 'a.txt', file_path: 'u/doc1/a.txt', file_type: 'txt', processing_status: 'uploading',
    chunks_total: 0, chunks_embedded: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...initial,
  };
  const state = { pages: [] as any[], chunks: [] as any[], locked: false, releases: 0 };
  const repo: any = {
    downloadForProcessing: async () => ({data:storage.blob,error:storage.blob?null:{message:storage.error}}),
    db: { storage: { from: () => ({ download: async () => (storage.blob ? { data: storage.blob, error: null } : { data: null, error: { message: storage.error ?? 'Object not found' } }) }) } },
    requireDocument: async () => ({ ...doc }),
    claimProcessing: async () => { if (state.locked) return false; state.locked = true; return true; },
    releaseProcessing: async () => { state.locked = false; state.releases++; },
    countPages: async () => state.pages.length,
    setStatus: async (_id: string, status: string, err: string | null = null) => { doc.processing_status = status; doc.processing_error = err; },
    updateDocument: async (_id: string, patch: any) => { Object.assign(doc, patch); },
    replacePages: async (_id: string, pages: any[]) => { state.pages = pages; },
    replaceChunks: async (_id: string, chunks: any[]) => { state.chunks = chunks.map((c) => ({ ...c, embedded: false })); },
    getUnembeddedChunks: async (_id: string, limit: number) => state.chunks.filter((c) => !c.embedded).slice(0, limit),
    countEmbedded: async () => state.chunks.filter((c) => c.embedded).length,
    setEmbeddings: async (items: any[]) => { items.forEach((i) => { state.chunks.find((c) => c.id === i.id).embedded = true; }); },
  };
  return { repo, doc, state };
}

const parsedDoc = {
  name: 'a.txt', fileType: 'txt', fileSize: 10, pageCount: 1, wordCount: 60,
  pages: [{ pageNumber: 1, content: 'This is a perfectly readable paragraph with enough words to be chunked into the index. '.repeat(4) }],
};

beforeEach(() => {
  vi.mocked(parseDocument).mockReset().mockResolvedValue(parsedDoc as any);
  vi.mocked(embedDocuments).mockClear();
  vi.mocked(embedDocuments).mockImplementation(async (texts: string[]) => texts.map(() => [0.1, 0.2]));
});

describe('processDocument', () => {
  it('runs extract -> chunk -> embed and ends ready with progress recorded', async () => {
    const { repo, doc, state } = fakeRepo();
    const res = await processDocument(repo, 'doc1');
    expect(res.more).toBe(false);
    expect(doc.processing_status).toBe('ready');
    expect(doc.chunks_total).toBe(state.chunks.length);
    expect(doc.chunks_embedded).toBe(state.chunks.length);
    expect(state.pages).toHaveLength(1);
    expect(state.locked).toBe(false); // lock always released
  });

  it('is a no-op for a document that is already ready', async () => {
    const { repo, state } = fakeRepo({ processing_status: 'ready' });
    const res = await processDocument(repo, 'doc1');
    expect(res.more).toBe(false);
    expect(parseDocument).not.toHaveBeenCalled();
    expect(state.releases).toBe(0);
  });

  it('does not start a second concurrent run (lock held)', async () => {
    const { repo, state } = fakeRepo();
    state.locked = true;
    const res = await processDocument(repo, 'doc1');
    expect(res.more).toBe(true);
    expect(parseDocument).not.toHaveBeenCalled();
  });

  it('fails honestly (no fake text) when the file has no extractable text', async () => {
    vi.mocked(parseDocument).mockResolvedValue({ ...parsedDoc, pages: [{ pageNumber: 1, content: '[Empty Document]' }] } as any);
    const { repo, doc } = fakeRepo();
    const res = await processDocument(repo, 'doc1');
    expect(res.more).toBe(false);
    expect(doc.processing_status).toBe('failed');
    expect(doc.processing_error).toMatch(/No extractable text/);
  });

  it('marks failed with the real error when embedding fails, and a retry resumes without re-parsing', async () => {
    vi.mocked(embedDocuments).mockRejectedValueOnce(new Error('quota exceeded'));
    const { repo, doc, state } = fakeRepo();
    await processDocument(repo, 'doc1');
    expect(doc.processing_status).toBe('failed');
    expect(doc.processing_error).toContain('quota exceeded');
    expect(state.chunks.length).toBeGreaterThan(0);

    vi.mocked(parseDocument).mockClear();
    const retry = await processDocument(repo, 'doc1');
    expect(parseDocument).not.toHaveBeenCalled(); // chunks already saved
    expect(retry.document.processing_status).toBe('ready');
  });

  it('does not fail a young upload whose file has not landed in storage yet', async () => {
    const { repo, doc } = fakeRepo({}, { blob: null });
    const res = await processDocument(repo, 'doc1');
    expect(res.more).toBe(true);
    expect(doc.processing_status).toBe('uploading');
  });

  it('fails an old upload whose file never arrived', async () => {
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    const { repo, doc } = fakeRepo({ created_at: old }, { blob: null });
    await processDocument(repo, 'doc1');
    expect(doc.processing_status).toBe('failed');
    expect(doc.processing_error).toMatch(/not found in storage/);
  });
});

describe('Gemini quota handling', () => {
  it('keeps completed batches and resumes a minute limit without another upload', async () => {
    const {repo,doc,state}=fakeRepo({processing_status:'embedding', chunks_total:19});
    state.pages=[{}];
    state.chunks=Array.from({length:19},(_,id)=>({id,content:'Passage '+id,embedded:false}));
    vi.mocked(embedDocuments).mockResolvedValueOnce(Array(16).fill([1,2])).mockRejectedValueOnce(
      Object.assign(new Error(JSON.stringify({error:{code:429,message:'Quota exceeded for metric: embed_content_free_tier_requests, limit: 100 per minute',details:[{retryDelay:'76s'}]}})),{status:429}));
    const paused=await processDocument(repo,'doc1');
    expect(paused.more).toBe(true);
    expect(paused.retryAfterMs).toBe(77000);
    expect(doc.chunks_embedded).toBe(16);
    expect(doc.processing_status).toBe('embedding');
    expect(doc.processing_error).toMatch(/Resuming automatically/);
    expect(doc.processing_error).not.toContain('429');
    doc.retry_at=paused.document.retry_at;
    await processDocument(repo,'doc1');
    expect(embedDocuments).toHaveBeenCalledTimes(2);
    doc.retry_at=new Date(0).toISOString();
    expect((await processDocument(repo,'doc1')).document.processing_status).toBe('ready');
    expect(embedDocuments).toHaveBeenLastCalledWith(['Passage 16','Passage 17','Passage 18']);
    expect(parseDocument).not.toHaveBeenCalled();
    expect(doc.processing_error).toBeNull();
  });
  it('stops on daily quota without exposing the provider payload',async()=>{
    vi.mocked(embedDocuments).mockRejectedValueOnce(new Error('{"code":429,"message":"RequestsPerDay quota exceeded"}'));
    const {repo,doc}=fakeRepo();
    expect((await processDocument(repo,'doc1')).more).toBe(false);
    expect(doc.processing_error).toContain('Progress is saved');
    expect(doc.processing_error).not.toContain('429');
  });
});
