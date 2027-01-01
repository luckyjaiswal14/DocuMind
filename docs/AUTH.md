# DocuMind sign-in

Open the Supabase project and choose **Authentication → Providers**. Email uses a password and supports confirmation and recovery links. Configure each additional provider in Supabase. No social provider secrets belong in the app, its Git history, or any VITE variable.

1. Copy the Supabase callback URL shown in the provider panel. It normally has the form `https://<project-ref>.supabase.co/auth/v1/callback`. Register this exact HTTPS address with each provider.
2. Create the credentials below. Save the values in the matching Supabase provider panel and enable the provider.
3. In **Authentication → URL Configuration**, set the Site URL to your deployed origin and allow the exact app return URLs including the trailing slash. For development use `http://localhost:3000/` or the specific local origin being tested. DocuMind returns to the root for OAuth, email confirmation and recovery.
4. Run `npm run doctor`. An enabled provider still requires an interactive sign-in test. Check each provider with an authorized test identity, confirm that the correct workspace loads, reload the page, and sign out. Use an owned mailbox to test email confirmation and password reset.

| Supabase provider | Registration and credentials |
| --- | --- |
| [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) | Create a Web application OAuth client. Enter client ID and client secret. Add test users if the consent screen is in testing. |
| [Apple](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple) | Configure Sign in with Apple for a primary App ID and linked Services ID. Use the Services ID as web client ID. Register the Supabase domain and return URL. Generate the client secret JWT using Team ID, Key ID and the private signing key. Keep the .p8 key private and renew the secret before expiry. |
| [Microsoft Azure](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure) | Create a Microsoft Entra app registration with the Web redirect URI. Use Application (client) ID and client secret value, not its ID. Match supported account types to your tenant policy. Set the Azure Tenant URL if restricting to one organization. The app requests email. |

## Browser checks

With a configured application running and Playwright Chromium installed, run `BASE_URL=http://localhost:3000 node scripts/auth-smoke.mjs`. It checks typography and favicon, intercepts all six sign-in and signup redirects, and simulates email confirmation and recovery requests. Add `LIVE_SETTINGS=1` to also query real provider availability. Use `npm run test:private` for isolated workspace and permissions tests.
