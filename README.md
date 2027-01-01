# DocuMind

**From question to proof.** Search private documents, open the passage behind an answer, and review which version applied on a given date.

[Open DocuMind](https://documid11.vercel.app/) · [Deployment](docs/DEPLOYMENT.md) · [Authentication](docs/AUTH.md) · [Database migrations](supabase/migrations)

![DocuMind sign-in screen](docs/auth1360.png)

## Working with documents

| Task | Where to start | What to check |
| --- | --- | --- |
| Find a passage | **Search** | Limit the search to a version and open a result in the reader. |
| Answer a question | **Research** | Follow a numbered source to the page and highlighted text. Strict mode can decline questions without evidence. |
| Study a document | **Documents** | Explore a summary, quiz, entity list or insights. Check the original passages before relying on a conclusion. |
| Compare documents | **Insights → Compare two documents** | Examine similarities and differences across two ready documents. |
| Decide which release applies | **Evidence & review → Compare** | Choose a record, date and exact phrase. Check both versions and resolve overlapping dates. |
| Record a decision | **Review** | Enter a verdict and rationale. Export requires an approved run with current evidence. |

Upload searchable PDFs or UTF-8 text files, up to **25 MB each** and **five files per selection**. Administrators can also paste plain text when creating a version. Scanned pages require OCR before upload.

### Version and access rules

Versions share a record ID. The effective date is inclusive and the supersession date is exclusive. If version 1 ends on 1 April and version 2 starts on 1 April, a comparison for that day selects version 2. Adding a new version alone does not end the previous one.

| Role | Access |
| --- | --- |
| Requester | Read available sources, research questions and submit evidence for review. |
| Reviewer | Inspect evidence and record decisions. |
| Administrator | Manage access, upload and retire versions, review results and run evaluations. |

The workspace owner is the administrator. Add an existing account by its Supabase user ID in **Evidence & review → Access**. Revoking a version restricts future access and closes workspace conversations. Previously issued file URLs can remain valid for up to 45 seconds. Copies already downloaded remain outside the application's control.

## Local development

Use Node.js 24, npm, a Supabase project and a Gemini API key.

```sh
git clone https://github.com/luckyjaiswal14/DocuMind.git
cd DocuMind
npm ci
cp .env.example .env.local
```

For a new Supabase project, apply the five [SQL migrations](supabase/migrations) once in filename order. Back up an existing project before upgrading and apply only outstanding migrations. Configure email authentication and allow the local callback URL under Supabase Authentication. See [provider setup](docs/AUTH.md) for Google, Apple and Microsoft.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Browser and server | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Browser and server | Public client key for the same project |
| `GEMINI_API_KEY` | Server only | Embeddings, answers and document analysis |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Optional fallbacks | The Vite pair takes precedence so the client and API use the same project. |
| `GEMINI_TEXT_MODEL`, `GEMINI_TEXT_FALLBACK_MODELS` | Optional server settings | Primary text model and comma-separated fallbacks |
| `GEMINI_EMBEDDING_MODEL` | Optional server setting | Must produce 768-dimensional vectors. Reindex before switching embedding models. |
| `ENABLE_LLM_VERIFICATION` | Optional server setting | Set to `true` for additional model-based verification. |

Keep secrets out of Git and browser variables. The application uses the caller's Supabase session and requires neither a service-role key nor a database password at runtime.

```sh
npm run doctor
npm run dev
```

Open [the local application](http://localhost:3000/), sign in and run **Settings → Connection test**. Use the same hostname and port throughout a session. Chrome stores sessions separately for localhost, the loopback IP address and production.

## Architecture

- **Client** — React 19, TypeScript, Vite, Tailwind CSS and PDF.js. The reader checks the document fingerprint and resolves stored text offsets before highlighting a citation.
- **API** — Express runs locally and through [the Vercel entry point](api/index.ts). Supabase authenticates requests. PostgreSQL row-level policies restrict records and storage access.
- **Indexing** — Files upload directly to private Supabase Storage. The server extracts pages, splits text into chunks and saves embeddings in pgvector. Indexing can resume after temporary quota limits.
- **Retrieval** — Keyword and vector searches identify candidate passages. Strict mode selects original text with verifiable page offsets. Study tools sample passages and can omit material from long documents.

An exact quote verifies wording and location. Relevance, interpretation and completeness still require human judgment. Use a dated comparison for release decisions.

## Verification and deployment

| Command | Purpose |
| --- | --- |
| `npm run lint` | Check TypeScript across the client, API and tests. |
| `npm test` | Run the standard automated suite. |
| `npm run test:private` | Run the isolated Chromium workflow after installing Chromium with `npx playwright install chromium`. |
| `npm run build` | Build the browser application into `dist/`. |
| `NODE_ENV=production PORT=3000 npm run dev` | Serve the compiled client and API together locally. |

For Vercel, import the repository root, set the production variables above, and allow the production origin in Supabase. [vercel.json](vercel.json) configures the Vite build and API routes. Redeploy after changing browser variables. Check [API health](https://documid11.vercel.app/api/health), then sign in and run the connection test. A successful static build alone does not verify authentication, storage or model access.

For troubleshooting and rollback, see the [deployment guide](docs/DEPLOYMENT.md). The [integration report](docs/BUILD.md) documents earlier verification runs and their limitations.
