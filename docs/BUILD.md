# Evidence desk • local evaluation only

## Reproduce

Use Node 24, npm ci, npm run dev, then open http://localhost:3000. The sample uses no keys. Run npm test, npm run lint and npm run build. Start the compiled UI with NODE_ENV=production PORT=3201 npm run dev. With Playwright available to Node and Chromium installed, run BASE_URL=http://localhost:3201 node scripts/sample.cjs. CHROME can override the executable. FILM=1 records the synthetic desktop workflow. Playwright is a development dependency. Install Chromium with npx playwright install chromium or set CHROME to a compatible executable. Run npm run test:private to build the isolated test UI and execute the private flow.

For private testing use a disposable Supabase project and synthetic data. Apply 20260902_init_documind_schema.sql, 20261213_documind_v2_vercel.sql, 20261231_provenance.sql and 20270101_controls.sql in order. Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and GEMINI_API_KEY in .env.local. Optional overrides are GEMINI_TEXT_MODEL, GEMINI_TEXT_FALLBACK_MODELS, GEMINI_EMBEDDING_MODEL and ENABLE_LLM_VERIFICATION. Rebuild after changing browser configuration. See DEPLOYMENT.md. Before upgrading, back up database and storage. Roll back by restoring the matching database snapshot and previous deployment together. Older rows lack offsets and fingerprints and need reingestion.

## Baseline and decisions

GitHub ea253c146af889f16c125b4a3908d2c4fcba7f16 differed from local DocuMind11 c9d7459b22b5cb47876b6acbc058f5587ccf0f2e. Used the latter's working files including 16 modified tracked files covering configuration, docs, npm, API, ingestion, Gemini, shell, settings and tests plus scripts/doctor.mjs. Omitted probes, archives, cleanup script, dependencies, secrets and build outputs. No AGENTS.md found. The branch replaces the older remote implementation including its obsolete routes, sample files and utilities. Review that diff before merging.

The PDF supplied the intake and evidence targets. Figma metadata confirmed the sign-in and appearance grouping. No design edits or full visual matching performed. Compared the existing private React shell (usable auth and mobile navigation, dense dark-only reader) with the brief's older three-pane layout (clearer citation context, too wide on phones). Used existing React and Lucide with original CSS tokens and a dedicated mobile source view. No third-party template or decorative art. Consulted Frontend Design Premium and UI/UX Designer guidance for hierarchy, themes, controls and focus. UI UX Pro Max and a local HyperFrames executable were unavailable. Playwright recorded the actual workflow.

## Private workspace

Sign in through /#signin. A new user gets an owner workspace. In Evidence & review → Access, use a registered collaborator's user ID to grant a requester or reviewer role. They can find their ID in the same view. The owner manages the record and permissions. Members can read all ready workspace versions and submit comparisons or strict chat answers. Reviewers and owners can append decisions. Conversations remain individual.

In Versions, upload a TXT dated 2025-01-01 containing “Respond within 10 business days of receipt.” Select that record and add the new PDF effective 2026-04-01 with “Respond within 5 business days of receipt.” In Compare, choose 2026-05-12 and search for “business days”. With both periods open the run reports conflict. Set the older version's exclusive end to 2026-04-01 with Supersede. Compare again. Inspect each citation, review and export. The effective date is admin metadata. When the ISO date occurs in the document its passage is linked too. Optional calculations support one USD, EUR or INR rate per named unit and a positive integer quantity. The exported trace retains the cited rate and labels the user input.

A review is append-only. The latest verdict determines approval. Stale, conflicting, unsupported or unapproved runs cannot be exported. Revocation permanently restricts the version while retaining its underlying data. Reopening rechecks workspace rights, version identities, page text and review history. RLS hides dependent evidence and analyses. Revocation or deletion retires all threads in the workspace because legacy follow-up dependencies are incomplete. Existing signed downloads can remain usable for up to 45 seconds. A downloaded copy cannot be recalled. Workspace removal does not guarantee purge of retained cloud objects, which need a separate retention process.

## REST additions

All routes use /api and the signed-in bearer token. Missing or restricted rows return 403 or 404. Invalid inputs return 400. Unapproved or stale exports return 409.

| Method and path | Input or result |
| --- | --- |
| GET /controls/:workspace | Caller role, member list for owners and the latest 100 accessible runs |
| POST /controls/:workspace/members | memberId and role of requester, reviewer or remove |
| POST /documents/upload-url | workspaceId, filename, size, optional recordId, effectiveOn and collection |
| POST /documents/:id/lifecycle | action of supersede with endsOn, revoke or reindex |
| GET /search | workspaceId, q and optional documentId |
| POST /controls/:workspace/runs | recordId, asOf, phrase, optional quantity and unit |
| POST /messages/:id/submit | Freeze a strict answer and its verified sources for review |
| GET /runs/:id | Frozen snapshot, stale flag and decisions |
| POST /runs/:id/reviews | verdict and rationale |
| GET /runs/:id/export | Authorized JSON evidence bundle |
| GET /controls/:workspace/evaluate | Admin-only synthetic comparison metrics |

## Test evidence

- npm run lint and npm run build passed on Node 24. The regular Vitest run passed 88 tests. It skips the separately selected Chromium workflow, which passed under npm run test:private.
- The browser test ran the React production bundle, Express, ingestion, PDF extraction, PDF.js, pgvector search, all four migrations and user-scoped PostgreSQL queries in PGlite. A test adapter substitutes for PostgREST. Auth, binary transfer, embeddings and model selection use synthetic fixtures. The five analysis API routes were exercised with fixed responses. The test covers overlapping periods, stale runs, supersession, exact source focus, decision permissions, approval, reopening, JSON download and denial after revocation. See private-source.png, private-review.png and private-mobile.png.
- Browser smoke on localhost at widths 1360 and 390 reached focused sample evidence in 100 and 114 ms respectively. These are single automated runs including an appearance switch. The synthetic walkthrough in this directory is the original public sample.
- The SQL suite checks fresh setup and upgrade from populated tables, direct storage policies, user isolation, roles and source withdrawal. The admin evaluation uses six labeled exact-text cases. It does not estimate live Gemini accuracy, provider cost or semantic precision.

## Release limits

No live Supabase credentials, migration connection or Gemini key were available. Hosted auth, real signed transfer, live response quality, provider quotas, Vercel runtime and the hosted workflow remain unverified. No push or deployment was performed. Keep testing synthetic. Do not use this build for confidential files pending live policy and provider review.

Comparison supports up to 20 ready revisions and returns up to 20 phrase hits per revision. PDF highlighting marks text blocks only when normalized streams align. The reader also displays exact extracted text. Complex layout, scans and OCR require separate review. Strict mode is extractive and requires a human relevance check. Relaxed generative answers cannot be submitted for approval. Full manual keyboard, contrast and reduced-motion audits, larger corpus evaluation, and authenticated pilot testing remain open.
