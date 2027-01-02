# DocuMind

**From question to proof.**

DocuMind helps teams find the passage behind an answer and check which version of a document applied on a given date. Ask a question, open the cited page, and decide whether the evidence supports the claim.

[Open DocuMind](https://documind14.vercel.app/) · [Deployment guide](docs/DEPLOYMENT.md) · [Authentication](docs/AUTH.md) · [Release checks](docs/RELEASE-CHECK.md)

## Try it with your documents

1. Sign in with Google or email and open a private workspace.
2. Upload a searchable PDF or UTF-8 text file. Select up to five files at a time, each no larger than 25 MB. Wait for **Ready** in the document library.
3. Open **Evidence workspace** and ask a question that has a specific answer in the document. Select a numbered citation to inspect the passage in context.
4. To check a revision, open **Version history**, select the existing record and add a version. Set its effective date and the previous version’s end date.
5. Under **Compare**, choose an as-of date and search for a phrase that appears in the record. Save the evidence and open **Reviews** to record a decision.

A version applies from its effective date up to, but excluding, its end date. If a revision takes effect on 1 July, set the previous version’s end date to 1 July. Overlapping periods require review.

## Workspace capabilities

| Area | What you can do |
| --- | --- |
| Library and search | Track indexing, retry failures and locate passages across accessible documents. |
| Research | Ask follow-up questions, inspect citations and reopen conversations. |
| Document analysis | Generate summaries, extract entities, explore insights and take quizzes. |
| Evidence review | Compare dated revisions, inspect saved runs and export approved evidence while its sources remain current. |
| Appearance | Choose light, dark or system appearance and a browser-specific accent. |

### Access and lifecycle

| Role | Permissions |
| --- | --- |
| Requester | Read available sources, compare versions and submit evidence. |
| Reviewer | Requester permissions plus review decisions. |
| Owner | Manage membership, uploads, effective periods, reindexing and revocation. |

**Supersede** a version to end its validity while keeping its history available. **Revoke** it to restrict future access and retire workspace conversations. A revoked file’s fingerprint remains reserved in the workspace. Revocation cannot retrieve copies someone already downloaded.

**Delete workspace** permanently removes the workspace and related database history, including conversations and review decisions. Check the workspace name before confirming. The visible document count excludes revoked versions.

## How an answer is produced

```mermaid
flowchart LR
  A[Browser] -->|Sign in| B[Supabase Auth]
  A -->|Authenticated request| C[Express API]
  A -->|Signed upload| D[Private storage]
  C -->|Read source| D
  C -->|Search and persist| E[Postgres + pgvector]
  C -->|Embeddings and generation| F[Gemini]
  C -->|Answer and citation references| A
```

The API extracts page text, splits it into passages and stores 768-dimensional embeddings. Retrieval combines text and vector search. The reader uses PDF.js to display the original page alongside the extracted evidence.

Strict mode can decline questions when the retrieved evidence is insufficient. Citation checks validate source references and use text overlap to assess support. Reviewers should check meaning, exceptions and completeness before relying on an answer. Scans without searchable text require OCR before upload. Complex tables and multi-column layouts can affect extraction.

## Run locally

Use Node.js 24 and npm, a Supabase project and a Gemini API key. Use an isolated Supabase project for development.

```bash
git clone https://github.com/luckyjaiswal14/DocuMind.git
cd DocuMind
npm ci
cp .env.example .env.local
```

Set these values in `.env.local` and keep the file out of Git.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Browser and server | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Browser and server | Public client key for the same project |
| `GEMINI_API_KEY` | Server only | Embeddings and model requests |

Never put a service-role key or provider secret in a `VITE_` variable. Optional overrides include `GEMINI_TEXT_MODEL`, `GEMINI_TEXT_FALLBACK_MODELS`, `GEMINI_EMBEDDING_MODEL` and `ENABLE_LLM_VERIFICATION`. Reindex content after changing embedding models.

1. Apply the [SQL migrations](supabase/migrations) once in ascending filename order. Verify the private `documents` bucket and row-level security policies.
2. Configure [email and Google authentication](docs/AUTH.md). Allow `http://localhost:3000/` as a redirect URL for local testing.
3. Start the full application.

```bash
npm run doctor
npm run dev
```

Open [localhost:3000](http://localhost:3000/). In **Settings**, run the connection test to check schema access, storage and both Gemini operations using the signed-in session. Live checks consume provider quota.

## Development and deployment

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the local Express API and Vite application together. |
| `npm run lint` | Type-check the TypeScript project. |
| `npm test` | Run the default Vitest suite. Report skipped tests separately. |
| `npm run build` | Produce the frontend and public startup worker in `dist/`. |
| `npm run doctor` | Check configuration and connected services. |

The frontend lives in [src/](src/). The [API implementation](server/) is shared by [local development](server.ts) and the [Vercel entry point](api/index.ts). [vercel.json](vercel.json) defines the deployment region, function limits and URL rewrites.

For production, configure environment variables in Vercel and add the exact production origin to Supabase redirect settings. Follow the [deployment guide](docs/DEPLOYMENT.md) and run the [release checklist](docs/RELEASE-CHECK.md) against the deployed domain. A successful build alone cannot verify email delivery, OAuth callbacks, model quota or access across accounts.

### Reliability and privacy

- Workspace startup reads use live authorization. A delayed read can trigger a second request, and the slower request is cancelled. This recovery path applies only to reads.
- The [startup worker](build/shell-worker.js) caches public entry HTML and versioned startup assets. It excludes private API responses, documents and session credentials.
- Document processing sends content to the configured model provider. Confirm that your organization permits this before uploading sensitive material.
- For a loading issue, record the time, browser, affected screen and whether Retry helped. Compare those observations with server startup timings. Keep tokens, signed links and document text out of issue reports.

## Contributing

Keep each change focused and include a regression test where practical. Run type checks, tests and the production build before opening a pull request. For changes to permissions, indexing or authentication, describe the live checks performed and any remaining limitations.
