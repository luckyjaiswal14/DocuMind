import type {
  Citation,
  ClaimVerification,
  DocumentConflict,
  EvidenceStrength,
  NumericalCalculation,
  VerificationResult,
} from '../src/types.js';
import type { RetrievedEvidence } from './retrieval.js';
import { config } from './config.js';
import { generateContentSafe, GEMINI_MODELS } from './gemini.js';
import { ANSWER_VERIFICATION_PROMPT } from './prompts.js';

// ------------------------------------------------------------------ arithmetic
/**
 * Evaluates + - * / and parentheses without eval()/Function(). Returns NaN on anything else.
 */
export function safeEvaluate(expr: string): number {
  const tokens = expr.replace(/\s+/g, '').match(/\d+(?:\.\d+)?|[()+\-*/]/g);
  if (!tokens || tokens.join('') !== expr.replace(/\s+/g, '')) return NaN;
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function primary(): number {
    const t = next();
    if (t === undefined) return NaN;
    if (t === '(') {
      const v = additive();
      if (next() !== ')') return NaN;
      return v;
    }
    if (t === '-') return -primary();
    if (t === '+') return primary();
    return Number(t);
  }
  function multiplicative(): number {
    let v = primary();
    while (peek() === '*' || peek() === '/') v = next() === '*' ? v * primary() : v / primary();
    return v;
  }
  function additive(): number {
    let v = multiplicative();
    while (peek() === '+' || peek() === '-') v = next() === '+' ? v + multiplicative() : v - multiplicative();
    return v;
  }
  const result = additive();
  return pos === tokens.length ? result : NaN;
}

const parseNumber = (s: string) => Number(s.replace(/[$€£,\s]/g, ''));

/**
 * Finds "a + b + c = d" statements in the answer, recomputes them deterministically, and checks
 * (a) the stated total is right and (b) each operand really appears in the retrieved evidence.
 */
export function extractAndVerifyCalculations(answer: string, evidence: RetrievedEvidence[]): NumericalCalculation[] {
  const out: NumericalCalculation[] = [];
  const re = /([$€£]?\s*[\d,]+(?:\.\d+)?(?:\s*[+\-*/]\s*[$€£]?\s*[\d,]+(?:\.\d+)?)+)\s*=\s*([$€£]?\s*[\d,]+(?:\.\d+)?)/g;
  const evidenceText = evidence.map((e) => e.chunk.content).join('\n');
  let m: RegExpExecArray | null;
  while ((m = re.exec(answer)) !== null) {
    const raw = m[1].trim();
    const clean = raw.replace(/[$€£,]/g, '');
    const computed = safeEvaluate(clean);
    if (!Number.isFinite(computed)) continue;
    const stated = parseNumber(m[2]);
    const operands = raw.match(/[\d,]+(?:\.\d+)?/g) || [];
    const first = evidence.find((e) => operands.some((o) => e.chunk.content.includes(o))) || evidence[0];
    out.push({
      expression: raw,
      calculatedResult: computed.toLocaleString('en-US', { maximumFractionDigits: 6 }),
      statedResult: m[2].trim(),
      isConsistent: Math.abs(computed - stated) < 1e-6 * Math.max(1, Math.abs(computed)),
      operandsInSources: operands.every((o) => evidenceText.includes(o)),
      sourceNumbers: operands,
      originalEvidence: first ? `Source: ${first.chunk.metadata.document_name} · Page ${first.chunk.page_number}` : 'No source found',
      documentName: first?.chunk.metadata.document_name || 'Document',
      pageNumber: first?.chunk.page_number || 1,
    });
  }
  return out;
}

// -------------------------------------------------------------------- citations
const TAG_RE = /\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/gi;

/** Tags like [S1] or [S1, S3] -> ["S1","S3"] in order of first appearance. */
export function extractTags(text: string): string[] {
  const tags: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(TAG_RE.source, 'gi');
  while ((m = re.exec(text)) !== null) {
    for (const t of m[1].split(/[,;]/)) {
      const tag = t.trim().toUpperCase();
      if (!tags.includes(tag)) tags.push(tag);
    }
  }
  return tags;
}

export function isRefusalAnswer(text: string): boolean {
  return /couldn't find sufficient evidence|insufficient evidence|not mentioned in the uploaded|unable to answer from the provided/i.test(text);
}

/**
 * Maps [S#] tags to the real retrieved chunks. A tag that matches no retrieved chunk is DROPPED
 * and reported as invalid: the system never invents a citation or re-points it at a different chunk.
 */
