import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:3197').origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const providers = { Google: 'google', Apple: 'apple', Microsoft: 'azure' };
  await page.goto(origin);
  await page.locator('#email').waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(
      () =>
        document.fonts.check('550 44px "Source Serif 4"') &&
        document.fonts.check('16px "Public Sans"') &&
        document.fonts.check('12px "IBM Plex Mono"'),
    ),
  );
  assert(await page.locator('.wordmark img').evaluate((img) => img.naturalWidth > 0));
  if (process.env.LIVE_SETTINGS) {
    for (const [name, provider] of Object.entries(providers)) {
      const result = page.waitForResponse(
        (r) => r.url().endsWith('/auth/v1/settings') && r.request().method() === 'GET',
      );
      await button('Continue with ' + name).click();
      const { external } = await (await result).json();
      if (!external[provider])
        await page.getByText(name + ' sign-in is not enabled yet.', { exact: false }).waitFor();
      console.log(name, 'live enabled:', external[provider]);
      await page.goto(origin);
    }
  }
  // Intercept every outgoing Auth request during simulated provider handoffs.
  await page.route('**/auth/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/settings'))
      return route.fulfill({ json: { external: { google: true, apple: true, azure: true } } });
    if (path.endsWith('/authorize')) return route.fulfill({ body: 'OAuth redirect captured' });
    if (path.endsWith('/recover')) return route.fulfill({ json: {} });
    if (path.endsWith('/signup')) return route.fulfill({ json: { id: 'synthetic', identities: [] } });
    return route.abort();
  });
  for (const signup of [false, true]) {
    for (const [name, provider] of Object.entries(providers)) {
      await page.goto(origin);
      if (signup) await button('Create account').click();
      const request = page.waitForRequest('**/auth/v1/authorize?**');
      await button('Continue with ' + name).click();
      const params = new URL((await request).url()).searchParams;
      assert.equal(params.get('provider'), provider);
      assert.equal(params.get('redirect_to'), origin + '/');
      if (provider === 'azure') assert.equal(params.get('scopes'), 'email');
      await page.waitForURL('**/auth/v1/authorize?**');
    }
  }
  await page.goto(origin);
  await button('Create account').click();
  await page.locator('#email').fill('fixture@example.test');
  await page.locator('#password').fill('test-only-123');
  await button('Sign up with email').click();
  await page.getByText(/Check your email to confirm/).waitFor();
  await button('Sign in').click();
  await button('Forgot password?').click();
  await button('Send reset link').click();
  await page.getByText(/Check your email for a password reset/).waitFor();
  console.log(
    'Passed: fonts, favicon, six simulated provider redirects, signup and password reset request UI.',
  );
} finally {
  await browser.close();
}
