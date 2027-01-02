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
    // PDF.js uses DOMMatrix at module initialization. Load only the JS geometry
    // implementation so text extraction works without native canvas binaries.
    if (typeof globalThis.DOMMatrix === 'undefined') {
      const geometry = await import('@napi-rs/canvas/geometry.js');
      globalThis.DOMMatrix = geometry.default.DOMMatrix;
    }
    await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: buffer, isEvalSupported: false });
    const textResult = await parser.getText().finally(() => parser.destroy().catch(() => undefined));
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

    if (!pages.some(page => !page.content.startsWith('[Empty Page '))) {
      throw new Error('Scanned or empty PDF. Upload a searchable PDF instead.');
    }
  } catch (err: any) {
    // Never fabricate placeholder text for an unreadable file; surface the failure instead.
    throw new Error(`Could not read PDF "${filename}": ${err?.message || 'unsupported or corrupted file'}`);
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
  const { default: mammoth } = await import('mammoth');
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
  const fullText = new TextDecoder('utf-8', {fatal:true}).decode(buffer);
  if (fullText.includes('\0') || fullText.startsWith('%PDF-')) throw new Error('Expected UTF-8 plain text.');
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
