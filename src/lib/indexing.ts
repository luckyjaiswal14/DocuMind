/** Older uploads may contain a truncated Google API payload in processing_error. */
export function indexingMessage(message?: string | null) {
  if (!message) return 'Indexing failed.';
  if (/RESOURCE_EXHAUSTED|["']code["']\s*:\s*429|exceeded your current quota|Quota exceeded for metric/i.test(message)) {
    return 'Gemini reached its indexing limit. Retry this document to resume from saved progress.';
  }
  return message;
}
