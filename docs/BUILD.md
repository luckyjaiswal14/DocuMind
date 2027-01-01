# Evidence desk • live integration report

## Reproduce

Use Node 24, npm ci, npm run dev, then open http://localhost:3000. The sample uses no keys. Run npm test, npm run lint and npm run build. Start the compiled UI with NODE_ENV=production PORT=3000 npm run dev. With Playwright available to Node and Chromium installed, run BASE_URL=http://localhost:3000 node scripts/sample.cjs. CHROME can override the executable. FILM=1 records the synthetic desktop workflow. Playwright is a development dependency. Install Chromium with npx playwright install chromium or set CHROME to a compatible executable. Run npm run test:private to build the isolated test UI and execute the private flow.

For private testing use a disposable Supabase project and synthetic data. Apply 20260902_init_documind_schema.sql, 20261213_documind_v2_vercel.sql, 20261231_provenance.sql, 20270101_controls.sql and 20270102_signed_reads.sql in order. Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and GEMINI_API_KEY in .env.local. Optional overrides are GEMINI_TEXT_MODEL, GEMINI_TEXT_FALLBACK_MODELS, GEMINI_EMBEDDING_MODEL and ENABLE_LLM_VERIFICATION. Rebuild after changing browser configuration. See DEPLOYMENT.md. Before upgrading, back up database and storage. Roll back by restoring the matching database snapshot and previous deployment together. Older rows lack offsets and fingerprints and need reingestion.

## Baseline and decisions

GitHub ea253c146af889f16c125b4a3908d2c4fcba7f16 differed from local DocuMind11 c9d7459b22b5cb47876b6acbc058f5587ccf0f2e. Used the latter's working files including 16 modified tracked files covering configuration, docs, npm, API, ingestion, Gemini, shell, settings and tests plus scripts/doctor.mjs. Omitted probes, archives, cleanup script, dependencies, secrets and build outputs. No AGENTS.md found. The branch replaces the older remote implementation including its obsolete routes, sample files and utilities. Review that diff before merging.

The PDF supplied the intake and evidence targets. Figma metadata confirmed the sign-in and appearance grouping. No design edits or full visual matching performed. Compared the existing private React shell (usable auth and mobile navigation, dense dark-only reader) with the brief's older three-pane layout (clearer citation context, too wide on phones). Used existing React and Lucide with original CSS tokens and a dedicated mobile source view. No third-party template or decorative art. Consulted Frontend Design Premium and UI/UX Designer guidance for hierarchy, themes, controls and focus. UI UX Pro Max and a local HyperFrames executable were unavailable. Playwright recorded the actual workflow.

## Private workspace

Sign in through /#signin. A new user gets an owner workspace. In Evidence & review → Access, use a registered collaborator's user ID to grant a requester or reviewer role. They can find their ID in the same view. The owner manages the record and permissions. Members can read all ready workspace versions and submit comparisons or the exact quotes behind strict chat answers. Reviewers and owners can append decisions. Conversations remain individual.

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
| POST /messages/:id/submit | Freeze verified quotes from a strict answer for review |
| GET /runs/:id | Frozen snapshot, stale flag and decisions |
| POST /runs/:id/reviews | verdict and rationale |
| GET /runs/:id/export | Authorized JSON evidence bundle |
| GET /controls/:workspace/evaluate | Admin-only synthetic comparison metrics |

## Test evidence

- npm run lint and npm run build passed on Node 24. The regular Vitest run passed 88 tests. It skips the separately selected Chromium workflow, which passed under npm run test:private.
- The browser test ran the React production bundle, Express, ingestion, PDF extraction, PDF.js, pgvector search, all five migrations and user-scoped PostgreSQL queries in PGlite. A test adapter substitutes for PostgREST. Auth, binary transfer, embeddings and model selection use synthetic fixtures. The five analysis API routes were exercised with fixed responses. The test covers overlapping periods, stale runs, supersession, exact source focus, decision permissions, approval, reopening, JSON download and denial after revocation. See private-source.png, private-review.png and private-mobile.png.
- Browser smoke on localhost at widths 1360 and 390 reached focused sample evidence in 100 and 114 ms respectively. These are single automated runs including an appearance switch. The synthetic walkthrough in this directory is the original public sample.
- The SQL suite checks fresh setup and upgrade from populated tables, direct storage policies, user isolation, roles and source withdrawal. The admin evaluation uses six labeled exact-text cases. It does not estimate live Gemini accuracy, provider cost or semantic precision.

## Live integration

The local production build used the configured Supabase project and Gemini models. The project initially had no public tables, users or documents bucket. The first four migrations were committed together. All 12 public tables had RLS enabled. A fifth migration narrowed file reads after the live test found that a previously successful authenticated Storage download could return cached bytes even after membership removal. Setting upload caching to zero alone did not resolve it. The final policy permits object signing and owner cleanup, using [Supabase Storage operation restrictions](https://supabase.com/docs/guides/storage/security/permissions). Ingestion and viewing use signed reads.

Two temporary, confirmed synthetic accounts signed in through Supabase Auth. Chromium uploaded TXT and PDF versions, observed a conflict, superseded the old version, focused the exact five-day passage on the PDF, approved a run, reloaded it and downloaded its JSON bundle. See live-pdf.png and live-review.png. Real Gemini embedding and text requests succeeded, including hybrid retrieval, strict chat, saving an answer, summarization, entity extraction, quiz creation, insights and comparison. This checks integration and output shape, not overall model quality.

The outsider could not access a document. A requester could submit but could not review or revoke. A reviewer approved a USD 25 per case × 3 calculation and exported it. After the policy change a fresh synthetic upload indexed via a signed read. Both test accounts were denied direct reads and the authorized signed download matched the original. Removing the member blocked new signed URLs and the removed member's same-session read. Revocation hid the PDF, search result, prior conversation, analysis, decisions and dependent runs and blocked export. A previously issued 45-second link failed when retested after 55 seconds. Already downloaded copies cannot be recalled.

All synthetic files and temporary accounts were removed. The database schema and private bucket remain. The credentials are local and ignored by Git. DATABASE_URL was used only for administration and can be removed from .env after setup. The production client bundle was checked for the database URL and Gemini key.

## Release limits

The create-account form was checked without sending a verification email. Supabase has email confirmation enabled. Email delivery, public hosting, production quotas and provider billing were not tested. No push or deployment was performed. Keep data synthetic pending confidential-data review.

Comparison supports up to 20 ready revisions and returns up to 20 phrase hits per revision. PDF highlighting marks text blocks only when normalized streams align. The reader also displays exact extracted text. Complex layout, scans and OCR require separate review. Strict mode is extractive and requires a human relevance check. Relaxed generative answers cannot be submitted for approval. Full manual keyboard, contrast and reduced-motion audits, larger corpus evaluation, and authenticated pilot testing remain open.
