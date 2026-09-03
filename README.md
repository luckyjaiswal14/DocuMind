# DocuMind — Enterprise Grounded Document Intelligence

[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue.svg?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.0-61DAFB.svg?style=flat-square&logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.0-646CFF.svg?style=flat-square&logo=vite)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-4.0-38B2AC.svg?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![Gemini API](https://img.shields.io/badge/Gemini-AI-8E75B2.svg?style=flat-square&logo=google)](https://ai.google.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-pgvector-3ECF8E.svg?style=flat-square&logo=supabase)](https://supabase.com/)
[![Vercel Ready](https://img.shields.io/badge/Vercel-Deployable-black.svg?style=flat-square&logo=vercel)](https://vercel.com/)

**DocuMind** is a production-grade, grounded document intelligence platform engineered to eliminate generative hallucinations. Powered by hybrid retrieval (vector semantic embeddings combined with lexical BM25 reranking) and Gemini multimodal intelligence, DocuMind allows teams to query, compare, extract, and synthesize complex multi-format document collections with verifiable citation evidence down to page and line numbers.

---

## 🌟 Key Capabilities

- **Zero-Hallucination Grounded Chat & RAG**: Strict citation verification ties every answer directly to cited excerpts.
- **Evidence Inspector**: Interactive visual drawer displaying original source text chunks, cosine similarity scores, and exact chunk coordinates.
- **Multi-Provider Authentication**: Support for secure Email/Password, Google Workspace, backed by robust session persistence.
- **Intelligent Chunking**: Semantic sliding-window chunking with sentence boundary preservation across `.pdf`, `.docx`, `.txt`, `.md`, `.csv`, and `.json`.
- **Advanced Intelligence Suite**: Features an in-situ document reader, cross-document comparator, structured entity extractor, executive summarizer, and smart quiz evaluator.

---

## 🏗️ Architecture

```text
                                  ┌──────────────────┐
                                  │     GitHub       │
                                  │     DocuMind     │
                                  └────────┬─────────┘
                                           │
                                           ▼
                                  ┌──────────────────┐
                                  │      Vercel      │
                                  │                  │
                                  │   React (Vite)   │
                                  │   Express API    │
                                  └────────┬─────────┘
                                           │
                    ┌──────────────────────┼──────────────────────┐
                    │                      │                      │
                    ▼                      ▼                      ▼
          ┌─────────────────┐   ┌──────────────────┐   ┌─────────────────┐
          │     Supabase    │   │   RAG Pipeline   │   │   Gemini API    │
          │                 │   │                  │   │                 │
          │ PostgreSQL      │   │ Query rewriting  │   │ LLM             │
          │ pgvector        │◄──┤ Hybrid retrieval │──►│ Embeddings      │
          │ Local JSON Fall-│   │ Reranking        │   │ Generative AI   │
          │ back Store      │   │ Context builder  │   │ Verification    │
          │ Auth            │   │ Citations        │   │                 │
          └────────┬────────┘   │ Verification     │   └─────────────────┘
                   │            └──────────────────┘
                   │
       ┌───────────┼─────────────────────────────────┐
       │           │                │                │
       ▼           ▼                ▼                ▼
 Documents     Pages/Chunks    Conversations    Citations
       │
       ▼
  PDF / DOCX / TXT / MD
       │
       ▼
 Upload → Extract → Chunk → Embed → Index
```

---

## 📂 Project Structure

```text
documind/
├── api/                  # Vercel serverless function entry points (index.ts)
├── data/                 # Local JSON fallback store (documind_store.json)
├── public/               # Static assets (Favicon, images, etc.)
├── server/               # Express backend, chunking, embeddings, and RAG logic
├── src/                  # React frontend (Vite), UI components, and state
├── supabase/             # Database migrations and pgvector schema definitions
├── .env                  # Environment variables (Gemini, Supabase keys)
├── package.json          # Project dependencies and NPM scripts
├── vercel.json           # Vercel deployment configuration
└── vite.config.ts        # Vite bundler settings
```

---

## 🚀 Deployment Guide

### Option 1: Deploy to Vercel (Recommended)

DocuMind is fully pre-configured for seamless Vercel deployment with `vercel.json` mapping routes to a serverless API handler in `api/index.ts`.

#### Steps:
1. **Push your code to GitHub.**
2. **Import the repository into Vercel** ([vercel.com/new](https://vercel.com/new)).
3. Vercel automatically detects the Vite framework and applies the settings:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. **Configure Environment Variables** in the Vercel project settings:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your_supabase_key
   ```
5. Click **Deploy**. Vercel will build the frontend assets to the edge CDN and route `/api/*` to the Serverless runtime.

### Option 2: Run Locally (Node.js)

#### Prerequisites:
- Node.js 18+ (20+ recommended)
- npm or yarn

#### Installation & Setup:
```bash
# 1. Clone the repository and install dependencies
git clone https://github.com/your-username/documind.git
cd documind
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env and supply your GEMINI_API_KEY and SUPABASE keys
```

#### Development Mode:
```bash
npm run dev
```
The application will launch on `http://localhost:3000`.

#### Production Build:
```bash
npm run build
npm start
```

---

## ⚙️ Environment Variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | **Yes** | Google Gemini API Key for semantic reasoning, chat, summarization, and extraction. |
| `APP_URL` | No | Base application URL for OAuth callbacks. |
| `NEXT_PUBLIC_SUPABASE_URL` | No | Supabase project URL (DocuMind utilizes an internal JSON fallback if omitted). |
| `SUPABASE_SERVICE_ROLE_KEY`| No | Supabase service role secret for pgvector storage and user authentication. |
| `PORT` | No | Web server port (defaults to `3000`). |

---

## 🛡️ Verification Standard

Every factual claim synthesized by DocuMind must fulfill three constraints:
1. **Semantic Match**: The fact must exist within chunks retrieved from the active workspace.
2. **Explicit Citation**: Every claim includes `[Doc Title, Page X, Lines Y-Z]`.
3. **Traceable Excerpt**: Users can click any citation to inspect the verbatim passage in the **Evidence Inspector**.

---

## 📄 License

MIT License - Copyright 2026.
