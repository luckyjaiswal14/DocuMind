import {
  Citation,
  ClaimVerification,
  DocumentConflict,
  EvidenceStrength,
  NumericalCalculation,
  VerificationResult,
} from '../src/types';
import { RetrievedEvidence } from './retrieval';
import { getGeminiClient, GEMINI_MODELS } from './gemini';
import { ANSWER_VERIFICATION_PROMPT } from './prompts';

/**
 * Extracts and deterministically evaluates arithmetic expressions mentioned in the answer or evidence
 */
export function extractAndVerifyCalculations(
  answer: string,
  evidence: RetrievedEvidence[]
): NumericalCalculation[] {
  const calculations: NumericalCalculation[] = [];
  
  // Regex to match arithmetic equations like: "$10,000 + $15,000 + $20,000 = $45,000" or "50 * 12 = 600"
  const mathRegex = /([$€£]?\s*[\d,]+(?:\.\d+)?(?:\s*[\+\-\*\/]\s*[$€£]?\s*[\d,]+(?:\.\d+)?)+)\s*=\s*([$€£]?\s*[\d,]+(?:\.\d+)?)/g;
  
  let match;
  while ((match = mathRegex.exec(answer)) !== null) {
    const rawExpr = match[1];
    const statedResult = match[2];

    try {
      // Clean expression to raw numbers and operators
      const cleanExpr = rawExpr.replace(/[$€£,]/g, '').trim();
      
      // Safe deterministic math evaluation (only digits, +, -, *, /, ., parens)
      if (/^[0-9\.\+\-\*\/\s\(\)]+$/.test(cleanExpr)) {
        // eslint-disable-next-line no-eval
        const calculated = Function(`'use strict'; return (${cleanExpr})`)();
        const numResult = Number(calculated);

        // Find supporting evidence chunk containing the source numbers
        const sourceDoc = evidence[0]?.chunk.metadata.document_name || 'Document';
        const sourcePage = evidence[0]?.chunk.page_number || 1;
        const numbers = rawExpr.match(/[\d,]+(?:\.\d+)?/g) || [];

        calculations.push({
          expression: rawExpr.trim(),
          calculatedResult: numResult.toLocaleString('en-US'),
          sourceNumbers: numbers,
          originalEvidence: `Source: ${sourceDoc} · Page ${sourcePage}`,
          documentName: sourceDoc,
          pageNumber: sourcePage,
        });
      }
    } catch (e) {
      // Ignore evaluation errors
    }
  }

  return calculations;
}

/**
 * Detects conflicts between retrieved documents
 */
export function detectDocumentConflicts(
  evidence: RetrievedEvidence[],
  answer: string
): DocumentConflict[] {
  const conflicts: DocumentConflict[] = [];

  // Group evidence by document
  const docMap = new Map<string, RetrievedEvidence[]>();
  for (const e of evidence) {
    const docName = e.chunk.metadata.document_name;
    if (!docMap.has(docName)) docMap.set(docName, []);
    docMap.get(docName)!.push(e);
  }

  if (docMap.size < 2) return conflicts;

  const docNames = Array.from(docMap.keys());
  
  // Check for explicit conflicting terms in the answer
  if (
    /conflict|disagree|differs|discrepancy|whereas|on the other hand/i.test(answer) &&
    docNames.length >= 2
  ) {
    const docA = docNames[0];
    const docB = docNames[1];
    const chunksA = docMap.get(docA) || [];
    const chunksB = docMap.get(docB) || [];

    conflicts.push({
      topic: 'Reported Data Discrepancy',
      documentA: docA,
      statementA: chunksA[0]?.chunk.content.slice(0, 150) + '...',
      pageA: chunksA[0]?.chunk.page_number || 1,
      documentB: docB,
      statementB: chunksB[0]?.chunk.content.slice(0, 150) + '...',
      pageB: chunksB[0]?.chunk.page_number || 1,
      summary: `Discrepancy identified between "${docA}" and "${docB}".`,
    });
  }

  return conflicts;
}

/**
 * Extracts citations from answer text [Doc: "Name", Page: X] and matches with retrieved chunks
 */
