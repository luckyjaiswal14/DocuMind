# DocuMind: repository audit and upgrade roadmap

Audit of the codebase as received (AI Studio export, September 2026), what was found, and what changed.
Every finding below was confirmed by reading the code; "Status" says how it was resolved in this upgrade.

## 1. Architecture as received

```
Browser (React 19 + Vite)
   │  fetch /api/*  (no auth header)
   ▼
server.ts  ── Express, app.listen(3000), Vite in middleware mode, CORS "*"
   └─ server/routes.ts ── multer (memory) upload, fire-and-forget pipeline
        ├─ document-parser.ts  pdf-parse / mammoth / text, Gemini OCR fallback
        ├─ chunking.ts         ~250-word chunks, page + heading metadata
        ├─ embeddings.ts       Gemini embedding, 3.5 s timeout, local hash fallback
        ├─ retrieval.ts        loads ALL workspace chunks into memory, scores in JS
        ├─ verification.ts     regex citations, lexical claim check, eval() maths
        ├─ intelligence.ts     answer / summary / compare / entities / quiz / insights
        └─ db.ts               Supabase when configured, otherwise in-memory Maps
```

## 2. Findings

### Deployment blockers (Vercel)

| # | Finding | Status |
|---|---------|--------|
| D1 | `app.listen()` Express server with Vite middleware cannot run as a persistent process on Vercel. | Fixed: Express app is exported from `api/index.ts` as a serverless function; `server.ts` is dev-only. |
| D2 | Upload pipeline ran **after** the HTTP response (`processDocumentPipeline(...)` not awaited). Serverless functions are frozen/killed once they respond, so ingestion would silently stop. | Fixed: resumable state machine (`server/ingest.ts`) driven by repeated `POST /documents/:id/process` calls, progress persisted in Postgres. |
| D3 | Multer buffered files through the function. Vercel caps request bodies at ~4.5 MB; the app advertised 30 MB. | Fixed: direct-to-Supabase-Storage upload via a signed upload token; limit is 25 MB and enforced in API, UI and bucket config. |
| D4 | Files were never stored in the `documents` bucket (only metadata), so there was no original to download or re-process. | Fixed: files live in Storage under `<user_id>/<doc_id>/<name>`; signed download URLs. |
| D5 | Both `bun.lock` and `package-lock.json` present; Vercel picks Bun when `bun.lock` exists. | Fixed: `bun.lock` removed, npm is the package manager. |
| D6 | Build produced `dist/server.cjs` via esbuild for a long-running server. | Removed. `npm run build` is a plain Vite build. |

### Security

| # | Finding | Status |
|---|---------|--------|
| S1 | No authentication anywhere. | Fixed: Supabase Auth; every API route verifies the JWT. |
| S2 | Hard-coded `user_id` (`f7bbfc59-…`) written on every document row. | Fixed: rows carry the authenticated user's id. |
| S3 | `getSupabase()` preferred the **service-role key** and fell back to anon: RLS bypassed by design. | Fixed: server queries as the user with their JWT; the service-role key is not used or needed. |
| S4 | `Access-Control-Allow-Origin: *`. | Fixed: removed (same-origin on Vercel). |
| S5 | Policies lacked `WITH CHECK` on workspace ownership, so a user could attach rows to another user's workspace; storage policies allowed any authenticated user to upload anywhere. | Fixed in migration v2; proved by `tests/sql-migrations.test.ts`. |
| S6 | `match_document_chunks` was `SECURITY DEFINER`. | Fixed: `SECURITY INVOKER`, RLS applies. |
| S7 | `Function()` used to evaluate maths found in model output. | Fixed: small recursive-descent evaluator, no dynamic code execution. |
| S8 | `index.html` monkey-patched `WebSocket` and swallowed any console/window error containing "vite" or "websocket" (an AI Studio sandbox workaround). | Removed. |
| S9 | Spoofed `User-Agent: aistudio-build` on Gemini calls. | Removed. |

### Persistence

