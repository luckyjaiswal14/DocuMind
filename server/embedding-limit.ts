/** Budget document inputs, not just HTTP calls. Leave headroom for interactive queries. */
export class EmbeddingBudget {
  private reservations: number[] = [];
  private blockedUntil = 0;

  constructor(readonly limit = 80) {}

  reserve(count: number, now = Date.now()): number {
    this.reservations = this.reservations.filter(expiry => expiry > now);
    if (now < this.blockedUntil) return this.blockedUntil - now;
    const excess = this.reservations.length + count - this.limit;
    if (excess > 0) return this.reservations[excess - 1] - now;
    for (let i = 0; i < count; i++) this.reservations.push(now + 61_000);
    return 0;
  }

  pause(ms: number) {
    this.blockedUntil = Math.max(this.blockedUntil, Date.now() + ms);
  }
}

export const budget = new EmbeddingBudget();

export class IndexingPause extends Error {
  constructor(readonly waitMs: number) {
    super('Waiting for the next indexing window.');
  }
}

/** Gemini SDK errors may have a numeric status and a JSON-encoded message. */
export function quotaDelay(error: unknown): number | null {
  const err = error as {status?:number; code?:number; message?:string};
  const text = String(err?.message || error);
  if (Number(err?.status ?? err?.code) !== 429 &&
      !/RESOURCE_EXHAUSTED|\b429\b|quota exceeded|exceeded your current quota/i.test(text)) return null;
  if (/^quota exceeded$/i.test(text)) return 0;
  if (/per[ _-]?day|daily|\bRPD\b|limit:\s*0\b|billing account disabled/i.test(text)) return 0;
  const hint = text.match(/(?:retryDelay["']?\s*:\s*["']?|retry in\s+)([\d.]+)s/i);
  const seconds = Number(hint?.[1]) || 0;
  if (seconds > 600) return 0;
  return Math.max(61_000, Math.ceil(seconds * 1000) + 1000);
}
