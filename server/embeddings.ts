import { budget, IndexingPause } from './embedding-limit.js';
import { getGeminiClient, GEMINI_MODELS } from './gemini.js';
import { config } from './config.js';

export const EMBEDDING_DIMENSION = config.embeddingDimension;

export function l2Normalize(vec: number[]): number[] {
  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm);
  return norm === 0 ? vec : vec.map((v) => v / norm);
}

/**
 * Cosine similarity of two equal-length vectors. Kept for tests and offline scoring helpers.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
}

type TaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

async function embedBatch(texts: string[], taskType: TaskType): Promise<number[][]> {
  const gemini = await getGeminiClient();
  const response: any = await gemini.models.embedContent({
    model: GEMINI_MODELS.EMBEDDING,
    contents: texts.map((t) => t.slice(0, 8000)),
    config: { taskType, outputDimensionality: EMBEDDING_DIMENSION },
  });
  const embeddings: any[] = response?.embeddings || [];
  if (embeddings.length !== texts.length) {
    throw new Error(`Embedding API returned ${embeddings.length} vectors for ${texts.length} inputs.`);
  }
  return embeddings.map((e) => {
    const values: number[] | undefined = e?.values;
    if (!values || values.length !== EMBEDDING_DIMENSION) {
      throw new Error(
        `Embedding dimension mismatch: expected ${EMBEDDING_DIMENSION}, got ${values?.length ?? 0}. ` +
          'Check GEMINI_EMBEDDING_MODEL and the VECTOR(n) column size.'
      );
    }
    // Truncated (Matryoshka) embeddings are not unit-length; normalise for cosine search.
    return l2Normalize(values);
  });
}

/**
 * Embeds document chunks. Throws on failure: we deliberately do NOT fall back to a fake
 * local vector, because mixing embedding spaces silently corrupts retrieval.
 */
export async function embedDocuments(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  const size = 16;
  for (let i = 0; i < texts.length; i += size) {
    const batch = texts.slice(i, i + size);
    const wait = budget.reserve(batch.length);
    if (wait) throw new IndexingPause(wait);
    out.push(...(await embedBatch(batch, 'RETRIEVAL_DOCUMENT')));
  }
  return out;
}

export async function embedQuery(text: string): Promise<number[]> {
  return (await embedBatch([text], 'RETRIEVAL_QUERY'))[0];
}
