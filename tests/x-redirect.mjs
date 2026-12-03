// Check the configured local X flow without sending requests to X or enrolling.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:5173';
const callback = process.env.TEST_CALLBACK || 'http://127.0.0.1:5174/auth/callback';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  // Browser-level blocking also covers redirects from a continued API request.
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.setBlockedURLs', { urls: ['https://*'] });
  await page.goto(origin);
  await page.locator('#text').fill('Local signup redirect test');
  const attempted = page.waitForRequest('https://x.com/i/oauth2/authorize?**', { timeout: 20_000 });
  await page.locator('#submit').click();
  const url = new URL((await attempted).url());
  assert.equal(url.searchParams.get('redirect_uri'), callback);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('scope'), 'tweet.read users.read');
  assert.ok(url.searchParams.get('client_id'));
  console.log('PASS: browser X redirect, callback, scopes, and PKCE. No external requests or enrollment.');
} finally {
  await browser.close();
}
