import { GoogleGenAI } from '@google/genai';

let geminiClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn('GEMINI_API_KEY environment variable is missing.');
    }
    geminiClient = new GoogleGenAI({
      apiKey: apiKey || '',
      httpOptions: {
        headers: {
          'User-Agent': 'DocuMind-App',
        },
      },
    });
  }
  return geminiClient;
}

export const GEMINI_MODELS = {
  TEXT_GENERATION: 'gemini-3.8-flash',
  TEXT_FALLBACKS: ['gemini-3.1-flash-lite', 'gemini-flash-latest'],
  REASONING: 'gemini-3.8-flash',
  EMBEDDING: 'gemini-embedding-2-preview',
  VISION_OCR: 'gemini-3.8-flash',
} as const;

function isTransientError(err: any): boolean {
  if (!err) return false;
  const status = err.status || err.code || err?.error?.code || err?.error?.status;
  const message = String(err.message || err?.error?.message || err).toLowerCase();
  
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    status === 'UNAVAILABLE' ||
    status === 'RESOURCE_EXHAUSTED' ||
    status === 'INTERNAL' ||
    status === 'DEADLINE_EXCEEDED' ||
    message.includes('503') ||
    message.includes('429') ||
    message.includes('unavailable') ||
    message.includes('resource_exhausted') ||
    message.includes('high demand') ||
    message.includes('spikes in demand') ||
    message.includes('temporary') ||
    message.includes('rate limit') ||
    message.includes('quota') ||
    message.includes('overloaded') ||
    message.includes('try again later')
  );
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
  const gemini = getGeminiClient();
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
        const errReason = err?.status || err?.code || (err?.message?.includes('503') ? '503 UNAVAILABLE' : err?.message?.includes('429') ? '429 RATE_LIMIT' : 'TRANSIENT_ERROR');
        console.warn(`[Gemini Content] Model "${model}" failed (${errReason}), trying fallback...`);

        if (isTransientError(err)) {
          // If attempt 0, brief exponential delay with jitter then retry
          if (attempt === 0) {
            await wait(250 + Math.random() * 200);
            continue;
          }
          // If attempt 1 failed, break to next model fallback
          break;
        } else {
          // Non-transient error: break to try other models in case of model-specific parameter issues
          break;
        }
      }
    }
  }

  throw lastError;
}

/**
 * Executes a Gemini generateContentStream call with model fallback support.
 * Implemented as an AsyncGenerator to seamlessly switch models if 503/429 occurs
 * before or during the start of the stream.
 */
export async function* generateContentStreamSafe(params: {
  contents: any;
  config?: any;
  model?: string;
  preferredModels?: string[];
}): AsyncGenerator<any, void, unknown> {
  const gemini = getGeminiClient();
  const modelsToTry = [
    params.model || GEMINI_MODELS.TEXT_GENERATION,
    ...(params.preferredModels || GEMINI_MODELS.TEXT_FALLBACKS),
  ];

  const uniqueModels = Array.from(new Set(modelsToTry));
  let lastError: any = null;

  for (const model of uniqueModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let yieldedAny = false;
      try {
        const stream = await gemini.models.generateContentStream({
          model,
          contents: params.contents,
          config: params.config,
        });

        for await (const chunk of stream) {
          if (chunk.text) {
            yieldedAny = true;
            yield chunk;
          }
        }

        // Successfully completed stream
        return;
      } catch (err: any) {
        lastError = err;
        const errReason = err?.status || err?.code || (err?.message?.includes('503') ? '503 UNAVAILABLE' : err?.message?.includes('429') ? '429 RATE_LIMIT' : 'TRANSIENT_ERROR');
        console.warn(`[Gemini Stream] Model "${model}" failed (${errReason}), trying fallback...`);

        // If chunks were already emitted to the user, do not restart mid-stream
        if (yieldedAny) {
          return;
        }

        if (isTransientError(err)) {
          if (attempt === 0) {
            await wait(250 + Math.random() * 200);
            continue;
          }
          // On second transient error, break attempt loop to advance to next fallback model
          break;
        } else {
          break;
        }
      }
    }
  }

  // If streaming failed on all models, try non-streaming fallback as final recovery
  try {
    console.warn('[Gemini Stream] Falling back to non-streaming generateContentSafe...');
    const nonStreamRes = await generateContentSafe(params);
    if (nonStreamRes?.text) {
      yield { text: nonStreamRes.text };
      return;
    }
  } catch (fallbackErr: any) {
    console.warn('[Gemini Stream] Non-streaming fallback failed:', fallbackErr?.message || fallbackErr);
  }

  throw lastError;
}

