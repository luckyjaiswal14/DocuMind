import { describe, expect, it } from 'vitest';
import {
  detectDocumentConflicts,
  extractAndVerifyCalculations,
  extractCitations,
  extractTags,
  isRefusalAnswer,
  renderCitationTags,
  safeEvaluate,
  verifyAnswerGroundedness,
  verifyClaimsHeuristically,
} from '../server/verification';
import type { RetrievedEvidence } from '../server/retrieval';

function ev(tag: string, doc: string, docId: string, page: number, content: string, score = 0.6): RetrievedEvidence {
  return {
    tag,
    score,
    semanticScore: score,
    keywordScore: 0,
    citationId: `${docId}-${page}`,
    chunk: { id: `chunk-${tag}`, document_id: docId, page_number: page, chunk_index: 0, content, metadata: { document_name: doc } },
  };
}

const budget = ev('S1', 'Budget.pdf', 'd1', 2, 'Container compute costs $14,500. Vector storage costs $6,200. AI inference costs $9,300. Total spend is $30,000.');
const plan = ev('S2', 'Plan.docx', 'd2', 1, 'General availability is planned for January 15, 2027. The audit finishes on December 1, 2026.');

describe('safeEvaluate', () => {
  it('handles precedence, parentheses and unary minus', () => {
    expect(safeEvaluate('2+3*4')).toBe(14);
    expect(safeEvaluate('(2+3)*4')).toBe(20);
    expect(safeEvaluate('-5+10')).toBe(5);
    expect(safeEvaluate('10/4')).toBe(2.5);
  });
  it('rejects anything that is not plain arithmetic', () => {
    expect(safeEvaluate('process.exit(1)')).toBeNaN();
    expect(safeEvaluate('1+')).toBeNaN();
    expect(safeEvaluate('(1+2')).toBeNaN();
    expect(safeEvaluate('1;2')).toBeNaN();
  });
});

describe('extractAndVerifyCalculations', () => {
  it('recomputes and confirms a correct sum whose operands are in the sources', () => {
    const [c] = extractAndVerifyCalculations('Costs: $14,500 + $6,200 + $9,300 = $30,000 [S1].', [budget]);
    expect(c.calculatedResult).toBe('30,000');
    expect(c.isConsistent).toBe(true);
    expect(c.operandsInSources).toBe(true);
  });
  it('flags a wrong stated total', () => {
    const [c] = extractAndVerifyCalculations('14,500 + 6,200 = 21,000', [budget]);
    expect(c.calculatedResult).toBe('20,700');
    expect(c.isConsistent).toBe(false);
  });
  it('flags operands that are not in the evidence', () => {
    const [c] = extractAndVerifyCalculations('1,111 + 2,222 = 3,333', [budget]);
    expect(c.operandsInSources).toBe(false);
  });
});

describe('citations', () => {
  it('parses single and grouped tags once each', () => {
    expect(extractTags('A [S1]. B [S1, S3]. C [s2].')).toEqual(['S1', 'S3', 'S2']);
  });

  it('maps tags to the real chunk and never invents a citation for an unknown tag', () => {
    const { citations, invalidTags } = extractCitations('Total is $30,000 [S1]. Launch in 2027 [S9].', [budget, plan]);
    expect(citations).toHaveLength(1);
    expect(citations[0]).toMatchObject({ document_id: 'd1', document_name: 'Budget.pdf', page_number: 2, chunk_id: 'chunk-S1' });
    expect(invalidTags).toEqual(['S9']);
  });

  it('returns no citations when the answer cites nothing (no auto-attachment)', () => {
    expect(extractCitations('Some uncited claim about budgets.', [budget]).citations).toEqual([]);
  });

  it('renders readable markers and strips unresolved tags', () => {
    const { citations } = extractCitations('A [S1]. B [S7].', [budget]);
    const text = renderCitationTags('A [S1]. B [S7].', citations);
    expect(text).toContain('[Budget.pdf · p.2]');
    expect(text).not.toContain('S7');
  });
});

describe('claim verification', () => {
  it('supports a cited statement that matches its source', () => {
    const { claims, unsupported } = verifyClaimsHeuristically('Total spend is $30,000 for the quarter [S1].', [budget, plan]);
    expect(unsupported).toHaveLength(0);
    expect(claims[0].isSupported).toBe(true);
    expect(claims[0].pageNumber).toBe(2);
  });

  it('flags a statement whose cited source does not contain it', () => {
    const { unsupported } = verifyClaimsHeuristically('The company opened offices in Singapore and Tokyo last year [S1].', [budget, plan]);
    expect(unsupported).toHaveLength(1);
  });

  it('flags an uncited statement unless it overlaps strongly with some passage', () => {
    const { unsupported } = verifyClaimsHeuristically('Revenue growth exceeded expectations across every region worldwide.', [budget]);
    expect(unsupported).toHaveLength(1);
  });

  it('rates a refusal as insufficient evidence without asserting anything', async () => {
    const r = await verifyAnswerGroundedness('q', "I couldn't find sufficient evidence in the uploaded documents to answer this question.", [budget]);
    expect(r.evidenceStrength).toBe('insufficient');
    expect(r.claims).toEqual([]);
    expect(isRefusalAnswer("I couldn't find sufficient evidence in the uploaded documents")).toBe(true);
  });

  it('downgrades strength when a citation was invalid', async () => {
    const r = await verifyAnswerGroundedness('q', 'Total spend is $30,000 for the quarter [S1].', [budget], ['S9']);
    expect(r.evidenceStrength).toBe('limited');
    expect(r.isGrounded).toBe(false);
  });

  it('rates a fully supported, cited answer as strong', async () => {
    const r = await verifyAnswerGroundedness('q', 'Total spend is $30,000 for the quarter [S1].', [budget, plan]);
    expect(r.evidenceStrength).toBe('strong');
    expect(r.isGrounded).toBe(true);
  });
});

describe('conflicts', () => {
  it('only reports a conflict when one sentence flags it and cites two different documents', () => {
    const answer = 'The documents present conflicting information: Budget.pdf states $30,000 [S1], whereas Plan.docx says 2027 [S2].';
    const [c] = detectDocumentConflicts([budget, plan], answer);
    expect(c.documentA).toBe('Budget.pdf');
    expect(c.documentB).toBe('Plan.docx');
  });
  it('reports nothing for the same document or no flag', () => {
    expect(detectDocumentConflicts([budget, plan], 'Spend is $30,000 [S1] and GA is 2027 [S2].')).toEqual([]);
    expect(detectDocumentConflicts([budget], 'These conflict [S1] [S1].')).toEqual([]);
  });
});
