import { DocumentChunk, RAGSearchOptions } from '../src/types';
import { generateEmbedding, generateLocalEmbedding, cosineSimilarity } from './embeddings';
import { generateContentSafe, GEMINI_MODELS } from './gemini';
import { QUERY_REWRITING_PROMPT } from './prompts';

export interface RetrievedEvidence {
  chunk: DocumentChunk;
  score: number;
  semanticScore: number;
  keywordScore: number;
  citationId: string;
}

/**
 * Rewrites ambiguous or conversational questions into standalone search queries
 */
export async function rewriteQuery(
  rawQuery: string,
  history?: Array<{ role: string; content: string }>
): Promise<string> {
  if (!history || history.length === 0) return rawQuery.trim();

  // If query is sufficiently descriptive and long, avoid unnecessary LLM latency
  const words = rawQuery.trim().split(/\s+/);
  const isFollowUp = words.length <= 5 || /^(why|what about|how come|and then|explain that|compare them)\b/i.test(rawQuery);
  
  if (!isFollowUp) return rawQuery.trim();

  try {
    const recentHistory = history.slice(-4).map(h => `${h.role.toUpperCase()}: ${h.content}`).join('\n');
    
    const response = await generateContentSafe({
      model: GEMINI_MODELS.TEXT_GENERATION,
      contents: `CONVERSATION HISTORY:\n${recentHistory}\n\nLATEST USER QUESTION:\n${rawQuery}`,
      config: {
        systemInstruction: QUERY_REWRITING_PROMPT,
        temperature: 0.1,
      },
    });

    const rewritten = response.text?.trim();
    if (rewritten && rewritten.length > 3) {
      return rewritten;
    }
  } catch (err) {
    // Non-blocking fallback to raw query
  }

  return rawQuery.trim();
}

/**
 * Calculates keyword relevance score using token matching, heading boost, and exact phrase matching
 */
export function calculateKeywordScore(query: string, chunk: DocumentChunk): number {
  const queryLower = query.toLowerCase();
  const contentLower = chunk.content.toLowerCase();
  const headingLower = (chunk.metadata.heading || '').toLowerCase();
  const stopWords = new Set(['the', 'and', 'for', 'are', 'was', 'with', 'from', 'that', 'this', 'have', 'been', 'what', 'does', 'how', 'why', 'who', 'where', 'when']);
  
  const rawTokens = queryLower.split(/[^a-z0-9]+/i).filter(t => t.length >= 2);
  const contentTokens = rawTokens.filter(t => !stopWords.has(t));
  const queryTokens = contentTokens.length > 0 ? contentTokens : rawTokens;

  if (queryTokens.length === 0) return 0;

  let matchedTokens = 0;
  let frequency = 0;

  for (const token of queryTokens) {
    if (contentLower.includes(token)) {
      matchedTokens++;
      const count = (contentLower.match(new RegExp(`\\b${token}`, 'g')) || []).length;
      frequency += Math.min(count, 5);
    }
    if (headingLower.includes(token)) {
      matchedTokens += 1.5;
    }
  }

  // Exact phrase match bonus
  let exactPhraseBonus = 0;
  if (queryTokens.length > 1 && contentLower.includes(queryLower.trim())) {
    exactPhraseBonus = 0.5;
  }

  const coverage = matchedTokens / queryTokens.length;
  const normalizedFreq = Math.min(1.0, frequency / 8);

  return Math.min(1.0, (coverage * 0.6) + (normalizedFreq * 0.3) + exactPhraseBonus);
}

/**
 * Hybrid retrieval engine combining vector embeddings and lexical search with candidate reranking
 */
