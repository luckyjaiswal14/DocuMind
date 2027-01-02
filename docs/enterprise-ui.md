# DocuMind workspace interface

The React shell owns navigation, session changes and document permissions. The overview renders the current workspace payload immediately. Review counts and decisions come from the existing workspace controls endpoint in a separate, cancellable request. A failed request leaves the counts unavailable and offers a retry. No document content is cached across users.

Activity is a projection of visible document uploads, thread updates and the latest 100 accessible evidence runs with their decisions. Deleted or revoked sources can disappear. This view cannot establish a complete audit history. A durable audit log needs a separately authorized event store with a retention policy.

The evidence workspace displays verification records from persisted messages. An exact text match can still need review. Claim links require a matching citation identifier and accessible document. PDF.js and the existing text reader handle page navigation and quote validation. Version comparison uses the stored record identity and selected effective date. Existing server checks govern review, export and revocation.

The visual system uses Public Sans, Source Serif 4, navy navigation, ivory surfaces, teal actions and amber warnings. Appearance follows the browser unless a user selects a mode. Saved accent preferences take precedence. Enterprise styles are in src/enterprise.css.

Library, search, evidence, controls and analysis modules load on demand. Account restoration uses the initial Supabase event and reconciles on focus and back-forward cache restoration. Failed view rendering offers a manual refresh to avoid replaying mutations.

## Live release checks

Use two signed-in accounts with distinct authorized content. Confirm dashboard rows and thread titles independently after reload. Check version filters, review visibility, source page highlights, account diagnostics and appearance persistence. Report browser navigation separately from API processing time. Never use the sample route for production verification.

PDF navigation reuses a single PDF.js task while the reader is mounted for the same version. Each render still requests a fresh authorized download URL. The reader discards the task on close, version change or render failure. No browser storage or service worker is used for private PDFs.

## Browser navigation recovery

The production build generates a worker with an explicit allowlist derived from the public entry HTML. It fetches that HTML without credentials and keeps a release-specific copy plus the startup JS and CSS. Bare-root visits can reuse a shell under one minute old immediately unless the browser requests a reload. Otherwise a shell under 24 hours old can recover after 350 ms, a network failure or a 502/503/504. A workspace GET has a 7.5 second deadline including JSON decoding. After 1.55–1.9 seconds a second uncached read can race the first. The slower request is cancelled. A transient failure permits one final 8.5 second attempt. Retry is available after 3.5 seconds. Writes are never replayed by this policy. A first visit still requires connectivity. The worker ignores query URLs, requests with Authorization, mutations, API paths, external services and all document content. This is not offline document access. All workspace reads still require live authorization.
