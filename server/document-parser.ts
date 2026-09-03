import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import { generateContentSafe, GEMINI_MODELS } from './gemini';

export interface ParsedPage {
  pageNumber: number;
  content: string;
  metadata?: Record<string, any>;
}

export interface ParsedDocument {
  name: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'md';
  fileSize: number;
  pageCount: number;
  wordCount: number;
  pages: ParsedPage[];
  isScanned?: boolean;
}

/**
 * Parse PDF document buffer into distinct pages with source metadata
 */
export async function parsePdfDocument(
  buffer: Buffer,
  filename: string
): Promise<ParsedDocument> {
  const pages: ParsedPage[] = [];
  let pageCount = 1;
  let fullText = '';

  try {
    const parser = new PDFParse({ data: buffer });
    const textResult = await parser.getText();
    pageCount = textResult.total || 1;
    fullText = textResult.text || '';

    if (textResult.pages && textResult.pages.length > 0) {
      for (const p of textResult.pages) {
        const cleaned = p.text ? p.text.trim() : '';
        pages.push({
          pageNumber: p.num || pages.length + 1,
          content: cleaned || `[Empty Page ${p.num || pages.length + 1}]`,
        });
      }
    }

    try {
      await parser.destroy();
    } catch {
      // Ignore destroy failure
    }

    // Check if document appears scanned (very low character count relative to page count)
    const avgCharsPerPage = fullText.length / Math.max(1, pageCount);
    const isScanned = avgCharsPerPage < 60;

    if (isScanned && buffer.length > 0) {
      console.log(`PDF "${filename}" appears scanned (${avgCharsPerPage} chars/page). Attempting OCR fallback via Gemini.`);
      try {
        const base64Data = buffer.toString('base64');
        const response = await generateContentSafe({
          model: GEMINI_MODELS.VISION_OCR,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: base64Data,
                },
              },
              {
                text: 'Extract all readable text, headings, and tables from this document. Format page-by-page clearly using "=== PAGE X ===" markers before each page.',
              },
            ],
          },
        });

        const ocrText = response.text || '';
        if (ocrText.length > fullText.length) {
          pages.length = 0;
          const pageSplits = ocrText.split(/=== PAGE (\d+) ===/i);
          if (pageSplits.length > 1) {
            for (let i = 1; i < pageSplits.length; i += 2) {
              const pNum = parseInt(pageSplits[i], 10) || Math.floor(i / 2) + 1;
              const content = pageSplits[i + 1]?.trim() || '';
              pages.push({ pageNumber: pNum, content });
            }
          } else {
            pages.push({ pageNumber: 1, content: ocrText.trim() });
          }
          fullText = ocrText;
        }
      } catch (ocrErr) {
        console.warn('OCR Fallback skipped or unavailable:', ocrErr);
      }
    }

  } catch (err) {
    console.error(`Error parsing PDF ${filename}:`, err);
    pages.push({
      pageNumber: 1,
      content: fullText || `[Extracted text for ${filename}]`,
    });
  }

  if (pages.length === 0) {
    pages.push({ pageNumber: 1, content: '[Empty Document]' });
  }

  const wordCount = fullText.trim().split(/\s+/).filter(Boolean).length;

  return {
    name: filename,
    fileType: 'pdf',
    fileSize: buffer.length,
    pageCount: Math.max(1, pages.length),
    wordCount,
    pages,
  };
}

/**
 * Parse DOCX document buffer
 */
export async function parseDocxDocument(
  buffer: Buffer,
  filename: string
): Promise<ParsedDocument> {
  const result = await mammoth.extractRawText({ buffer });
  const fullText = result.value || '';
  
  // Segment DOCX by sections / paragraphs (~500 words per page representation)
  const paragraphs = fullText.split(/\n\s*\n/).filter(p => p.trim().length > 0);
  const pages: ParsedPage[] = [];
  
  let currentPage = 1;
  let currentWords: string[] = [];

  for (const para of paragraphs) {
    const paraWords = para.split(/\s+/);
    if (currentWords.length + paraWords.length > 450 && currentWords.length > 0) {
      pages.push({
        pageNumber: currentPage++,
        content: currentWords.join(' ').trim(),
      });
      currentWords = [...paraWords];
    } else {
      currentWords.push(...paraWords);
    }
  }

  if (currentWords.length > 0 || pages.length === 0) {
    pages.push({
      pageNumber: currentPage,
      content: currentWords.join(' ').trim() || '[Empty Document]',
    });
  }

  const wordCount = fullText.trim().split(/\s+/).filter(Boolean).length;

  return {
    name: filename,
    fileType: 'docx',
    fileSize: buffer.length,
    pageCount: pages.length,
    wordCount,
    pages,
  };
}

/**
 * Parse TXT or Markdown document buffer
 */
export async function parseTextDocument(
  buffer: Buffer,
  filename: string,
  fileType: 'txt' | 'md' = 'txt'
): Promise<ParsedDocument> {
  const fullText = buffer.toString('utf-8');
  const lines = fullText.split('\n');
  const pages: ParsedPage[] = [];

  let currentPage = 1;
  let currentChunk: string[] = [];

  for (const line of lines) {
    currentChunk.push(line);
    // Page boundary heuristic: ~40 lines or ~400 words
    if (currentChunk.length >= 45) {
      pages.push({
        pageNumber: currentPage++,
        content: currentChunk.join('\n').trim(),
      });
      currentChunk = [];
    }
  }

  if (currentChunk.length > 0 || pages.length === 0) {
    pages.push({
      pageNumber: currentPage,
      content: currentChunk.join('\n').trim() || '[Empty Document]',
    });
  }

  const wordCount = fullText.trim().split(/\s+/).filter(Boolean).length;

  return {
    name: filename,
    fileType,
    fileSize: buffer.length,
    pageCount: pages.length,
    wordCount,
    pages,
  };
}

/**
 * Universal Document Dispatcher
 */
export async function parseDocument(
  buffer: Buffer,
  filename: string
): Promise<ParsedDocument> {
  const ext = filename.split('.').pop()?.toLowerCase() || '';

  if (ext === 'pdf') {
    return parsePdfDocument(buffer, filename);
  } else if (ext === 'docx') {
    return parseDocxDocument(buffer, filename);
  } else if (ext === 'md') {
    return parseTextDocument(buffer, filename, 'md');
  } else {
    return parseTextDocument(buffer, filename, 'txt');
  }
}
