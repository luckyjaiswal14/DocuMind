import type { DocumentChunk, RAGSearchOptions } from '../src/types.js';
import { embedQuery } from './embeddings.js';
import { generateContentSafe, GEMINI_MODELS } from './gemini.js';
import { QUERY_REWRITING_PROMPT } from './prompts.js';
import type { Repo } from './repo.js';

export interface RetrievedEvidence {
  chunk: DocumentChunk;
  score: number;
  semanticScore: number;
  keywordScore: number;
  /** Stable tag the model must use to cite this block, e.g. "S1". */
  tag: string;
  /** Legacy id kept for API compatibility. */
  citationId: string;
}

/** Rewrites ambiguous follow-ups into standalone search queries. Falls back to the raw query. */
export async function rewriteQuery(
  rawQuery: string,
  history?: Array<{ role: string; content: string }>,
): Promise<string> {
  if (!history || history.length === 0) return rawQuery.trim();
  const words = rawQuery.trim().split(/\s+/);
  const isFollowUp =
    words.length <= 5 || /^(why|what about|how come|and then|explain that|compare them)\b/i.test(rawQuery);
  if (!isFollowUp) return rawQuery.trim();

  try {
    const recent = history
      .slice(-4)
      .map((h) => `${h.role.toUpperCase()}: ${h.content.slice(0, 600)}`)
      .join('\n');
    const response = await generateContentSafe({
      model: GEMINI_MODELS.TEXT_GENERATION,
      contents: `CONVERSATION HISTORY:\n${recent}\n\nLATEST USER QUESTION:\n${rawQuery}`,
      config: { systemInstruction: QUERY_REWRITING_PROMPT, temperature: 0.1 },
    });
    const rewritten = response.text?.trim();
    if (rewritten && rewritten.length > 3 && rewritten.length < 500) return rewritten;
  } catch {
    // non-blocking
  }
  return rawQuery.trim();
}

/** Lexical relevance (token coverage + heading boost + phrase bonus). Used for tests and diagnostics. */
export function calculateKeywordScore(query: string, chunk: DocumentChunk): number {
  const queryLower = query.toLowerCase();
  const contentLower = chunk.content.toLowerCase();
  const headingLower = (chunk.metadata?.heading || '').toLowerCase();
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'are',
    'was',
    'with',
    'from',
    'that',
    'this',
    'have',
    'been',
    'what',
    'does',
    'how',
    'why',
    'who',
    'where',
    'when',
  ]);

  const rawTokens = queryLower.split(/[^a-z0-9]+/i).filter((t) => t.length >= 2);
  const contentTokens = rawTokens.filter((t) => !stopWords.has(t));
  const queryTokens = contentTokens.length > 0 ? contentTokens : rawTokens;
  if (queryTokens.length === 0) return 0;

  let matched = 0;
  let frequency = 0;
  for (const token of queryTokens) {
    if (contentLower.includes(token)) {
      matched++;
      const count = (
        contentLower.match(new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')) || []
      ).length;
      frequency += Math.min(count, 5);
    }
    if (headingLower.includes(token)) matched += 1.5;
  }
  const phraseBonus = queryTokens.length > 1 && contentLower.includes(queryLower.trim()) ? 0.5 : 0;
  const coverage = matched / queryTokens.length;
  return Math.min(1, coverage * 0.6 + Math.min(1, frequency / 8) * 0.3 + phraseBonus);
}

/** Light diversity rerank: penalise a third+ hit from the same page so evidence spans more of the document. */
export function diversify(items: RetrievedEvidence[], topK: number): RetrievedEvidence[] {
  const pageHits: Record<string, number> = {};
  const picked: RetrievedEvidence[] = [];
  const pool = [...items].sort((a, b) => b.score - a.score);
  while (picked.length < topK && pool.length) {
    // Re-score the remaining pool against pages already taken.
    pool.forEach((c) => {
      const key = `${c.chunk.document_id}_${c.chunk.page_number}`;
      (c as any)._adj = c.score * ((pageHits[key] || 0) >= 2 ? 0.85 : 1);
    });
    pool.sort((a, b) => (b as any)._adj - (a as any)._adj);
    const next = pool.shift()!;
    delete (next as any)._adj;
    const key = `${next.chunk.document_id}_${next.chunk.page_number}`;
    pageHits[key] = (pageHits[key] || 0) + 1;
    picked.push(next);
  }
  return picked;
}

export interface RetrievalOutcome {
  evidence: RetrievedEvidence[];
  effectiveQuery: string;
  /** false when the query embedding failed and only keyword search ran. */
  usedVectorSearch: boolean;
}

/**
 * Hybrid retrieval executed inside Postgres (pgvector cosine + full-text), scoped to the
 * workspace and optionally to selected documents. RLS guarantees only the caller's chunks match.
 */
