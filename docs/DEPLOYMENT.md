# Deploying DocuMind on Vercel + Supabase

Time needed: about 20 minutes. You need a Supabase project, a Google AI (Gemini) API key and a Vercel account.

> The configured project has already been migrated. See [the integration report](BUILD.md). These instructions cover a fresh project.

## 1. Supabase

1. Create a project at <https://supabase.com/dashboard>. Note the **Project URL** and the **anon public key**
   (Project Settings → API). You do **not** need the service-role key; do not add it anywhere.
2. Apply the migrations **in order**. Either:
   - SQL Editor → paste and run `supabase/migrations/20260902_init_documind_schema.sql`, then
     `supabase/migrations/20261213_documind_v2_vercel.sql`, then `supabase/migrations/20261231_provenance.sql`, then `supabase/migrations/20270101_controls.sql`, then `supabase/migrations/20270102_signed_reads.sql`; or
   - `supabase link --project-ref <ref> && supabase db push` (Supabase CLI).

   Apply each migration once in order. Reapplying older policies after the controls migration can undo access restrictions. Required extensions (`vector`, `pg_trgm`) are enabled by the first file.
3. Authentication → Providers → Email: enabled. For a quick start you may turn off "Confirm email"; otherwise new
   users must click the link in the confirmation email.
4. Authentication → URL Configuration: set **Site URL** to your Vercel URL (add `http://localhost:3000` under
   Redirect URLs for local work).
5. Storage: the migration creates a **private** bucket named `documents`. Confirm it exists and is not public.

> **If you already ran an older, differently shaped schema** (the previous `db.ts` read columns such as `filename`
> and `status`), the migrations will not reconcile it. Use a fresh Supabase project.
> DocuMind v2 does not read legacy data.

## 2. Gemini

Create a key at <https://aistudio.google.com/apikey>. The default models are set in `server/config.ts` and can be
overridden with `GEMINI_TEXT_MODEL`, `GEMINI_TEXT_FALLBACK_MODELS` and `GEMINI_EMBEDDING_MODEL`. If a default model
name is not available to your key, set the override rather than editing code. The embedding column is 768-dimensional;
the code requests 768-d vectors, so keep that dimension if you change the embedding model.

## 3. Vercel

1. Push this repository to GitHub, then **Add New → Project** in Vercel and import it. Framework preset: **Vite**
   (also pinned in `vercel.json`). Leave build/output settings as they are.
2. Project Settings → Environment Variables (add to Production **and** Preview):

   | Name | Value | Exposed to browser? |
   |------|-------|---------------------|
   | `GEMINI_API_KEY` | your Gemini key | No |
   | `SUPABASE_URL` | Project URL | No |
   | `SUPABASE_ANON_KEY` | anon public key | No |
   | `VITE_SUPABASE_URL` | Project URL | Yes (public by design) |
   | `VITE_SUPABASE_ANON_KEY` | anon public key | Yes (public by design) |
   | `ENABLE_LLM_VERIFICATION` | `true` to add a model-based claim audit (optional) | No |

   `VITE_*` values are compiled into the bundle at build time, so **redeploy after changing them**.
3. Deploy. `vercel.json` routes `/api/*` to the serverless function (`api/index.ts`, 60 s max duration, 1 GB) and
   everything else to the SPA.

### Plan limits that matter

- **Function duration:** ingestion is chunked to fit inside ~42 s per call and resumes automatically, so the Hobby
  limit (up to 60 s with `maxDuration`) is enough. Chat answers are one request each; very slow model responses could hit the limit.
- **Request size:** files bypass the function (direct to Storage), so the 4.5 MB body limit does not affect uploads.
- **Gemini quota:** embedding a long document makes many calls; free-tier rate limits can slow or fail ingestion. A
  failed document shows the real error and a Retry button that resumes where it stopped.

## 4. Local development

```bash
cp .env.example .env.local     # fill in the values
npm install
npm run dev              # Express + Vite on http://localhost:3000 (dev only)
```

To mimic production routing instead, use `npx vercel dev`.

## 5. Verification checklist

First, sign in and run **Settings → Connection test**. All four lines must be green (schema, storage, embeddings, text model).

Run these after the first deploy, in this order:

- [ ] `GET https://<your-app>/api/health` returns `{"status":"ok","geminiConfigured":true,"supabaseConfigured":true,…}`
- [ ] The app shows the sign-in screen (not the "Supabase is not configured" screen). Create an account and sign in.
- [ ] A first workspace is created automatically; the dashboard shows zeros and an upload prompt.
- [ ] Upload a searchable PDF and a UTF-8 TXT. The status moves Uploading → Extracting → Indexing n% → Ready, and survives a
      page refresh.
- [ ] Upload a file larger than 5 MB (proves the direct-to-storage path).
- [ ] Ask a question whose answer is in the document: the answer cites `[Doc · p.N]` and clicking a source opens that
      page in the reader.
- [ ] Ask something that is **not** in the document: the answer refuses rather than guessing (strict mode on).
- [ ] Create a second account; confirm it cannot see the first account's documents (RLS).
- [ ] Open a document's Summary, Insights, Entities and Quiz; compare two documents.

## 6. Troubleshooting

| Symptom | Likely cause |
|---------|--------------|
| "Supabase is not configured" screen | `VITE_SUPABASE_*` missing at **build** time; set and redeploy. |
| Every API call returns 401 | `SUPABASE_URL`/`SUPABASE_ANON_KEY` (non-`VITE_`) missing, or the project URL/key do not match. |
| 503 "GEMINI_API_KEY is not configured" | Key missing for that environment (Production vs Preview). |
| Upload stuck on "Uploading" then fails | Bucket `documents` missing, or migration latest storage policies not applied. |
| Document fails with an embedding error | Model name unavailable (set `GEMINI_EMBEDDING_MODEL`), quota, or dimension mismatch (must be 768). |
| Document fails with "No extractable text" | Empty or image-only PDF that OCR could not read; try a text-based file. |
| Search returns nothing for a document | It is not `ready` yet; only fully indexed documents are searchable. |
| `/api/*` returns the SPA's HTML | The `/api` rewrite is missing; check that `vercel.json` was deployed unchanged. |
