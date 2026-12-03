import { chromium, firefox } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { prepareRelease, buildRelease } from '../release.mjs';
import { createAPI } from '../api.mjs';
import { configuration, newIssuer } from '../../../protocol/bbs.mjs';

const dir = mkdtempSync(join(tmpdir(), 'bbs-static-browser-')), dbPath = join(dir, 'state.sqlite'), releasePath = join(dir, 'release.json'), outDir = join(dir, 'build');
await prepareRelease(dbPath, releasePath);
await buildRelease(releasePath, outDir);
const api = await createAPI(dbPath);
const server = createServer((req, res) => api.handler(req, res, () => {
  // Test-only static delivery. The frontend build has no access to the issuer database.
  const path = resolve(outDir, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!path.startsWith(outDir + '/')) { res.writeHead(404); return res.end(); }
  try {
    const bytes = readFileSync(path);
    res.setHeader('Content-Type', path.endsWith('.wasm') ? 'application/wasm' : path.endsWith('.js') ? 'text/javascript' : 'text/html'); res.end(bytes);
  } catch { res.writeHead(404); res.end(); }
}));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/prototype/bbs/index.html`;
try {
  for (const [name, type] of [['chromium', chromium], ['firefox', firefox]]) {
    const browser = await type.launch();
    try {
      const context = await browser.newContext(), page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url);
      await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Ready'), null, { timeout: 60000 });
      assert(await page.locator('#enroll').isEnabled());
      await page.locator('#account').selectOption(name === 'chromium' ? 'alice' : 'bob');
      await page.locator('#enroll').click();
      await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Verified'));
      await page.locator('#text').fill(`Compiled ${name} posting proof`);
      await page.locator('#post').click();
      await page.waitForFunction(() => document.getElementById('status').textContent === 'Posted anonymously.' && !document.getElementById('enroll').disabled);
      assert((await page.locator('article').last().textContent()).includes(`Compiled ${name} posting proof`));
      await context.close();
      const fresh = await browser.newContext(), attacked = await fresh.newPage();
      const replacement = configuration(newIssuer());
      let enrollmentRequests = 0;
      attacked.on('request', req => { if (req.url().includes('/api/demo/')) enrollmentRequests++; });
      await attacked.route('**/api/config', async route => {
        const response = await route.fetch(), data = await response.json();
        await route.fulfill({ response, json: { ...data, config: replacement } });
      });
      await attacked.goto(url);
      await attacked.waitForFunction(() => document.getElementById('status').textContent.includes('does not match this frontend release'), null, { timeout: 60000 });
      assert(await attacked.locator('#enroll').isDisabled());
      assert(await attacked.locator('#recover').isDisabled());
      assert.equal(enrollmentRequests, 0);
      assert.deepEqual(errors, []);
      console.log(`${name}: compiled static release enrolls, posts, verifies history and rejects a substituted issuer key in a clean browser`);
    } finally { await browser.close(); }
  }
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); api.store.close(); }
