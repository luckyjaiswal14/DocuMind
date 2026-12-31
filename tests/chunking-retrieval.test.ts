import { describe, expect, it } from 'vitest';
import { chunkDocument } from '../server/chunking';
import { calculateKeywordScore, buildEvidenceContext, diversify, type RetrievedEvidence } from '../server/retrieval';
import { safeParseJson, sampleChunks } from '../server/intelligence';
import { cosineSimilarity, l2Normalize } from '../server/embeddings';
import type { ParsedDocument } from '../server/document-parser';

const words = (n: number, w = 'alpha') => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ');

function parsed(pages: string[]): ParsedDocument {
  return {
    name: 'doc.pdf',
    fileType: 'pdf',
    fileSize: 100,
    pageCount: pages.length,
    wordCount: pages.join(' ').split(/\s+/).length,
    pages: pages.map((content, i) => ({ pageNumber: i + 1, content })),
  };
}

describe('chunkDocument', () => {
  it('keeps page numbers and never merges chunks across pages', () => {
    const chunks = chunkDocument(parsed([`# Intro\n\n${words(60)}`, `# Results\n\n${words(60, 'beta')}`]), 'doc-1');
    expect(chunks.map((c) => c.page_number)).toEqual([1, 2]);
    expect(chunks.every((c) => c.document_id === 'doc-1')).toBe(true);
    expect(chunks[1].content).toContain('beta0');
    expect(chunks[0].content).not.toContain('beta0');
  });

  it('splits long pages into several chunks and numbers them sequentially', () => {
    const para = (w: string) => words(120, w);
    const chunks = chunkDocument(parsed([[para('a'), para('b'), para('c'), para('d')].join('\n\n')]), 'd');
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c, i) => expect(c.chunk_index).toBe(i));
  });

  it('records the document name and nearest heading in metadata', () => {
    const [c] = chunkDocument(parsed([`# Budget\n\nSpend was $30,000.`]), 'd');
    expect(c.metadata.document_name).toBe('doc.pdf');
    expect(c.metadata.heading).toBe('Budget');
  });
});

describe('retrieval helpers', () => {
  const chunk = (content: string, heading = '') => ({
    id: 'c', document_id: 'd', page_number: 1, chunk_index: 0, content, metadata: { document_name: 'x', heading },
  });

  it('scores keyword coverage and heading matches', () => {
    const hit = calculateKeywordScore('budget total', chunk('The budget total is 30,000', 'Budget'));
    const miss = calculateKeywordScore('budget total', chunk('Completely unrelated text about weather'));
    expect(hit).toBeGreaterThan(0.6);
    expect(miss).toBe(0);
  });

  it('does not crash on regex metacharacters in the query', () => {
    expect(() => calculateKeywordScore('c++ (beta) [x]', chunk('c++ (beta) [x]'))).not.toThrow();
  });

  it('diversify prefers spreading across pages once a page has two hits', () => {
    const mk = (i: number, page: number, score: number): RetrievedEvidence => ({
      tag: `S${i}`, score, semanticScore: score, keywordScore: 0, citationId: `${i}`,
      chunk: { id: `${i}`, document_id: 'd', page_number: page, chunk_index: i, content: 'x', metadata: { document_name: 'x' } },
    });
    const picked = diversify([mk(1, 1, 0.9), mk(2, 1, 0.89), mk(3, 1, 0.88), mk(4, 2, 0.8)], 3);
    expect(picked.map((p) => p.chunk.page_number)).toEqual([1, 1, 2]);
  });

  it('builds a source-tagged evidence context the model can cite', () => {
    const e: RetrievedEvidence = { tag: 'S1', score: 1, semanticScore: 1, keywordScore: 0, citationId: 'c', chunk: chunk('hello', 'H') };
    expect(buildEvidenceContext([e])).toContain('<source id="S1"');
    expect(buildEvidenceContext([])).toContain('NO DOCUMENT EVIDENCE');
  });
});

describe('intelligence helpers', () => {
  it('samples across the whole document, not just the start', () => {
    const arr = Array.from({ length: 100 }, (_, i) => i);
    const s = sampleChunks(arr, 10);
    expect(s).toHaveLength(10);
    expect(s[0]).toBe(0);
    expect(s[9]).toBeGreaterThan(80);
    expect(sampleChunks([1, 2, 3], 10)).toEqual([1, 2, 3]);
  });

  it('parses fenced JSON and returns the fallback on garbage', () => {
    expect(safeParseJson('```json\n{"a":1}\n```', null)).toEqual({ a: 1 });
    expect(safeParseJson('not json', 'fallback')).toBe('fallback');
  });
});

describe('embedding math', () => {
  it('normalises to unit length and computes cosine', () => {
    const v = l2Normalize([3, 4]);
    expect(Math.hypot(...v)).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 0], [1])).toBe(0);
  });
});

import { isModelUnavailable } from '../server/gemini';
describe('gemini fallback', () => {
  it('treats unknown/404 models as skippable, not fatal', () => {
    expect(isModelUnavailable({ status: 404 })).toBe(true);
    expect(isModelUnavailable(new Error('models/foo is not found for API version v1beta'))).toBe(true);
    expect(isModelUnavailable({ status: 400, message: 'API key not valid' })).toBe(false);
  });
});