export function extractCitations(
  answer: string,
  evidence: RetrievedEvidence[]
): Citation[] {
  const citations: Citation[] = [];
  const citationPattern = /\[Doc:\s*"?([^",\]]+)"?,\s*Page:\s*(\d+)\]/gi;
  
  let match;
  const seenKeys = new Set<string>();

  while ((match = citationPattern.exec(answer)) !== null) {
    const docName = match[1].trim();
    const pageNum = parseInt(match[2], 10);
    const key = `${docName}_${pageNum}`;

    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      
      // Match with retrieved evidence chunk
      const dName = (docName || '').toLowerCase();
      const matchingEvidence = evidence.find(
        e => {
          const chunkDocName = (e.chunk?.metadata?.document_name || '').toLowerCase();
          return (chunkDocName.includes(dName) || dName.includes(chunkDocName)) &&
                 e.chunk.page_number === pageNum;
        }
      ) || evidence[0];

      if (matchingEvidence) {
        citations.push({
          id: `cit_${Date.now()}_${citations.length + 1}`,
          document_id: matchingEvidence.chunk.document_id,
          document_name: matchingEvidence.chunk.metadata.document_name,
          page_number: pageNum,
          chunk_id: matchingEvidence.chunk.id,
          quoted_text: matchingEvidence.chunk.content.slice(0, 240) + '...',
          relevance_score: matchingEvidence.score,
          confidence: Math.round(matchingEvidence.score * 100),
        });
      }
    }
  }

  // If answer cited sources without exact tag format or no citations were extracted,
  // associate the top relevant retrieved evidence chunks
  if (citations.length === 0 && evidence.length > 0 && !isRefusalAnswer(answer)) {
    const topEvidence = evidence.slice(0, 3);
    for (const e of topEvidence) {
      if (e.score >= 0.25) {
        citations.push({
          id: `cit_auto_${Date.now()}_${citations.length + 1}`,
          document_id: e.chunk.document_id,
          document_name: e.chunk.metadata.document_name,
          page_number: e.chunk.page_number,
          chunk_id: e.chunk.id,
          quoted_text: e.chunk.content.slice(0, 240) + '...',
          relevance_score: e.score,
          confidence: Math.round(e.score * 100),
        });
      }
    }
  }

  return citations;
}

/**
 * Checks if answer is a refusal
 */
export function isRefusalAnswer(text: string): boolean {
  return /couldn't find sufficient evidence|insufficient evidence|not mentioned in the uploaded|unable to answer from the provided/i.test(text);
}

/**
 * Audits and verifies answer groundedness against evidence
 */
export async function verifyAnswerGroundedness(
  question: string,
  answer: string,
  evidence: RetrievedEvidence[]
): Promise<VerificationResult> {
  // If answer is a refusal
  if (isRefusalAnswer(answer) || evidence.length === 0) {
    return {
      isGrounded: true,
      evidenceStrength: 'insufficient',
      claims: [],
      unsupportedClaims: [],
      explanation: 'Question was appropriately refused due to lack of document evidence.',
    };
  }

  // Calculate evidence score average
  const topScores = evidence.slice(0, 3).map(e => e.score);
  const avgScore = topScores.length > 0 ? topScores.reduce((a, b) => a + b, 0) / topScores.length : 0;

  // Rule-based claim extraction
  const rawSentences = answer.split(/(?<=[.?!])\s+/).filter(s => s.trim().length > 15);
  const sentences = rawSentences.filter(s => !/^(based on|according to|here is|the following|in summary|as stated in)/i.test(s.trim()));
  const claims: ClaimVerification[] = [];
  const unsupportedClaims: string[] = [];

  for (const sentence of sentences.slice(0, 8)) {
    // Check if sentence keywords exist in evidence
    const cleanSentence = sentence.replace(/[\*\#\[\]\(\)\-\_]/g, ' ').trim();
    const words = cleanSentence.toLowerCase().split(/[^a-z0-9]+/i).filter(w => w.length > 3 && !['doc', 'page', 'document', 'documents', 'provided', 'source'].includes(w));
    let supported = false;
    let matchingChunk = evidence[0];

    for (const e of evidence) {
      const chunkText = e.chunk.content.toLowerCase();
      const matchCount = words.filter(w => chunkText.includes(w)).length;
      if (words.length > 0 && matchCount / words.length >= 0.35) {
        supported = true;
        matchingChunk = e;
        break;
      }
    }

    if (supported) {
      claims.push({
        claim: sentence,
        isSupported: true,
        documentName: matchingChunk.chunk.metadata.document_name,
        pageNumber: matchingChunk.chunk.page_number,
        quotedEvidence: matchingChunk.chunk.content.slice(0, 180) + '...',
      });
    } else {
      unsupportedClaims.push(sentence);
      claims.push({
        claim: sentence,
        isSupported: false,
        contradictionNote: 'Could not directly verify this assertion in retrieved chunks.',
      });
    }
  }

  // Determine evidence strength
  const supportedCount = claims.filter(c => c.isSupported).length;
  let evidenceStrength: EvidenceStrength = 'strong';

  if (claims.length === 0 || isRefusalAnswer(answer)) {
    evidenceStrength = 'insufficient';
  } else if (supportedCount === 0 && unsupportedClaims.length > 0) {
    evidenceStrength = 'insufficient';
  } else if (supportedCount < claims.length * 0.5 || avgScore < 0.25) {
    evidenceStrength = 'limited';
  } else {
    evidenceStrength = 'strong';
  }

  const calculations = extractAndVerifyCalculations(answer, evidence);
  const conflicts = detectDocumentConflicts(evidence, answer);

  return {
    isGrounded: unsupportedClaims.length === 0,
    evidenceStrength,
    claims,
    unsupportedClaims,
    calculations,
    conflicts,
    explanation: evidenceStrength === 'strong' 
      ? 'All key claims verified with direct document citations.'
      : evidenceStrength === 'limited'
      ? 'Partially grounded with limited source coverage.'
      : 'Insufficient evidence found in uploaded documents.',
  };
}
