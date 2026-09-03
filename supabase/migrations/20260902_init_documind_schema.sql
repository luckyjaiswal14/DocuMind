-- ==============================================================================
-- DOCUMIND: Supabase Database Migration
-- Vector Search, Row Level Security, Full-Text Search, and Schema
-- ==============================================================================

-- 1. Enable pgvector extension for high-performance embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Enable pg_trgm for fuzzy lexical matching
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 3. PROFILES Table
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 4. WORKSPACES Table
CREATE TABLE IF NOT EXISTS public.workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 5. DOCUMENTS Table
CREATE TABLE IF NOT EXISTS public.documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    file_path TEXT,
    file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'docx', 'txt', 'md')),
    file_size BIGINT NOT NULL DEFAULT 0,
    page_count INTEGER NOT NULL DEFAULT 1,
    word_count INTEGER NOT NULL DEFAULT 0,
    processing_status TEXT NOT NULL DEFAULT 'uploading' 
        CHECK (processing_status IN ('uploading', 'extracting', 'analyzing', 'chunking', 'embedding', 'indexing', 'ready', 'failed')),
    processing_error TEXT,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 6. DOCUMENT PAGES Table
CREATE TABLE IF NOT EXISTS public.document_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE NOT NULL,
    page_number INTEGER NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE(document_id, page_number)
);

-- 7. DOCUMENT CHUNKS Table with pgvector (768 dimensions for Gemini Embeddings)
CREATE TABLE IF NOT EXISTS public.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE NOT NULL,
    page_id UUID REFERENCES public.document_pages(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL DEFAULT 1,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(768),
    metadata JSONB DEFAULT '{}'::jsonb,
    token_count INTEGER DEFAULT 0,
    tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 8. CONVERSATIONS Table
CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 9. MESSAGES Table
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 10. CITATIONS Table
CREATE TABLE IF NOT EXISTS public.citations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE NOT NULL,
    document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE NOT NULL,
    page_number INTEGER NOT NULL,
    chunk_id UUID REFERENCES public.document_chunks(id) ON DELETE CASCADE,
    quoted_text TEXT NOT NULL,
    relevance_score FLOAT DEFAULT 1.0,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- Indexes for Maximum Retrieval and Filter Performance
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_workspaces_user ON public.workspaces(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_workspace ON public.documents(workspace_id);
CREATE INDEX IF NOT EXISTS idx_documents_user ON public.documents(user_id);
CREATE INDEX IF NOT EXISTS idx_doc_pages_doc_num ON public.document_pages(document_id, page_number);
CREATE INDEX IF NOT EXISTS idx_chunks_document ON public.document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON public.document_chunks USING GIN(tsv);
CREATE INDEX IF NOT EXISTS idx_conversations_workspace ON public.conversations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON public.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_citations_message ON public.citations(message_id);

-- Vector Index (HNSW for rapid approximate cosine similarity)
CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON public.document_chunks 
USING hnsw (embedding vector_cosine_ops);

-- ------------------------------------------------------------------------------
-- Row Level Security (RLS) Policies
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citations ENABLE ROW LEVEL SECURITY;

-- Profiles: Users manage own profile
CREATE POLICY "Users can manage their own profile"
    ON public.profiles FOR ALL
    USING (auth.uid() = id);

-- Workspaces: User owns workspaces
CREATE POLICY "Users can manage their own workspaces"
    ON public.workspaces FOR ALL
    USING (auth.uid() = user_id);

-- Documents: User owns documents
CREATE POLICY "Users can manage their own documents"
    ON public.documents FOR ALL
    USING (auth.uid() = user_id);

-- Document Pages: Accessible through document ownership
CREATE POLICY "Users can access pages of their documents"
    ON public.document_pages FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.documents d
            WHERE d.id = document_pages.document_id AND d.user_id = auth.uid()
        )
    );

-- Document Chunks: Accessible through document ownership
CREATE POLICY "Users can access chunks of their documents"
    ON public.document_chunks FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.documents d
            WHERE d.id = document_chunks.document_id AND d.user_id = auth.uid()
        )
    );

-- Conversations: User owns conversations
CREATE POLICY "Users can manage their own conversations"
    ON public.conversations FOR ALL
    USING (auth.uid() = user_id);

-- Messages: Accessible through conversation ownership
CREATE POLICY "Users can access messages in their conversations"
    ON public.messages FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.conversations c
            WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
        )
    );

-- Citations: Accessible through message ownership
CREATE POLICY "Users can access citations for their messages"
    ON public.citations FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.messages m
            JOIN public.conversations c ON c.id = m.conversation_id
            WHERE m.id = citations.message_id AND c.user_id = auth.uid()
        )
    );

-- ------------------------------------------------------------------------------
-- Supabase Storage Bucket for Documents
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public) 
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can upload documents"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'documents' AND auth.role() = 'authenticated');

CREATE POLICY "Users can view their uploaded documents"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'documents' AND auth.uid() = owner);

CREATE POLICY "Users can delete their uploaded documents"
    ON storage.objects FOR DELETE
    USING (bucket_id = 'documents' AND auth.uid() = owner);

-- ------------------------------------------------------------------------------
-- Hybrid Search Stored Procedure (Vector + Keyword Fusion)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION match_document_chunks(
    query_embedding VECTOR(768),
    query_text TEXT,
    match_workspace_id UUID,
    filter_document_ids UUID[] DEFAULT NULL,
    match_count INT DEFAULT 15,
    semantic_weight FLOAT DEFAULT 0.7,
    keyword_weight FLOAT DEFAULT 0.3
)
RETURNS TABLE (
    id UUID,
    document_id UUID,
    page_number INT,
    chunk_index INT,
    content TEXT,
    metadata JSONB,
    similarity FLOAT,
    keyword_score FLOAT,
    combined_score FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    WITH semantic_results AS (
        SELECT 
            dc.id,
            dc.document_id,
            dc.page_number,
            dc.chunk_index,
            dc.content,
            dc.metadata,
            (1 - (dc.embedding <=> query_embedding)) AS sim
        FROM public.document_chunks dc
        JOIN public.documents d ON d.id = dc.document_id
        WHERE d.workspace_id = match_workspace_id
          AND (filter_document_ids IS NULL OR dc.document_id = ANY(filter_document_ids))
          AND d.user_id = auth.uid()
    ),
    keyword_results AS (
        SELECT 
            dc.id,
            ts_rank_cd(dc.tsv, plainto_tsquery('english', query_text)) AS rank
        FROM public.document_chunks dc
        JOIN public.documents d ON d.id = dc.document_id
        WHERE d.workspace_id = match_workspace_id
          AND (filter_document_ids IS NULL OR dc.document_id = ANY(filter_document_ids))
          AND d.user_id = auth.uid()
          AND dc.tsv @@ plainto_tsquery('english', query_text)
    )
    SELECT 
        sr.id,
        sr.document_id,
        sr.page_number,
        sr.chunk_index,
        sr.content,
        sr.metadata,
        COALESCE(sr.sim, 0)::FLOAT AS similarity,
        COALESCE(kr.rank, 0)::FLOAT AS keyword_score,
        ((COALESCE(sr.sim, 0) * semantic_weight) + (COALESCE(kr.rank, 0) * keyword_weight))::FLOAT AS combined_score
    FROM semantic_results sr
    LEFT JOIN keyword_results kr ON sr.id = kr.id
    ORDER BY combined_score DESC
    LIMIT match_count;
END;
$$;
