import crypto from "crypto";
import type { DocumentChunk } from "../src/types.js";
import type { ParsedDocument } from "./document-parser.js";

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
  options: ChunkingOptions = {},
): DocumentChunk[] {
  const limit = Math.max(1, options.maxWordsPerChunk ?? 250);
  const overlap = Math.min(limit - 1, Math.max(0, options.overlapWords ?? 40));
  const chunks: DocumentChunk[] = [];
  for (const page of doc.pages) {
    // Preserve whitespace and repeated phrases by retaining original UTF-16 positions.
    const words = Array.from(page.content.matchAll(/\S+/gu));
    const headings = Array.from(page.content.matchAll(/^#+[ \t]+(.+)$/gm));
    for (let i = 0; i < words.length; i += limit - overlap) {
      const last = words[Math.min(words.length, i + limit) - 1];
      const start = words[i].index!;
      const end = last.index! + last[0].length;
      const heading =
        headings.filter((h) => h.index! <= start).pop()?.[1] ||
        "Page " + page.pageNumber;
      chunks.push({
        id: crypto.randomUUID(),
        document_id: documentId,
        page_number: page.pageNumber,
        chunk_index: chunks.length,
        content: page.content.slice(start, end),
        token_count: Math.round(Math.min(limit, words.length - i) * 1.3),
        metadata: {
          document_name: doc.name,
          section: heading,
          heading,
          file_type: doc.fileType,
          start,
          end,
        },
      });
      if (i + limit >= words.length) break;
    }
  }
  return chunks;
}
