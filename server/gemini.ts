import type { GoogleGenAI } from '@google/genai';
import { config } from './config.js';
import { HttpError } from './errors.js';

let geminiClient: GoogleGenAI | null = null;

export async function getGeminiClient(): Promise<GoogleGenAI> {
  if (!geminiClient) {
    const apiKey = config.geminiApiKey;
    if (!apiKey) {
      throw new HttpError(503, 'GEMINI_API_KEY is not configured on the server.');
    }
    const { GoogleGenAI } = await import('@google/genai');
    geminiClient ??= new GoogleGenAI({ apiKey });
  }
  return geminiClient;
}

export const GEMINI_MODELS = {
  get TEXT_GENERATION() {
    return config.models.text;
  },
  get TEXT_FALLBACKS() {
    return config.models.textFallbacks;
  },
  get EMBEDDING() {
    return config.models.embedding;
  },
  get VISION_OCR() {
    return config.models.vision;
  },
};

function isTransientError(err: any): boolean {
  if (!err) return false;
  const status = err.status || err.code || err?.error?.code || err?.error?.status;
  const message = String(err.message || err?.error?.message || err);
  return (
    status === 503 ||
    status === 429 ||
    status === 'UNAVAILABLE' ||
    status === 'RESOURCE_EXHAUSTED' ||
    message.includes('503') ||
    message.includes('high demand') ||
    message.includes('temporary') ||
    message.includes('UNAVAILABLE') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('rate limit')
  );
}

/** A model name that does not exist / is not enabled for this key: try the next candidate instead of failing. */
export function isModelUnavailable(err: any): boolean {
  const status = err?.status || err?.code || err?.error?.code || err?.error?.status;
  const message = String(err?.message || err?.error?.message || err);
  return status === 404 || status === 'NOT_FOUND' || /not found|is not supported for|unknown model/i.test(message);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executes a Gemini generateContent call with exponential backoff on transient errors (503/429)
 * and seamless fallback across supported models if a specific model experiences demand spikes.
 */
export async function generateContentSafe(params: {
  contents: any;
  config?: any;
  model?: string;
  preferredModels?: string[];
}): Promise<any> {
  const gemini = await getGeminiClient();
  const modelsToTry = [
    params.model || GEMINI_MODELS.TEXT_GENERATION,
    ...(params.preferredModels || GEMINI_MODELS.TEXT_FALLBACKS),
  ];

  // Deduplicate model names preserving order
  const uniqueModels = Array.from(new Set(modelsToTry));

  let lastError: any = null;

  for (const model of uniqueModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await gemini.models.generateContent({
          model,
          contents: params.contents,
          config: params.config,
        });
        return response;
      } catch (err: any) {
        lastError = err;
        if (isModelUnavailable(err)) break;
        if (isTransientError(err)) {
          // If attempt 0, brief exponential delay with jitter then retry
          if (attempt === 0) {
            await wait(400 + Math.random() * 300);
            continue;
          }
          // If attempt 1 failed, break to next model fallback
          break;
        } else {
          // Non-transient error (e.g. bad request or invalid format), rethrow
          throw err;
        }
      }
    }
  }

  throw lastError;
}

/**
 * Executes a Gemini generateContentStream call with model fallback support
 */
export async function generateContentStreamSafe(params: {
  contents: any;
  config?: any;
  model?: string;
  preferredModels?: string[];
}): Promise<any> {
  const gemini = await getGeminiClient();
  const modelsToTry = [
    params.model || GEMINI_MODELS.TEXT_GENERATION,
    ...(params.preferredModels || GEMINI_MODELS.TEXT_FALLBACKS),
  ];

  const uniqueModels = Array.from(new Set(modelsToTry));
  let lastError: any = null;

  for (const model of uniqueModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const stream = await gemini.models.generateContentStream({
          model,
          contents: params.contents,
          config: params.config,
        });
        return stream;
      } catch (err: any) {
        lastError = err;
        if (isModelUnavailable(err)) break;
        if (isTransientError(err)) {
          if (attempt === 0) {
            await wait(400 + Math.random() * 300);
            continue;
          }
          break;
        } else {
          throw err;
        }
      }
    }
  }

  throw lastError;
}

