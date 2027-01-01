# Release verification

[Production](https://documind14.vercel.app/) · [Vercel project](https://vercel.com/lucky-jaiswal-projects/documind) · [Authentication setup](AUTH.md)

## Conversational answers and dependency patch

The release candidate passed TypeScript, the production build, 96 standard tests and one private Chromium workflow. The separate private test uses isolated identities, database, storage and model fixtures to exercise version changes, permissions, review, export and revocation. The lockfile upgrades ws from 8.23.2 to 8.23.4. The audit reported zero known vulnerabilities at test time.

### Live document check

The local server modules used real Supabase retrieval and Gemini generation. The source PDF matched the stored SHA-256 digest. The check independently extracted text from the reported physical pages and normalized whitespace, Unicode and soft hyphens before matching excerpts.

| Output | Matched excerpts |
| --- | ---: |
| Six answered questions | 27 |
| Quiz | 5 |
| Summary sections | 4 |
| Insight findings and metrics | 7 |
| Entities | 20 |
| **Total** | **63** |

A seventh question about a fictional satellite was declined without citations. A question about content selection initially missed two explicit factors. After revising the instructions, two runs identified both personal characteristics and data on page 80. Keep this case in the regression set. Excerpt matches establish location only. They do not prove semantic accuracy or exercise browser navigation.

## Checks before general availability

- Confirm Vercel serves the intended Git commit. Verify public health, protected routes and the Supabase project in the deployed client.
- Supabase reported email and Google enabled, Apple and Microsoft disabled. Configure missing providers and complete real callback, confirmation and recovery flows on the production domain.
- Use independent requester and reviewer accounts to exercise the deployed workflow. Check inline citation navigation, removal, revocation, stale exports and caches.
- Repeat answer checks across document types and languages. Evaluate omissions and contradictions separately from excerpt matching.
- Measure concurrency, Gemini quota recovery and long uploads. Check keyboard and screen reader use on desktop and mobile.
