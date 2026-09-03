import crypto from 'crypto';
import { DocumentChunk, DocumentItem } from '../src/types';
import { ParsedDocument, ParsedPage } from './document-parser';

export interface ChunkingOptions {
  maxWordsPerChunk?: number;
  overlapWords?: number;
}

/**
 * Creates semantic, metadata-rich chunks from parsed document pages.
 * Preserves page numbers, headings, tables, and numerical data.
 */
export function chunkDocument(
  doc: ParsedDocument,
  documentId: string,
  options: ChunkingOptions = {}
): DocumentChunk[] {
  const maxWords = options.maxWordsPerChunk || 250;
  const overlap = options.overlapWords || 40;
  const chunks: DocumentChunk[] = [];
  let chunkIndex = 0;

  for (const page of doc.pages) {
    const pageText = page.content.trim();
    if (!pageText) continue;

    // Split page into paragraphs/sections
    const paragraphs = pageText.split(/\n\s*\n/).filter(p => p.trim().length > 0);
    
    let currentWords: string[] = [];
    let currentSectionHeading = `Page ${page.pageNumber}`;

    for (const paragraph of paragraphs) {
      const trimmedPara = paragraph.trim();

      // Check for heading pattern (short line, ends without period, or markdown #)
      if (
        (trimmedPara.startsWith('#') || (trimmedPara.length < 75 && !trimmedPara.endsWith('.'))) &&
        trimmedPara.split('\n').length <= 2
      ) {
        currentSectionHeading = trimmedPara.replace(/^#+\s*/, '');
      }

      const paraWords = trimmedPara.split(/\s+/).filter(Boolean);

      if (currentWords.length + paraWords.length > maxWords && currentWords.length > 0) {
        const chunkContent = currentWords.join(' ');
        
        chunks.push({
          id: crypto.randomUUID(),
          document_id: documentId,
          page_number: page.pageNumber,
          chunk_index: chunkIndex,
          content: chunkContent,
          token_count: Math.round(currentWords.length * 1.3),
          metadata: {
            document_name: doc.name,
            section: currentSectionHeading,
            heading: currentSectionHeading,
            file_type: doc.fileType,
          },
        });

        chunkIndex++;

        // Carry forward overlap words for context continuity
        const overlapSlice = currentWords.slice(-overlap);
        currentWords = [...overlapSlice, ...paraWords];
      } else {
        currentWords.push(...paraWords);
      }
    }

    // Flush remaining words on this page
    if (currentWords.length > 0) {
      const chunkContent = currentWords.join(' ');
      chunks.push({
        id: crypto.randomUUID(),
        document_id: documentId,
        page_number: page.pageNumber,
        chunk_index: chunkIndex,
        content: chunkContent,
        token_count: Math.round(currentWords.length * 1.3),
        metadata: {
          document_name: doc.name,
          section: currentSectionHeading,
          heading: currentSectionHeading,
          file_type: doc.fileType,
        },
      });
      chunkIndex++;
    }
  }

  // Safety fallback if no chunks produced
  if (chunks.length === 0) {
    chunks.push({
      id: crypto.randomUUID(),
      document_id: documentId,
      page_number: 1,
      chunk_index: 0,
      content: doc.pages[0]?.content || '[Empty Document]',
      token_count: 50,
      metadata: {
        document_name: doc.name,
        section: 'Overview',
        file_type: doc.fileType,
      },
    });
  }

  return chunks;
}
