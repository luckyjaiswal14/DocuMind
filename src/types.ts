export type ProcessingStatus = 
  | 'uploading' 
  | 'extracting' 
  | 'analyzing' 
  | 'chunking' 
  | 'embedding' 
  | 'indexing' 
  | 'ready' 
  | 'failed';

export type EvidenceStrength = 'strong' | 'limited' | 'insufficient';

export type RetrievalScope = 'workspace' | 'selected' | 'document';

export interface Workspace {
  role?: 'admin' | 'reviewer' | 'requester';
  id: string;
  user_id?: string;
  name: string;
  description: string;
  document_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentPage {
  id: string;
  document_id: string;
  page_number: number;
  content: string;
  metadata?: Record<string, any>;
  created_at?: string;
}

export interface DocumentChunk {
  id: string;
  document_id: string;
  page_id?: string;
  page_number: number;
  chunk_index: number;
  content: string;
  token_count?: number;
  embedding?: number[];
  metadata: {
    document_name: string;
    section?: string;
    start?: number;
    end?: number;
    heading?: string;
    file_type?: string;
  };
  score?: number;
  semanticScore?: number;
  keywordScore?: number;
}

export interface DocumentItem {
  record_id?: string;
  revision?: number;
  effective_on?: string;
  ends_on?: string|null;
  collection?: string;
  content_sha256?:string;
  parser_version?:string;
  id: string;
  workspace_id: string;
  workspace_name?: string;
  chunks_total?: number;
  chunks_embedded?: number;
  user_id?: string;
  name: string;
  file_path?: string;
  file_type: 'pdf' | 'docx' | 'txt' | 'md';
  file_size: number;
  page_count: number;
  word_count: number;
  chunk_count?: number;
  processing_status: ProcessingStatus;
  retry_at?: string | null;
  processing_error?: string | null;
  created_at: string;
  updated_at: string;
  pages?: DocumentPage[];
}

export interface Citation {
  anchor?: import("./evidence").Anchor;
  id: string;
  /** Source tag the model used in the answer text, e.g. "S1". */
  source_tag?: string;
  message_id?: string;
  document_id: string;
  document_name: string;
  page_number: number;
  chunk_id: string;
  quoted_text: string;
  relevance_score?: number;
  confidence?: number;
}

export interface ClaimVerification {
  claim: string;
  isSupported: boolean;
  citationId?: string;
  documentName?: string;
  pageNumber?: number;
  quotedEvidence?: string;
  contradictionNote?: string;
}

export interface NumericalCalculation {
  expression: string;
  calculatedResult: string;
  /** The total the answer claimed, when the answer stated one. */
  statedResult?: string;
  /** true when the stated total equals the recomputed total. */
  isConsistent?: boolean;
  /** true when every operand appears verbatim in the retrieved evidence. */
  operandsInSources?: boolean;
  sourceNumbers: string[];
  originalEvidence: string;
  documentName: string;
  pageNumber: number;
}

export interface DocumentConflict {
  topic: string;
  documentA: string;
  statementA: string;
  pageA: number;
  documentB: string;
  statementB: string;
  pageB: number;
  summary: string;
}

export interface VerificationResult {
  isGrounded: boolean;
  evidenceStrength: EvidenceStrength;
  claims: ClaimVerification[];
  unsupportedClaims: string[];
  calculations?: NumericalCalculation[];
  conflicts?: DocumentConflict[];
  explanation?: string;
}

export interface Message {
  selectionModel?:string;
  query?:string;
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  citations?: Citation[];
  evidenceStrength?: EvidenceStrength;
  verification?: VerificationResult;
  calculations?: NumericalCalculation[];
  conflicts?: DocumentConflict[];
  isRefusal?: boolean;
  created_at: string;
}

export interface Conversation {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  last_message_preview?: string;
  user_id?: string;
  title: string;
  message_count?: number;
  created_at: string;
  updated_at: string;
  messages?: Message[];
}

export interface DocumentInsight {
  keyTopics: string[];
  majorFindings: string[];
  findingSources?: QuizQuestion['sourceCitation'][];
  importantEntities: Array<{ name: string; type: string; mentionCount: number; pages: number[] }>;
  importantDates: Array<{ excerpt?: string; date: string; context: string; documentName: string; pageNumber: number }>;
  conclusions: string[];
  notableMetrics: Array<{ excerpt?: string; label: string; value: string; context: string; documentName: string; pageNumber: number }>;
}

export interface DocumentSummary {
  executiveSummary: string;
  keyTakeaways: string[];
  actionItems: string[];
  structure: Array<{ excerpt?: string; heading: string; pageNumber: number; summary: string }>;
  targetAudience?: string;
}

export interface DocumentComparison {
  documentNames: string[];
  coreThemes: string[];
  similarities: Array<{ topic: string; details: string; citations: string[] }>;
  differences: Array<{ topic: string; details: string; citations: string[] }>;
  methodologyComparison: Array<{ aspect: string; docA: string; docB: string }>;
  synthesis: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
  sourceCitation: {
    documentName: string;
    pageNumber: number;
    excerpt: string;
  };
}

export interface EntityExtractionResult {
  entities: Array<{
    excerpt?: string;
    name: string;
    category: 'Person' | 'Organization' | 'Financial' | 'Date' | 'Requirement' | 'Term' | 'Metric';
    context: string;
    pageNumber: number;
    documentName: string;
  }>;
}

export interface RAGSearchOptions {
  workspaceId: string;
  query: string;
  documentIds?: string[];
  strictMode?: boolean;
  topK?: number;
  semanticWeight?: number;
  keywordWeight?: number;
  conversationHistory?: Array<{ role: string; content: string }>;
}

export interface DashboardStats {
  documents: number;
  workspaces: number;
  conversations: number;
  processedRecently: number;
  ready: number;
  processing: number;
  failed: number;
}

export interface ActivityItem {
  id: string;
  kind: 'upload' | 'processed' | 'failed' | 'analysis';
  label: string;
  workspace?: string;
  at: string;
  document_id?: string;
}

export interface SearchHit {
  citation?:Citation;
  document_id: string;
  document_name: string;
  page_number: number;
  snippet: string;
  score: number;
}