export async function hybridRetrieve(
  allChunks: DocumentChunk[],
  options: RAGSearchOptions
): Promise<RetrievedEvidence[]> {
  const {
    query,
    documentIds,
    semanticWeight = 0.6,
    keywordWeight = 0.4,
    topK = 6,
    conversationHistory,
  } = options;

  if (allChunks.length === 0) return [];

  // Step 1: Filter chunks by document scope if provided
  let candidateChunks = allChunks;
  if (documentIds && documentIds.length > 0) {
    const docIdSet = new Set(documentIds);
    candidateChunks = candidateChunks.filter(c => docIdSet.has(c.document_id));
  }

  if (candidateChunks.length === 0) return [];

  // Step 2: Query understanding & rewriting
  const effectiveQuery = await rewriteQuery(query, conversationHistory);

  // Step 3: Compute query embedding
  const queryEmbedding = await generateEmbedding(effectiveQuery);

  // Step 4: Score all candidate chunks
  const scoredCandidates: RetrievedEvidence[] = [];

  for (let i = 0; i < candidateChunks.length; i++) {
    const chunk = candidateChunks[i];
    
    // Semantic score with dimension safety
    let semanticScore = 0;
    if (chunk.embedding && chunk.embedding.length === queryEmbedding.length && queryEmbedding.length > 0) {
      semanticScore = cosineSimilarity(queryEmbedding, chunk.embedding);
    } else {
      // Dimension mismatch or missing embedding: use consistent local semantic vector
      const localQEmb = generateLocalEmbedding(effectiveQuery);
      const localCEmb = (chunk.embedding && chunk.embedding.length === localQEmb.length)
        ? chunk.embedding
        : generateLocalEmbedding(chunk.content || '');
      chunk.embedding = localCEmb;
      semanticScore = cosineSimilarity(localQEmb, localCEmb);
    }

    // Keyword score
    const keywordScore = calculateKeywordScore(effectiveQuery, chunk);

    // Hybrid score fusion: if high keyword match, grant keyword synergy boost
    let combinedScore = (semanticScore * semanticWeight) + (keywordScore * keywordWeight);
    if (keywordScore > 0.4) {
      combinedScore = Math.max(combinedScore, keywordScore * 0.9);
    }

    scoredCandidates.push({
      chunk,
      score: combinedScore,
      semanticScore,
      keywordScore,
      citationId: `cite_${chunk.document_id}_p${chunk.page_number}_c${chunk.chunk_index}`,
    });
  }

  // Step 5: Initial Candidate Selection
  scoredCandidates.sort((a, b) => b.score - a.score);
  const initialPool = scoredCandidates.slice(0, 18);

  // Step 6: Reranking & Diversity Selection
  const reranked: RetrievedEvidence[] = [];
  const pageHits: Record<string, number> = {};

  for (const candidate of initialPool) {
    const pageKey = `${candidate.chunk.document_id}_${candidate.chunk.page_number}`;
    const hitsForPage = pageHits[pageKey] || 0;

    let diversityScore = candidate.score;
    if (hitsForPage >= 2) {
      diversityScore *= 0.85;
    }

    candidate.score = diversityScore;
  }

  initialPool.sort((a, b) => b.score - a.score);

  for (const item of initialPool) {
    if (reranked.length >= topK) break;
    reranked.push(item);
    const pageKey = `${item.chunk.document_id}_${item.chunk.page_number}`;
    pageHits[pageKey] = (pageHits[pageKey] || 0) + 1;
  }

  return reranked;
}

/**
 * Builds structured evidence prompt context with strict source boundaries
 */
export function buildEvidenceContext(evidence: RetrievedEvidence[]): string {
  if (evidence.length === 0) {
    return 'NO DOCUMENT EVIDENCE RETRIEVED.';
  }

  const contextBlocks = evidence.map((e, idx) => {
    const c = e.chunk;
    return `
--- START EVIDENCE BLOCK [ID: ${e.citationId}] ---
DOCUMENT NAME: "${c.metadata.document_name}"
PAGE NUMBER: ${c.page_number}
SECTION: "${c.metadata.heading || c.metadata.section || 'General'}"
CONTENT:
${c.content}
--- END EVIDENCE BLOCK [ID: ${e.citationId}] ---
`.trim();
  });

  return contextBlocks.join('\n\n');
}