| # | Finding | Status |
|---|---------|--------|
| P1 | `db.ts` fell back to in-memory `Map`s whenever Supabase was missing or errored, with **seeded fake documents** and a fake default workspace. On serverless that is data loss on every cold start. | Removed. Postgres is the only store; no seed data. |
| P2 | `db.ts` read/wrote columns (`filename`, `status`, `storage_path`, `mime_type`, `error_message`) that do not exist in the shipped migration (`name`, `processing_status`, `file_path`, `processing_error`). | Fixed: `server/repo.ts` targets the real schema. |
| P3 | Workspace/conversation fallbacks used ids like `ws_default_project`, which are not UUIDs and fail inserts. | Fixed. |

### Accuracy and integrity (the product's core promise)

| # | Finding | Status |
|---|---------|--------|
| A1 | When Gemini failed, summary/compare/entities/quiz/insights returned **canned content unrelated to the user's document** (e.g. a quiz about a "dual-engine architecture"). | Removed. Failures return an error; nothing is fabricated. |
| A2 | If processing failed, the document was marked **ready** with the raw file bytes as text (garbage for PDFs). | Fixed: honest `failed` status with the real reason and a Retry button. |
| A3 | Unresolvable citations were silently re-pointed at `evidence[0]`; with no citations, the top 3 chunks were attached automatically. Users could see sources the model never used. | Fixed: model cites `[S#]` ids from the evidence it was given; unknown ids are dropped and reported; no auto-attachment. |
| A4 | Embedding failures silently produced a hash-based pseudo-vector, mixing embedding spaces in one column. | Fixed: ingestion fails visibly; query embedding failure falls back to keyword-only search and is reported. |
| A5 | Embedding calls did not set `outputDimensionality`, so real Gemini vectors (3072-d by default) would not fit `VECTOR(768)`. | Fixed: 768-d requested and L2-normalised. |
| A6 | Retrieval loaded every chunk of the workspace into server memory per question and scored in JS; the SQL hybrid function existed but was unused. | Fixed: retrieval runs in Postgres (pgvector + full-text). |
| A7 | Conflict detection fired on the *word* "differs" in the answer and quoted the first chunk of two documents. | Fixed: only reported when one sentence flags a conflict and cites two different documents. |
| A8 | "Verification" was lexical overlap only; the LLM verifier prompt was never used. | Improved (cited-passage overlap, invalid-citation penalty, recomputed arithmetic). Optional model audit behind `ENABLE_LLM_VERIFICATION`. Still heuristic, see README limitations. |
| A9 | Summaries/insights read only the first 12-15 chunks of a document. | Fixed: chunks are sampled evenly across the whole document. |
| A10 | Settings modal claimed "Gemini 3.7 Flash", "text-embedding-004" and an "In-Memory Active Buffer" fallback. | Rewritten to show real configuration from `/api/health`. |

### Frontend

| # | Finding | Status |
|---|---------|--------|
| F1 | No sign-in UI, no per-user state. | Added `AuthScreen`, `AuthProvider`. |
| F2 | "Load sample docs" buttons and `/api/seed`. | Removed. Dashboard shows real counts and honest empty states. |
| F3 | Shell used `#0b0f17` instead of the brand near-black; heavy all-caps styling. | New sidebar/header/dashboard/library/upload using the brand tokens (`#050505`, `#F27D26`, Inter/Anton/JetBrains Mono). |
| F4 | Upload showed no real progress; status polling relied on in-memory state. | Real stages and indexing % from the database. |
| F5 | Conversations lived only inside the chat panel. | Sidebar owns conversations: new, rename, delete, search. |

## 3. Roadmap and status

1. ✅ Audit (this document)
2. ✅ Vercel serverless API, auth, user-scoped data access
3. ✅ Migration v2 (RLS write-checks, storage policies, hybrid search v2, progress columns, analysis cache)
4. ✅ Direct-to-storage upload + resumable ingestion + status polling
5. ✅ Grounded chat with verifiable `[S#]` citations
6. ✅ Premium shell, dashboard from real data, library, search, insights hub
7. ✅ Tests (65) and docs
8. ⏳ Not done: see "Known limitations" in the README (visual QA, live integration test, light theme, rate limiting, deep links).
