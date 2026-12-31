# Evidence desk • local evaluation only

## Reproduce

Use Node 24, npm ci, npm run dev, then open http://localhost:3000. The sample uses no keys. Run npm test, npm run lint and npm run build. Start the compiled UI with NODE_ENV=production PORT=3198 npm run dev. With Playwright available to Node and Chromium installed, run BASE_URL=http://localhost:3198 node scripts/sample.cjs. CHROME can override the executable. FILM=1 records the synthetic desktop workflow. The local run used a cached Playwright installation outside the repository.

For private testing use a disposable Supabase project and synthetic data. Apply 20260902_init_documind_schema.sql, 20261213_documind_v2_vercel.sql and 20261231_provenance.sql in order. Set SUPABASE_URL, SUPABASE_ANON_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and GEMINI_API_KEY in .env.local. Optional overrides are GEMINI_TEXT_MODEL, GEMINI_TEXT_FALLBACK_MODELS, GEMINI_EMBEDDING_MODEL and ENABLE_LLM_VERIFICATION. Rebuild after changing browser configuration. See DEPLOYMENT.md. Before upgrading, back up database and storage. Roll back by restoring the matching database snapshot and previous deployment together. Older rows lack offsets and fingerprints and need reingestion.

## Baseline and decisions

GitHub ea253c146af889f16c125b4a3908d2c4fcba7f16 differed from local DocuMind11 c9d7459b22b5cb47876b6acbc058f5587ccf0f2e. Used the latter's working files including 16 modified tracked files covering configuration, docs, npm, API, ingestion, Gemini, shell, settings and tests plus scripts/doctor.mjs. Omitted probes, archives, cleanup script, dependencies, secrets and build outputs. No AGENTS.md found. The branch replaces the older remote implementation including its obsolete routes, sample files and utilities. Review that diff before merging.

The PDF supplied the intake and evidence targets. Figma metadata confirmed the sign-in and appearance grouping. No design edits or full visual matching performed. Compared the existing private React shell (usable auth and mobile navigation, dense dark-only reader) with the brief's older three-pane layout (clearer citation context, too wide on phones). Used existing React and Lucide with original CSS tokens and a dedicated mobile source view. No third-party template or decorative art. Consulted Frontend Design Premium and UI/UX Designer guidance for hierarchy, themes, controls and focus. UI UX Pro Max and a local HyperFrames executable were unavailable. Playwright recorded the actual workflow.

## Evidence

Baseline 65 tests. Final 71 Vitest tests across 7 files, typecheck and Vite production build passed. PGlite ran the SQL with substitute auth and storage schemas. API tests use local fixtures. Ingestion tests mock the parser and embeddings. Additional checks include UTF-8 rejection, duplicate and immutable identity, repeated passages with Unicode and whitespace, exact offsets, date boundaries and quantity units.

Playwright visited fresh 1360 and 390 px contexts, switched appearance, focused the effective date, compared versions, saved and reopened a review, then simulated revocation and checked the export link and library. Automated sample click to focused citation took 98 and 131 ms respectively, including the theme switch. Single runs on local fixtures, excluding user reading time. See entry, source, research, library, compare, review and auth PNGs. Auth captures show missing configuration. The video uses the sample only.

## Release blockers

- The sample uses curated questions and deterministic answers. Review history and simulated revocation are local browser state. The synthetic JSON download demonstrates the format only. Do not enter private information.
- Private workflows still use the older shell and heuristic claim checks. New chunk offsets are UTF-16 half-open ranges on stored page text. A matching chunk cannot establish semantic support. PDF.js page rendering, logical version lifecycle, collections, roles, review queues, frozen runs, authoritative revocation and export checks, strict claim generation, and admin evaluation remain incomplete.
- No live Supabase, Gemini, Storage, private insights, actual PDF upload, hosted migration or Vercel verification. No measured semantic accuracy or cost. Full keyboard, contrast, reduced-motion, zoom and private theme parity checks remain open. No public release, domain check or external publishing.
