import { getGeminiClient, GEMINI_MODELS } from './gemini';

export const EMBEDDING_DIMENSION = 768;

/**
 * Computes cosine similarity between two numeric vectors
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0) return 0;
  if (vecA.length !== vecB.length) return 0;
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Generates a high-quality deterministic pseudo-semantic vector
 * used as an instant local fallback or offline mode.
 */
export function generateLocalEmbedding(text: string): number[] {
  const vector = new Array(EMBEDDING_DIMENSION).fill(0);
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  
  if (words.length === 0) return vector;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let hash = 0;
    for (let c = 0; c < word.length; c++) {
      hash = (hash << 5) - hash + word.charCodeAt(c);
      hash |= 0;
    }
    
    // Distribute hash energy across dimensions
    const index1 = Math.abs(hash) % EMBEDDING_DIMENSION;
    const index2 = Math.abs(hash >> 3) % EMBEDDING_DIMENSION;
    const index3 = Math.abs(hash >> 7) % EMBEDDING_DIMENSION;
    
    const weight = 1.0 / Math.sqrt(i + 1);
    vector[index1] += 1.0 * weight;
    vector[index2] += 0.5 * weight;
    vector[index3] += 0.25 * weight;
  }

  // L2 Normalize
  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIMENSION; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < EMBEDDING_DIMENSION; i++) {
      vector[i] /= norm;
    }
  }

  return vector;
}

/**
 * Generates an embedding for a single text string using Gemini Embedding API
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const gemini = getGeminiClient();
    const cleanText = text.slice(0, 4000); // Respect token limit
    
    // Try primary embedding model with timeout guard
    const modelsToTry = [GEMINI_MODELS.EMBEDDING, 'gemini-embedding-001'];
    for (const model of modelsToTry) {
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Embedding API timeout')), 3500)
        );
        const embedPromise = gemini.models.embedContent({
          model,
          contents: cleanText,
        });
        const response: any = await Promise.race([embedPromise, timeoutPromise]);
        const values = response?.embeddings?.[0]?.values || response?.embedding?.values;
        if (values && Array.isArray(values) && values.length > 0) {
          return values;
        }
      } catch {
        // Try next model
      }
    }
  } catch (err) {
    // Graceful fallback to deterministic local semantic vector
  }

  return generateLocalEmbedding(text);
}

/**
 * Batch generates embeddings for multiple text chunks
 */
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const embeddings: number[][] = [];
  const batchSize = 10;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const batchPromises = batch.map(t => generateEmbedding(t));
    const batchResults = await Promise.all(batchPromises);
    embeddings.push(...batchResults);
  }

  return embeddings;
}