export function extractCitations(
  answer: string,
  evidence: RetrievedEvidence[]
): { citations: Citation[]; invalidTags: string[] } {
  const byTag = new Map(evidence.map((e) => [e.tag.toUpperCase(), e]));
  const citations: Citation[] = [];
  const invalidTags: string[] = [];
  for (const tag of extractTags(answer)) {
    const e = byTag.get(tag);
    if (!e) {
      invalidTags.push(tag);
      continue;
    }
    citations.push({
      id: `${e.chunk.id}`,
      source_tag: tag,
      document_id: e.chunk.document_id,
      document_name: e.chunk.metadata.document_name,
      page_number: e.chunk.page_number,
      chunk_id: e.chunk.id,
      quoted_text: e.chunk.content,
      anchor: e.chunk.metadata.start != null && e.chunk.metadata.end != null ? {
        version:e.chunk.document_id, page:e.chunk.page_number, quote:e.chunk.content,
        start:e.chunk.metadata.start, end:e.chunk.metadata.end
      } : undefined,
      relevance_score: e.score,
      confidence: Math.max(0, Math.min(100, Math.round(e.score * 100))),
    });
  }
  return { citations, invalidTags };
}

/** Replaces [S1] with a readable, clickable-friendly marker: [Doc name · p.3]. */
export function renderCitationTags(answer: string, citations: Citation[]): string {
  const map = new Map(citations.map((c) => [c.source_tag, c]));
  return answer.replace(new RegExp(TAG_RE.source, 'gi'), (_full, group: string) => {
    const parts = group.split(/[,;]/).map((t) => t.trim().toUpperCase());
    const labels = parts.map((t) => {
      const c = map.get(t);
      return c ? `${c.document_name} · p.${c.page_number}` : null;
    });
    return labels.every(Boolean) ? `[${labels.join('; ')}]` : '';
  });
}

// --------------------------------------------------------------------- conflicts
/**
 * Only reports a conflict when the answer itself flags one AND cites two different documents in
 * that sentence. Nothing is inferred from unrelated chunks.
 */
export function detectDocumentConflicts(evidence: RetrievedEvidence[], answer: string): DocumentConflict[] {
  const byTag = new Map(evidence.map((e) => [e.tag.toUpperCase(), e]));
  const conflicts: DocumentConflict[] = [];
  for (const sentence of answer.split(/(?<=[.!?])\s+/)) {
    if (!/conflict|discrepan|contradict|disagree|differs/i.test(sentence)) continue;
    const used = extractTags(sentence).map((t) => byTag.get(t)).filter(Boolean) as RetrievedEvidence[];
    const a = used[0];
    const b = used.find((u) => u.chunk.document_id !== a?.chunk.document_id);
    if (!a || !b) continue;
    conflicts.push({
      topic: 'Conflicting information',
      documentA: a.chunk.metadata.document_name,
      statementA: a.chunk.content.slice(0, 200),
      pageA: a.chunk.page_number,
      documentB: b.chunk.metadata.document_name,
      statementB: b.chunk.content.slice(0, 200),
      pageB: b.chunk.page_number,
      summary: sentence.replace(/\[S\d+(?:\s*[,;]\s*S\d+)*\]/gi, '').trim(),
    });
  }
  return conflicts;
}

// ------------------------------------------------------------------ verification
const STOP = new Set(['doc', 'page', 'document', 'documents', 'provided', 'source', 'sources', 'based', 'according', 'which', 'their', 'there', 'these', 'those', 'about', 'would', 'could']);

function contentWords(s: string): string[] {
  return s
    .replace(/\[S\d+(?:\s*[,;]\s*S\d+)*\]/gi, ' ')
    .toLowerCase()
    .split(/[^a-z0-9$%.]+/i)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length > 3 && !STOP.has(w));
}

/**
 * Heuristic claim check: every substantive sentence must (1) carry a valid citation and
 * (2) share enough vocabulary/numbers with the chunk(s) it cites. This catches uncited and
 * clearly unsupported statements; it is NOT proof of entailment (see README "Known limitations").
 * Set ENABLE_LLM_VERIFICATION=true to add a model-based audit on top.
 */
