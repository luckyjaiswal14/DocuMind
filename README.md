# DocuMind

**Private, evidence-first document intelligence for research and review.**

[![Live application](https://img.shields.io/badge/Live-DocuMind-F27D26?style=for-the-badge)](https://documind14.vercel.app/)
[![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)

DocuMind lets users upload documents, search exact passages, ask grounded questions, study key information and compare dated versions. Answers are tied to source documents, page locations and verifiable text offsets rather than presented as unsupported chat output.

<p align="center">
  <img src="docs/assets/screenshots/auth1360.png" alt="DocuMind sign-in screen" width="900">
</p>

---

## What DocuMind Provides

- **Grounded research:** Ask strict or relaxed questions and follow numbered citations back to the originating passage.
- **Evidence reader:** Open source pages, highlight exact text and inspect the evidence used for a response.
- **Private libraries:** Organize documents in workspaces with document-level search, status, progress and retry handling.
- **Document study:** Generate summaries, entities, insights and quizzes from ready indexed records.
- **Version-aware comparison:** Compare document revisions across effective dates and identify overlapping or conflicting periods.
- **Review workflow:** Submit original passages for review, record decisions and export authorized evidence bundles.
- **Role-based access:** Support requester, reviewer and administrator roles inside a workspace.
- **Resumable ingestion:** Continue PDF or text processing after interruption or a temporary provider quota failure.

## Architecture

```mermaid
flowchart LR
    U["Browser / React 19"]

    subgraph Local["Local development"]
        V["Vite middleware"]
        S["Express dev server"]
    end

    subgraph Cloud["Production deployment"]
        VF["Vercel SPA"]
        API["Express API<br/>api/index.ts"]
    end

    subgraph Supabase["Supabase"]
        AUTH["Auth<br/>JWT verification"]
        DB[("Postgres + pgvector")]
        RLS["Row-level security"]
        ST["Private documents bucket"]
    end

    G["Google Gemini"]

    U -->|"SPA assets"| VF
    U -->|"Local assets"| V
    V --> S

    U -->|"Signed bearer token / REST"| API
    U -->|"Direct signed upload"| ST
    U -->|"Sign in / refresh"| AUTH

    S -->|"Create app routes"| API
    API -->|"Validate JWT"| AUTH
    API -->|"Authenticated, user-scoped queries"| RLS
    RLS --> DB

    ST -->|"Signed download for parsing"| API
    API -->|"Chunk text, embeddings, grounded answers"| G
    G -->|"Vectors and model responses"| API
    API -->|"Read / write results"| DB
    DB -->|"Hybrid vector + keyword search"| API
```

### Request and ingestion flow

1. Supabase Auth signs in the user and issues a bearer token.
2. The Express API verifies the token and creates a request-scoped, user-authenticated database client.
3. The browser receives a signed storage upload URL; document bytes go directly to Supabase Storage.
4. The API creates the document record, extracts text, chunks it, requests embeddings and saves results in Postgres.
5. Repeated processing calls persist progress and allow ingestion to resume rather than restarting from the beginning.
6. Retrieval combines pgvector similarity with PostgreSQL full-text ranking and optional workspace or document filters.
7. In strict mode, Gemini drafts a conversational answer with passage identifiers. The API resolves those identifiers against stored text and creates numbered links to the original pages.

### Repository layout

```text
DocuMind/
├── api/
│   └── index.ts                 # Vercel serverless Express entry point
├── docs/
│   ├── assets/
│   │   ├── screenshots/         # Application and workflow captures
│   │   └── media/               # Recorded walkthrough media
│   ├── AUTH.md                  # Authentication and provider setup
│   ├── BUILD.md                 # Integration and verification report
│   └── DEPLOYMENT.md            # Production deployment guide
├── public/
│   ├── favicon.svg
│   └── fonts/
├── scripts/
│   ├── doctor.mjs               # Environment and service diagnostics
│   └── auth-smoke.mjs           # Authentication smoke check
├── server/
│   ├── app.ts                   # Express routes and error handling
│   ├── repo.ts                  # Postgres data access
│   ├── ingest.ts                # Resumable ingestion state machine
│   ├── document-parser.ts       # PDF, DOCX and text extraction
│   ├── retrieval.ts             # Hybrid vector and keyword retrieval
│   ├── verification.ts          # Citation and claim verification
│   ├── intelligence.ts          # Summaries, insights and grounded answers
│   └── supabase.ts              # JWT validation and authenticated clients
├── src/
│   ├── auth/                    # Sign-in and account UI
│   ├── components/              # Application panels and controls
│   ├── services/                # Browser API and Supabase clients
│   ├── App.tsx                  # Main application shell
│   └── main.tsx                 # React entry point
├── supabase/
│   └── migrations/              # Ordered database and storage migrations
├── tests/
│   ├── *.test.ts                # Logic, API and database tests
│   └── *.test.tsx               # UI and browser smoke tests
├── server.ts                    # Local development server
├── vercel.json                  # Build and API routing configuration
└── vite.config.ts               # Vite, React and Vitest configuration
```

---

## Core Technology

| Area | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS |
| API | Express 4, Node.js 20+ |
| Database | Supabase Postgres, pgvector, full-text search |
| Authentication | Supabase Auth with JWT bearer tokens |
| Storage | Private Supabase Storage bucket |
| AI | Google Gemini for embeddings and text generation |
| Document parsing | PDF extraction, Mammoth DOCX parsing, UTF-8 text |
| Testing | Vitest, PGlite/pgvector, React UI smoke tests, Playwright |
| Hosting | Vercel serverless functions and static SPA |

## Local Setup

### Prerequisites

- Node.js 20 or newer
- npm
- A Supabase project
- A Google Gemini API key

### Installation

```bash
git clone https://github.com/luckyjaiswal14/DocuMind.git
cd DocuMind
npm ci
cp .env.example .env.local
```

Fill in the browser and server variables in `.env.local`.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Browser and API | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Browser and API | Public Supabase key; never use a service-role key |
| `SUPABASE_URL` | API | Optional server fallback for the project URL |
| `SUPABASE_ANON_KEY` | API | Optional server fallback for the public key |
| `GEMINI_API_KEY` | API only | Required for embeddings and model operations |
| `GEMINI_TEXT_MODEL` | API only | Optional primary text model |
| `GEMINI_TEXT_FALLBACK_MODELS` | API only | Optional comma-separated text model fallbacks |
| `GEMINI_EMBEDDING_MODEL` | API only | Optional embedding model; reindex after changing models |
| `ENABLE_LLM_VERIFICATION` | API only | Set to `true` to enable an additional model-based claim audit |

Apply the SQL migrations once, in filename order:

```text
20260902_init_documind_schema.sql
20261213_documind_v2_vercel.sql
20261231_provenance.sql
20270101_controls.sql
20270102_signed_reads.sql
```

Use the Supabase SQL editor or CLI, and back up an existing database before upgrading. See [the deployment guide](docs/DEPLOYMENT.md) and [authentication setup](docs/AUTH.md).

### Start

```bash
npm run doctor
npm run dev
```

Open **http://localhost:3000**. Create or sign in to an account, then open **Settings → Connection test** to verify Supabase schema, Storage, embeddings and the text model.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Express and Vite development server |
| `npm run doctor` | Validate environment variables and service connectivity |
| `npm run lint` | Run TypeScript checking |
| `npm run typecheck` | Run the same check with an explicit typecheck script |
| `npm test` | Run the Vitest suite |
| `npm run test:private` | Build and run the isolated private-workflow browser test |
| `npm run build` | Produce the optimized browser bundle in `dist/` |
| `npm run preview` | Preview the production build |
| `npm run clean` | Remove generated build output |

For a production-like local build:

```bash
npm run build
NODE_ENV=production PORT=3000 npm run dev
```

## Security Model

- Supabase Auth owns sign-in, passwords and session refresh.
- Workspace and document routes require a valid bearer token. The health endpoint is public.
- Database access uses a request-scoped client with row-level security.
- Storage objects remain private and are stored under the authenticated user's workspace path.
- The server never requires a Supabase service-role key or database password.
- Gemini API credentials exist only on the server.
- Document text is treated as untrusted content and fenced from system instructions.
- Signed downloads are short-lived; revocation also blocks future signed reads.
- Downloaded copies cannot be recalled from a recipient's local device.

## Evidence and Accuracy

**Strict mode** gives a direct explanation with numbered links. Select a link to inspect the exact source. The server rejects unknown passage IDs, mismatched offsets and numeric tokens absent from the cited text. These checks establish provenance. Human reviewers still need to check meaning, context and completeness.

**Review and export** preserve the exact quotes and their source versions. The conversational paraphrase stays in the research thread. Relaxed mode can add separately labeled background context.

Before a wider rollout, run the [release checks](docs/RELEASE-CHECK.md) against the target deployment. Verify enabled sign-in providers, complete real callback and account recovery flows, and test permissions with separate accounts.

PDF layouts, OCR quality, complex tables and semantic interpretation can affect results. Verify important decisions against the original source.

## Verification and Limitations

The repository includes logic, SQL, API, UI and private-workflow tests. Live integration also depends on a correctly configured Supabase project and available Gemini quota.

Not covered by a single automated pass:

- Browser compatibility across every device and PDF
- Production provider quotas and billing
- Large-corpus retrieval quality
- Deep manual accessibility and contrast review
- Semantic precision for every document type

See [the integration report](docs/BUILD.md) for verification evidence and known boundaries.

---

## Contributing

Contributions are welcome. Before submitting a change:

1. Create a focused branch.
2. Add or update relevant tests.
3. Run `npm run lint`, `npm test` and `npm run build`.
4. Avoid committing `.env`, credentials, build outputs or generated archives.
