/**
 * Central runtime configuration. Everything comes from environment variables so the
 * same code runs locally (tsx server.ts), on Vercel serverless functions, and in tests.
 * No secret is ever read by frontend code; only VITE_* values are exposed to the browser.
 */
function env(...names: string[]): string | undefined {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

export const config = {
  get supabaseUrl() {
    return env('VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL');
  },
  get supabaseAnonKey() {
    return env('VITE_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
  },
  get geminiApiKey() {
    return env('GEMINI_API_KEY');
  },
  models: {
    get text() {
      return env('GEMINI_TEXT_MODEL') ?? 'gemini-3.5-flash-lite';
    },
    get textFallbacks(): string[] {
      const raw = env('GEMINI_TEXT_FALLBACK_MODELS');
      return raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : ['gemini-3.1-flash-lite', 'gemini-flash-latest'];
    },
    get embedding() {
      return env('GEMINI_EMBEDDING_MODEL') ?? 'gemini-embedding-001';
    },
    get vision() {
      return env('GEMINI_VISION_MODEL') ?? env('GEMINI_TEXT_MODEL') ?? 'gemini-3.5-flash-lite';
    },
  },
  /** Must match VECTOR(n) in the database migration. */
  embeddingDimension: 768,
  storageBucket: 'documents',
  maxUploadBytes: 25 * 1024 * 1024,
  /** Wall-clock budget for one /process call, below the Vercel function limit (maxDuration=60). */
  processBudgetMs: 42_000,
  get llmVerification() {
    return env('ENABLE_LLM_VERIFICATION') === 'true';
  },
};

export function configStatus() {
  return {
    geminiConfigured: !!config.geminiApiKey,
    supabaseConfigured: !!(config.supabaseUrl && config.supabaseAnonKey),
    models: { text: config.models.text, embedding: config.models.embedding },
    llmVerification: config.llmVerification,
  };
}
