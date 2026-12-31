-- ==============================================================================
-- DocuMind v2: Vercel-ready hardening on top of 20260902_init_documind_schema.sql
-- Idempotent: safe to re-run. Run in the Supabase SQL editor or `supabase db push`.
-- ==============================================================================

-- 1. Processing progress + concurrency lock -------------------------------------
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS chunks_total    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS chunks_embedded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS lock_until      TIMESTAMPTZ;

-- Partial index so "chunks still waiting for an embedding" lookups stay cheap.
CREATE INDEX IF NOT EXISTS idx_chunks_pending_embedding
    ON public.document_chunks(document_id) WHERE embedding IS NULL;

-- 2. Analysis runs (summaries, comparisons, ...) persisted for dashboard + caching -
CREATE TABLE IF NOT EXISTS public.analysis_runs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    workspace_id  UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    document_ids  UUID[] NOT NULL DEFAULT '{}',
    kind          TEXT NOT NULL CHECK (kind IN ('summary', 'comparison', 'entities', 'quiz', 'insights')),
    result        JSONB NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analysis_user_created ON public.analysis_runs(user_id, created_at DESC);
ALTER TABLE public.analysis_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own analysis runs" ON public.analysis_runs;
CREATE POLICY "Users manage their own analysis runs" ON public.analysis_runs
    FOR ALL USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.user_id = auth.uid())
    );

-- 3. Tighten write checks: a user may only attach rows to workspaces they own -------
DROP POLICY IF EXISTS "Users can manage their own documents" ON public.documents;
CREATE POLICY "Users can manage their own documents" ON public.documents
    FOR ALL USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.user_id = auth.uid())
    );

DROP POLICY IF EXISTS "Users can manage their own conversations" ON public.conversations;
CREATE POLICY "Users can manage their own conversations" ON public.conversations
    FOR ALL USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND w.user_id = auth.uid())
    );

-- Citations may only reference documents the user owns.
DROP POLICY IF EXISTS "Users can access citations for their messages" ON public.citations;
CREATE POLICY "Users can access citations for their messages" ON public.citations
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.messages m
            JOIN public.conversations c ON c.id = m.conversation_id
            WHERE m.id = citations.message_id AND c.user_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.messages m
            JOIN public.conversations c ON c.id = m.conversation_id
            WHERE m.id = citations.message_id AND c.user_id = auth.uid()
        )
        AND EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.user_id = auth.uid())
    );

-- 4. Storage: objects live under "<user_id>/<document_id>/<filename>" ---------------
DROP POLICY IF EXISTS "Authenticated users can upload documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can view their uploaded documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their uploaded documents" ON storage.objects;
DROP POLICY IF EXISTS "documind_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "documind_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "documind_storage_delete" ON storage.objects;

CREATE POLICY "documind_storage_insert" ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "documind_storage_select" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "documind_storage_delete" ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Enforce the 25 MB upload limit and allowed types at the bucket level too.
UPDATE storage.buckets
   SET file_size_limit = 26214400,
       allowed_mime_types = ARRAY[
         'application/pdf',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'text/plain', 'text/markdown', 'text/x-markdown', 'application/octet-stream'
       ]
 WHERE id = 'documents';

-- 5. Create a profile row automatically on sign-up ---------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO public.profiles (id, display_name)
    VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)))
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6. Hybrid search v2 ------------------------------------------------------------------------
-- * SECURITY INVOKER: RLS applies, no reliance on auth.uid() inside a definer function.
-- * query_embedding may be NULL (embedding service down) -> keyword-only results.
-- * Candidate generation orders by raw distance so the HNSW index can be used.
-- * Only embedded chunks participate in the vector branch.
DROP FUNCTION IF EXISTS public.match_document_chunks(VECTOR, TEXT, UUID, UUID[], INT, FLOAT, FLOAT);

CREATE OR REPLACE FUNCTION public.match_document_chunks(
    query_embedding    VECTOR(768),
    query_text         TEXT,
    match_workspace_id UUID,
    filter_document_ids UUID[] DEFAULT NULL,
    match_count        INT DEFAULT 12,
    semantic_weight    FLOAT DEFAULT 0.65,
    keyword_weight     FLOAT DEFAULT 0.35
)
RETURNS TABLE (
    id UUID, document_id UUID, page_number INT, chunk_index INT, content TEXT,
    metadata JSONB, similarity FLOAT, keyword_score FLOAT, combined_score FLOAT
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
    WITH scoped AS (
        SELECT dc.* FROM public.document_chunks dc
        JOIN public.documents d ON d.id = dc.document_id
        WHERE d.workspace_id = match_workspace_id
          AND d.processing_status = 'ready'
          AND (filter_document_ids IS NULL OR dc.document_id = ANY(filter_document_ids))
    ),
    semantic AS (
        SELECT s.id, (1 - (s.embedding <=> query_embedding))::FLOAT AS sim
        FROM scoped s
        WHERE query_embedding IS NOT NULL AND s.embedding IS NOT NULL
        ORDER BY s.embedding <=> query_embedding
        LIMIT match_count * 4
    ),
    keyword AS (
        SELECT s.id, ts_rank_cd(s.tsv, websearch_to_tsquery('english', query_text))::FLOAT AS rank
        FROM scoped s
        WHERE s.tsv @@ websearch_to_tsquery('english', query_text)
        ORDER BY rank DESC
        LIMIT match_count * 4
    ),
    fused AS (
        SELECT COALESCE(se.id, ke.id) AS id,
               COALESCE(se.sim, 0)::FLOAT AS sim,
               COALESCE(ke.rank, 0)::FLOAT AS rank
        FROM semantic se FULL OUTER JOIN keyword ke ON se.id = ke.id
    )
    SELECT c.id, c.document_id, c.page_number, c.chunk_index, c.content, c.metadata,
           f.sim AS similarity,
           f.rank AS keyword_score,
           (CASE WHEN query_embedding IS NULL THEN 0 ELSE f.sim * semantic_weight END
             + LEAST(f.rank, 1.0) * keyword_weight)::FLOAT AS combined_score
    FROM fused f
    JOIN public.document_chunks c ON c.id = f.id
    ORDER BY combined_score DESC
    LIMIT match_count;
$$;

GRANT EXECUTE ON FUNCTION public.match_document_chunks TO authenticated;