export function verifyClaimsHeuristically(answer: string, evidence: RetrievedEvidence[]) {
  const byTag = new Map(evidence.map((e) => [e.tag.toUpperCase(), e]));
  const sentences = answer
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.replace(/^[\s*\-•\d.)#>]+/, '').trim())
    .filter((s) => s.length > 25 && !/^(based on|here is|here are|in summary|the following)/i.test(s));

  const claims: ClaimVerification[] = [];
  const unsupported: string[] = [];

  for (const sentence of sentences.slice(0, 12)) {
    const cited = extractTags(sentence).map((t) => byTag.get(t)).filter(Boolean) as RetrievedEvidence[];
    const pool = cited.length ? cited : evidence;
    const words = contentWords(sentence);
    if (words.length === 0) continue;

    let best: { e: RetrievedEvidence; ratio: number } | null = null;
    for (const e of pool) {
      const text = e.chunk.content.toLowerCase();
      const ratio = words.filter((w) => text.includes(w)).length / words.length;
      if (!best || ratio > best.ratio) best = { e, ratio };
    }
    const supported = !!best && best.ratio >= 0.5 && (cited.length > 0 || best.ratio >= 0.7);
    if (supported && best) {
      claims.push({
        claim: sentence,
        isSupported: true,
        citationId: best.e.tag,
        documentName: best.e.chunk.metadata.document_name,
        pageNumber: best.e.chunk.page_number,
        quotedEvidence: best.e.chunk.content.slice(0, 200) + (best.e.chunk.content.length > 200 ? '…' : ''),
      });
    } else {
      unsupported.push(sentence);
      claims.push({
        claim: sentence,
        isSupported: false,
        contradictionNote: cited.length
          ? 'Cited source does not clearly contain this statement.'
          : 'No citation, and no retrieved passage clearly supports this statement.',
      });
    }
  }
  return { claims, unsupported };
}

const rank: Record<EvidenceStrength, number> = { insufficient: 0, limited: 1, strong: 2 };
const weaker = (a: EvidenceStrength, b: EvidenceStrength): EvidenceStrength => (rank[a] <= rank[b] ? a : b);

async function llmAudit(answer: string, question: string, evidence: RetrievedEvidence[]) {
  try {
    const ctx = evidence.map((e) => `[${e.tag}] ${e.chunk.metadata.document_name} p.${e.chunk.page_number}: ${e.chunk.content}`).join('\n\n');
    const res = await generateContentSafe({
      model: GEMINI_MODELS.TEXT_GENERATION,
      contents: `QUESTION:\n${question}\n\nANSWER:\n${answer}\n\nEVIDENCE:\n${ctx}`,
      config: { systemInstruction: ANSWER_VERIFICATION_PROMPT, responseMimeType: 'application/json', temperature: 0 },
    });
    const parsed = JSON.parse((res.text || '{}').replace(/^```(?:json)?|```$/g, '').trim());
    if (typeof parsed.isGrounded !== 'boolean') return null;
    return parsed as { isGrounded: boolean; evidenceStrength: EvidenceStrength; claims?: ClaimVerification[]; unsupportedClaims?: string[]; explanation?: string };
  } catch {
    return null;
  }
}

export async function verifyAnswerGroundedness(
  question: string,
  answer: string,
  evidence: RetrievedEvidence[],
  invalidTags: string[] = []
): Promise<VerificationResult> {
  if (isRefusalAnswer(answer) || evidence.length === 0) {
    return {
      isGrounded: true,
      evidenceStrength: 'insufficient',
      claims: [],
      unsupportedClaims: [],
      explanation: 'No sufficient evidence was found in the selected documents, so no answer was asserted.',
    };
  }

  const { claims, unsupported } = verifyClaimsHeuristically(answer, evidence);
  const supported = claims.filter((c) => c.isSupported).length;
  const top = evidence.slice(0, 3).map((e) => e.score);
  const avg = top.reduce((a, b) => a + b, 0) / Math.max(1, top.length);

  let strength: EvidenceStrength;
  if (claims.length === 0 || supported === 0) strength = 'insufficient';
  else if (supported < claims.length * 0.7 || avg < 0.2 || invalidTags.length > 0) strength = 'limited';
  else strength = 'strong';

  let isGrounded = unsupported.length === 0 && invalidTags.length === 0;
  let finalClaims = claims;
  let finalUnsupported = unsupported;
  let explanation =
    strength === 'strong'
      ? 'Every checked statement is cited and overlaps with the cited passage.'
      : strength === 'limited'
        ? 'Some statements are uncited or only weakly supported by the retrieved passages.'
        : 'The retrieved passages do not clearly support this answer.';
  if (invalidTags.length) explanation += ` Removed ${invalidTags.length} citation(s) that did not match any retrieved source.`;

  if (config.llmVerification) {
    const audit = await llmAudit(answer, question, evidence);
    if (audit) {
      strength = weaker(strength, audit.evidenceStrength);
      isGrounded = isGrounded && audit.isGrounded;
      if (audit.claims?.length) finalClaims = audit.claims;
      if (audit.unsupportedClaims) finalUnsupported = Array.from(new Set([...unsupported, ...audit.unsupportedClaims]));
      if (audit.explanation) explanation = audit.explanation;
    }
  }

  const calculations = extractAndVerifyCalculations(answer, evidence);
  if (calculations.some((c) => c.isConsistent === false)) {
    strength = weaker(strength, 'limited');
    explanation += ' A stated calculation does not match its recomputed value.';
  }

  return {
    isGrounded,
    evidenceStrength: strength,
    claims: finalClaims,
    unsupportedClaims: finalUnsupported,
    calculations,
    conflicts: detectDocumentConflicts(evidence, answer),
    explanation,
  };
}