export async function hybridRetrieve(repo: Repo, options: RAGSearchOptions): Promise<RetrievalOutcome> {
  const { query, workspaceId, documentIds, topK = 8, conversationHistory } = options;
  const chapter = query.match(/\bchapter\s+(\d{1,4})\b/i)?.[1];
  const effectiveQuery = chapter ? query.trim() : await rewriteQuery(query, conversationHistory);

  let queryEmbedding: number[] | null = null;
  try {
    queryEmbedding = await embedQuery(effectiveQuery);
  } catch (err: any) {
    console.warn('Query embedding failed, using keyword-only retrieval:', err?.message);
  }

  const { data, error } = await repo.db.rpc('match_document_chunks', {
    query_embedding: queryEmbedding ? JSON.stringify(queryEmbedding) : null,
    query_text: effectiveQuery,
    match_workspace_id: workspaceId,
    filter_document_ids: documentIds && documentIds.length ? documentIds : null,
    match_count: 40,
  });
  if (error) throw new Error(`Retrieval failed: ${error.message}`);

  const rows = (data || []) as any[];
  // Attach document names (stored in chunk metadata at ingestion time).
  const scored: RetrievedEvidence[] = rows.map((r) => ({
    chunk: {
      id: r.id,
      document_id: r.document_id,
      page_number: r.page_number,
      chunk_index: r.chunk_index,
      content: r.content,
      metadata: r.metadata || { document_name: 'Document' },
    },
    score: Number(r.combined_score) || 0,
    semanticScore: Number(r.similarity) || 0,
    keywordScore: Number(r.keyword_score) || 0,
    tag: '',
    citationId: `cite_${r.document_id}_p${r.page_number}_c${r.chunk_index}`,
  }));

  // A contents entry may rank above the chapter itself. Locate the numbered
  // opening in the authorized document and stop before the next chapter.
  if (chapter && scored.length && new Set(scored.map(hit => hit.chunk.document_id)).size === 1) {
    const chunks = await repo.getChunks(scored[0].chunk.document_id);
    const heading = (chunk: DocumentChunk) => chunk.metadata.start === 0
      ? chunk.content.match(/^\s*(?:chapter[ \t]+)?(\d{1,4})[.:]?[ \t]*\r?\n[^\n]{2,100}\n/i)?.[1]
      : undefined;
    const start = chunks.findIndex(chunk => heading(chunk) === chapter);
    if (start >= 0) {
      const section = chunks.slice(start, start + topK);
      const end = section.findIndex((chunk, i) => i > 0 && !!heading(chunk));
      const evidence = section.slice(0, end < 0 ? section.length : end).map((chunk, i) => ({
        chunk, tag: 'S' + (i + 1), citationId: 'cite_' + chunk.id,
        score: 1, keywordScore: 1, semanticScore: 0,
      }));
      const overview = /^(?:what (?:is there in|is in|is|does)|summari[sz]e|explain) chapter \d+(?: about| cover| discuss)?[?.!]*$/i.test(query.trim());
      return { evidence, effectiveQuery: overview
        ? 'The supplied passages are from chapter ' + chapter + '. Which complete sentences explain its main lesson and an example?'
        : effectiveQuery, usedVectorSearch: queryEmbedding !== null };
    }
  }

  // Boost distinctive question words near page headings, even when a full-sentence
  // websearch query has no exact match. Never admit rows outside the scoped RPC.
  const terms = [...new Set(effectiveQuery.toLowerCase().match(/[\p{L}\d]+/gu) || [])].filter(
    (term) =>
      term.length > 2 &&
      !/^(who|what|where|when|how|why|does|did|the|are|was|and|for|his|her|this|that|from|author|book|about|with)$/.test(
        term,
      ),
  );
  if (terms.length) {
    for (const hit of scored) {
      const words: string[] = hit.chunk.content.toLowerCase().match(/[\p{L}\d]+/gu) || [];
      const coverage =
        terms.reduce((sum, term) => {
          const pos = words.indexOf(term);
          return sum + (pos < 0 ? 0 : pos < 12 && hit.chunk.metadata.start === 0 ? 2 : 1);
        }, 0) / terms.length;
      hit.score += 0.13 * coverage;
    }
  }
  const evidence = diversify(scored, topK).map((e, i) => ({ ...e, tag: `S${i + 1}` }));
  return { evidence, effectiveQuery, usedVectorSearch: queryEmbedding !== null };
}

/** Builds the evidence block for the prompt. Each block carries a tag the model cites as [S1]. */
export function buildEvidenceContext(evidence: RetrievedEvidence[]): string {
  if (evidence.length === 0) return 'NO DOCUMENT EVIDENCE RETRIEVED.';
  return evidence
    .map((e) => {
      const c = e.chunk;
      return [
        `<source id="${e.tag}" document="${(c.metadata.document_name || '').replace(/"/g, "'")}" page="${c.page_number}" section="${(c.metadata.heading || c.metadata.section || 'General').replace(/"/g, "'")}">`,
        c.content,
        `</source>`,
      ].join('\n');
    })
    .join('\n\n');
}
