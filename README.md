> See [the local build report](docs/BUILD.md) for tested scope and release blockers. Run `npm ci && npm run dev` and visit http://localhost:3000 for the synthetic desk. Private access requires configuration.

<div align="center">

# DocuMind

**Your documents. Understood.**

A document-intelligence workspace: upload PDFs, Word files and notes, ask questions, and get answers that cite the
exact passages they came from.

React 19 · TypeScript · Vite · Tailwind CSS 4 · Vercel Functions · Supabase (Postgres, pgvector, Auth, Storage) · Gemini

</div>

---

## Contents

1. [What it does](#what-it-does)
2. [Architecture](#architecture)
3. [How grounded answers work](#how-grounded-answers-work)
4. [Security model](#security-model)
5. [Getting started](#getting-started)
6. [Configuration](#configuration)
7. [Scripts](#scripts)
8. [Testing](#testing)
9. [Project structure](#project-structure)
10. [Deployment](#deployment)
11. [Known limitations](#known-limitations)
12. [Further reading](#further-reading)

## What it does

| Area | Capability |
|------|------------|
| Workspaces | Create, rename, delete and switch; every document and conversation belongs to one. |
| Ingestion | Searchable PDF and UTF-8 TXT up to 25 MB. Direct-to-storage upload, text extraction, chunking, embedding, indexing, with live status and progress. |
| Library | Filter by name, type and status; retry failed documents; download the original; delete (file, index and rows). |
| Chat | Streaming answers over one document or the whole workspace, with strict and relaxed modes, persistent history, rename/delete/search of conversations. |
| Evidence | Numbered source citations that resolve to real retrieved passages; an inspector for claims, evidence strength, conflicts and recomputed arithmetic; a page reader that jumps to the cited page. |
| Search | Passage-level hybrid (vector + keyword) search; no answer generation, so it is fast and cheap. |
| Intelligence | Executive summary, insights, entity extraction, quiz and two-document comparison. Results are cached per document version. |
| Dashboard | Counts, recent documents, conversations and activity, all queried from the database. Nothing is mocked. |
| Accounts | Email/password sign-up and sign-in (Supabase Auth). Data is private to each user. |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React SPA]
  end
  subgraph Vercel
    API["/api/* (Express app as one serverless function)"]
  end
  subgraph Supabase
    AUTH[Auth]
    DB[(Postgres + pgvector<br/>RLS on every table)]
    STORE[(Storage: private 'documents' bucket)]
  end
  GEM[Gemini API]

  UI -- sign in --> AUTH
  UI -- "signed upload (file bytes)" --> STORE
  UI -- "JWT + JSON / SSE" --> API
  API -- "queries AS the user (RLS)" --> DB
  API -- download for parsing --> STORE
  API -- embeddings, answers --> GEM
```

Key design decisions:

- **Serverless-first.** `api/index.ts` exports the Express app from `server/app.ts`. There is no `listen()` in
  production. `server.ts` exists only for local development.
- **Files never pass through the API.** The API creates the document row and returns a signed Storage upload token;
  the browser uploads directly, avoiding Vercel's ~4.5 MB body limit.
- **Resumable ingestion.** A function cannot keep working after it responds, so ingestion is a state machine
  (`uploading → extracting → chunking → embedding → ready | failed`) driven by repeated
  `POST /api/documents/:id/process` calls. Each call works for about 42 s, persists progress (`chunks_embedded` /
  `chunks_total`), and returns `more: true` if work remains. A database lock prevents duplicate concurrent runs, and a
  refresh mid-processing resumes automatically.
- **Row Level Security does the isolation.** The API verifies the caller's JWT and then queries Supabase *as that
  user*. The service-role key is never used.
- **Search runs in Postgres.** `match_document_chunks()` fuses pgvector cosine similarity (HNSW index) with
  full-text rank, scoped to a workspace and optional document list, and degrades to keyword-only if the query
  embedding is unavailable.

### Data model

`profiles`, `workspaces`, `documents`, `document_pages`, `document_chunks` (768-d `embedding`, generated `tsv`),
`conversations`, `messages` (assistant extras in `metadata`), `citations`, `analysis_runs`. See
[`supabase/migrations`](supabase/migrations).

## How grounded answers work

1. **Rewrite**: short follow-ups ("and in 2025?") are rewritten into standalone queries using recent history.
2. **Retrieve**: hybrid search returns the best passages, then a light diversity rerank spreads them across pages.
3. **Generate**: passages are given to the model as `<source id="S1" document=… page=…>` blocks, flagged as untrusted
   text. The model must cite with ids like `[S1]`.
4. **Resolve citations**: ids are mapped to the real passages. An id that matches nothing is **dropped and reported**;
   citations are never re-pointed at another passage or added automatically.
5. **Verify**: each substantive sentence must carry a valid citation and share enough vocabulary and numbers with the
   passage it cites; unsupported sentences are listed. Sums written as `a + b = c` are recomputed exactly and checked
   against the sources. Conflicts are shown only when one sentence flags a conflict and cites two different documents.
   Optionally (`ENABLE_LLM_VERIFICATION=true`) a model-based audit is layered on top, and the weaker verdict wins.
6. **Report**: the answer is labelled *strong*, *limited* or *insufficient* evidence, and strict mode refuses when
   the documents do not contain the answer.

Failures are never papered over: if Gemini is unavailable the user gets an error, not canned text.

## Security model

- Passwords and sessions are handled by Supabase Auth; the API accepts only a valid `Authorization: Bearer` JWT.
- RLS is enabled on every table with `WITH CHECK` rules that stop a user attaching rows to another user's workspace
  or document. Storage objects are confined to a `<user_id>/…` folder; the bucket is private.
- Secrets (`GEMINI_API_KEY`) exist only as server environment variables. The browser receives only the Supabase URL
  and anon key, which are public by design.
- Inputs are validated (UUIDs, file type and size, lengths). `eval`/`Function` are not used.
- Document text is treated as untrusted: it is fenced in tagged blocks, and the system prompt instructs the model to
  ignore instructions inside it. This reduces, but cannot eliminate, prompt-injection risk.
- Security headers are set in `vercel.json`.

## First-run checklist

1. `cp .env.example .env.local` and fill in the five values (see [Configuration](#configuration)).
2. Run all three SQL migrations in Supabase, in order.
3. `npm install`, then **`npm run doctor`**. It validates the `.env` format, reaches Supabase, checks the migrations
   created the v2 tables, validates the Gemini key and confirms the configured models exist for that key.
4. `npm run dev`, create an account (confirm the email if Supabase asks), then open **Settings → Connection test**.
   It checks the schema, storage bucket and both Gemini models with your real session; fix any red line before uploading.
5. Upload a small PDF, wait for **Ready**, and ask a question.

If a configured Gemini model name is unavailable, the app tries the fallback list automatically, and `npm run doctor`
tells you which names your key supports (set `GEMINI_TEXT_MODEL` / `GEMINI_EMBEDDING_MODEL`).

## Getting started

**Prerequisites:** Node.js 20+, a Supabase project, a Gemini API key.

```bash
git clone https://github.com/luckyjaiswal14/DocuMind.git
cd DocuMind
cp .env.example .env.local          # fill in the values
npm install
# apply supabase/migrations/*.sql in order (SQL editor or `supabase db push`)
npm run dev                   # http://localhost:3000
```

Full production steps and a verification checklist: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Configuration

| Variable | Required | Where | Purpose |
|----------|----------|-------|---------|
| `GEMINI_API_KEY` | yes | server | Gemini access. Never prefix with `VITE_`. |
| `SUPABASE_URL` | yes | server | Project URL for token verification and queries. |
| `SUPABASE_ANON_KEY` | yes | server | Anon key; queries run with the user's JWT. |
| `VITE_SUPABASE_URL` | yes | browser (build time) | Same URL, for sign-in and uploads. |
| `VITE_SUPABASE_ANON_KEY` | yes | browser (build time) | Same anon key. |
| `GEMINI_TEXT_MODEL`, `GEMINI_TEXT_FALLBACK_MODELS`, `GEMINI_EMBEDDING_MODEL` | no | server | Override default models. Embeddings must be 768-d. |
| `ENABLE_LLM_VERIFICATION` | no | server | `true` adds a model-based claim audit (slower, more tokens). |

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Local dev server (Express + Vite middleware). |
| `npm run build` | Production Vite build to `dist/`. |
| `npm run typecheck` / `npm run lint` | `tsc --noEmit`. |
| `npm test` | Vitest suite. |
| `npm run doctor` | First-run environment and connectivity check. |

## Testing

`npm test` runs 65 tests:

- **Verification, citations, arithmetic, conflicts**: grounding logic, including that invalid citations are dropped and
  wrong sums are flagged.
- **Chunking and retrieval helpers**: page integrity, keyword scoring, diversity rerank, evidence formatting.
- **Ingestion state machine** (fake repository): happy path, no-op when ready, lock contention, honest failure, resume
  after embedding failure without re-parsing, young vs old missing uploads.
- **API**: auth required on every route, input validation, JSON 404s, no secret leakage from `/health`.
- **SQL and RLS** (real PostgreSQL via PGlite with pgvector): migrations apply in order and re-run cleanly; users
  cannot read or write each other's rows or storage folders; hybrid search, keyword-only fallback, document filter and
  readiness filtering behave as designed.
- **UI smoke**: key screens server-render with real states (sign-in, sidebar, library, failed document, empty states).

What the suite does **not** cover is listed below.

## Project structure

```
api/index.ts                 Vercel serverless entry (exports the Express app)
server/                      Business logic, framework-light
  app.ts                     Routes, auth wrapper, error handling
  supabase.ts                JWT verification + per-request RLS client
  repo.ts                    All database access
  ingest.ts                  Resumable ingestion state machine
  document-parser.ts         PDF / text parsing with legacy DOCX support
  chunking.ts  embeddings.ts  retrieval.ts  verification.ts  intelligence.ts  prompts.ts  gemini.ts  config.ts
server.ts                    Local development only
src/                         React app (auth, layout, dashboard, documents, workspace, intelligence, search)
supabase/migrations/         Schema (v1) and hardening/search (v2)
tests/                       Vitest suites
docs/                        AUDIT.md, DEPLOYMENT.md
vercel.json                  Function limits, rewrites, headers
```

## Deployment

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). In short: apply all three migrations, set the five environment variables in
Vercel, deploy, then walk through the verification checklist.

## Known limitations

Stated plainly so you can plan around them.

**Verification status of this release**
- Type-check, the test suite, the production build and a bundle-import check were run in a Linux sandbox. The SQL was
  run against real PostgreSQL (PGlite) with pgvector, not against Supabase itself.
- **Not run:** a live Supabase project, live Gemini calls, an actual Vercel deployment, browser rendering/visual QA,
  and PDF parsing inside Vercel's runtime (it was parsed successfully in Node 22 locally). Treat the first deployment
  as the integration test and use the checklist in `docs/DEPLOYMENT.md`.
- Default Gemini model names were inherited from the original code and could not be validated here; override them via
  environment variables if your key does not expose them.

**Accuracy**
- Claim verification is a heuristic (vocabulary/number overlap with the cited passage plus citation validity). It
  catches uncited and clearly unsupported statements, not subtle misreadings or paraphrases that share few words.
  Evidence strength is a heuristic label, not a probability. Always check important claims against the source.
- Answers use the top ~6 passages. Questions that need information scattered across a whole long document may be
  answered incompletely (the answer should say so, but it is not guaranteed).
- Scanned PDFs are outside P0; tables and complex layouts extract as plain text.
- DOCX and TXT "pages" are synthetic (about 450 words / 45 lines), so page citations for them are approximate.
  PDF pages are real.

**Product**
- No rate limiting or per-user quotas (Gemini cost is unbounded per user). Add one before opening sign-ups publicly.
- Email/password only; no password reset UI, OAuth providers or teams/sharing. Workspaces are single-owner.
- Dark theme only; no light mode. No URL routing, so views are not deep-linkable and refresh returns to the dashboard.
- Upload progress is staged (uploading, extracting, indexing %), not byte-level.
- The reader shows extracted text, not the original PDF layout.
- Some secondary screens (document reader, evidence inspector, summary/insight/quiz/comparison dialogs) keep the
  original visual style. Only the shell, dashboard, library, search, sign-in, upload and settings were restyled.
- The conversation title is the first 60 characters of the first question; there is no model-generated title.

**Operations**
- Legacy data from the pre-v2 schema is not migrated (see `docs/DEPLOYMENT.md`).
- Deleting a document removes the stored file and rows; there is no trash or undo.

## Further reading

- [`docs/AUDIT.md`](docs/AUDIT.md): what was wrong with the original code and what changed.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Supabase + Vercel setup, checklist, troubleshooting.
