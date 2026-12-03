import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, cpSync } from 'node:fs';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { provingParameters, g1Path, parameterBytes } from '../protocol/proving-parameters.mjs';
import { Store } from '../server/public-store.mjs';
import { EMPLOYERS } from '../protocol/claims.mjs';

const origin = process.env.TEST_ORIGIN || `http://${process.env.TEST_FRONTEND_HOST || 'localhost'}:5199`;
const temporary = mkdtempSync(join(tmpdir(), 'aip-browser-test-'));
const debugEnv = { POST_DEBUG_FILE: join(temporary, 'post-debug.json'), POST_DEBUG_UNTIL: new Date(Date.now() + 3600000).toISOString() };
const apiOrigin = process.env.TEST_API_ORIGIN || 'http://localhost:5200';
const mirrorOrigin = 'http://localhost:5201';
const publicData = join(temporary, 'public-data'), mirrorData = join(temporary, 'mirror-data');
const siteDir = join(temporary, 'site'), mirrorSiteDir = join(temporary, 'mirror-site');
const signing = generateKeyPairSync('ed25519');
const manifestPublicKey = signing.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const manifestKeyFile = join(temporary, 'manifest-key.pem');
writeFileSync(manifestKeyFile, signing.privateKey.export({ format: 'pem', type: 'pkcs8' }));
cpSync('dist', siteDir, { recursive: true }); cpSync('dist', mirrorSiteDir, { recursive: true });
writeFileSync(join(siteDir, 'site.json'), JSON.stringify({ apiOrigin, dataSources: ['/data/'], manifestPublicKey }));
writeFileSync(join(mirrorSiteDir, 'site.json'), JSON.stringify({ apiOrigin, dataSources: [origin + '/data/', '/data/'], manifestPublicKey }));
let server, site, mirror, capturedPostDebug;
let enrollmentPolicy = 'curated';
async function startSite(port, directory, data) {
  const child = spawn(process.execPath, ['web/site.mjs'], { env: { ...process.env, SITE_PORT: String(port), SITE_DIR: directory, PUBLIC_DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://localhost:${port}/site.json`)).ok) return child; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
  throw new Error('Static host did not start');
}
async function stopChild(child) { if (child && child.exitCode === null) { const exit = once(child, 'exit'); child.kill('SIGTERM'); await exit; } }
async function startServer() {
  server = spawn(process.execPath, ['--import', './tests/pause-verification.mjs', 'server/server.mjs', '--production'], { env: { ...process.env, ...debugEnv, ENROLLMENT_POLICY: enrollmentPolicy, AUTH_MODE: 'demo', PORT: '5200', PUBLIC_ORIGIN: apiOrigin, FRONTEND_ORIGINS: origin + ',' + mirrorOrigin, PUBLIC_DATA_DIR: publicData, DB_PATH: join(temporary, 'test.sqlite'), MANIFEST_KEY_FILE: manifestKeyFile }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Test server exited');
    try { if ((await fetch(apiOrigin + '/api/config')).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not start');
}
async function stopServer() {
  if (server && server.exitCode === null) { const exit = once(server, 'exit'); server.kill('SIGTERM'); await exit; }
}
if (!process.env.TEST_ORIGIN) { await startServer(); site = await startSite(5199, siteDir, publicData); }
const browserType = process.env.TEST_BROWSER === 'firefox' ? firefox : chromium;
const executablePath = browserType === chromium ? process.env.CHROMIUM_PATH : process.env.FIREFOX_PATH;
const browser = await browserType.launch({ executablePath, headless: true });
const context = await browser.newContext({ acceptDownloads: true });
await context.addInitScript(() => {
  window.preparationStages = [];
  document.addEventListener('DOMContentLoaded', () => {
    const status = document.querySelector('#status');
    if (status) new MutationObserver(() => window.preparationStages.push(status.textContent)).observe(status, { childList: true });
  });
});
const page = await context.newPage();
const errors = [], requests = [], external = [], accepted = [];
context.on('response', response => {
  if (response.status() === 201 && response.url() === apiOrigin + '/api/posts') accepted.push(response.request().postData());
  if (response.status() >= 400 && new URL(response.url()).pathname.startsWith('/auth/')) console.log('Auth failure:', response.status(), new URL(response.url()).pathname, 'Origin:', response.request().headers().origin);
});
page.on('pageerror', e => { errors.push(e.message); console.log('Browser error:', e.message); });
page.on('console', message => { if (message.type() === 'error') console.log('Console:', message.text()); });
context.on('request', req => {
  if ([origin, apiOrigin, mirrorOrigin].some(base => req.url().startsWith(base + '/'))) requests.push({ url: new URL(req.url()).pathname, method: req.method(), headers: req.headers(), body: req.postData() });
  else if (!req.url().startsWith('data:') && !req.url().startsWith('blob:')) external.push(req.url());
});
mkdirSync('test-output', { recursive: true });
const report = { testedAt: new Date().toISOString(), engine: browserType.name(), browser: browser.version(), frontendOrigin: origin, apiOrigin, parameters: { ...provingParameters, parameterBytes, grumpkinPoints: 0 }, checks: [] };
try {
  if (!process.env.TEST_ORIGIN) {
    const corruptContext = await browser.newContext();
    try {
      const damaged = readFileSync('dist' + g1Path); damaged[200] ^= 1;
      await corruptContext.route('**' + g1Path, route => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: damaged }));
      const corruptPage = await corruptContext.newPage();
      await corruptPage.goto(origin);
      const workerPath = '/assets/' + readdirSync(join(siteDir, 'assets')).find(name => name.startsWith('prover.worker-'));
      const error = await corruptPage.evaluate(workerPath => new Promise((resolve, reject) => {
        const worker = new Worker(workerPath, { type: 'module' });
        const timeout = setTimeout(() => { worker.terminate(); reject(new Error('Corrupt-parameter test timed out')); }, 60000);
        worker.onmessage = ({ data }) => {
          if (data.error || data.result) { clearTimeout(timeout); worker.terminate(); resolve(data.error || 'unexpected success'); }
        };
        worker.postMessage({ id: 1, action: 'prepare' });
      }), workerPath);
      assert.equal(error, 'Public proving material failed integrity check');
      report.checks.push('browser rejects a modified setup point beyond the upstream two-point pin');
    } finally { await corruptContext.close(); }
  }
  const emptyContext = await browser.newContext(), empty = await emptyContext.newPage();
  const readerDownloads = [];
  empty.on('request', request => { if (new URL(request.url()).pathname.startsWith('/proving/')) readerDownloads.push(request.url()); });
  await empty.goto(origin);
  await empty.waitForFunction(() => !document.querySelector('#submit').disabled);
  assert.deepEqual(readerDownloads, []);
  assert.equal(await empty.locator('#text').inputValue(), '');
  await empty.locator('#submit').click();
  await empty.locator('[data-account="demo-alice"]').waitFor({ state: 'visible' });
  await emptyContext.close();
  report.checks.push('readers fetch no proving parameters; empty composer can start verification without a draft');
  let releaseConfig, releaseMembership;
  const configGate = new Promise(resolve => { releaseConfig = resolve; });
  const membershipGate = new Promise(resolve => { releaseMembership = resolve; });
  await page.route('**/site.json', async route => { await configGate; await route.continue(); });
  await page.route('**/data/manifest.json', async route => { await membershipGate; await route.continue(); });
  const configRequested = page.waitForRequest('**/site.json', { timeout: 10000 });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await configRequested;
  assert(await page.locator('#submit').isDisabled());
  assert.match(await page.locator('#status').textContent(), /Loading site configuration/);
  await page.locator('#text').fill('Draft composed during initialization');
  // Exercise the form handler too, rather than relying only on button styling.
  await page.locator('#composer').dispatchEvent('submit');
  assert.equal(await page.evaluate(() => localStorage.getItem('aip-identity-v1')), null);
  assert.equal(await page.locator('#status.error').count(), 0);
  const membershipRequested = page.waitForRequest('**/data/manifest.json', { timeout: 10000 });
  releaseConfig();
  await membershipRequested;
  assert(await page.locator('#submit').isDisabled());
  releaseMembership();
  await page.waitForFunction(() => !document.querySelector('#submit').disabled);
  await page.unroute('**/site.json'); await page.unroute('**/data/manifest.json');
  assert.equal(await page.locator('#text').inputValue(), 'Draft composed during initialization');
  report.checks.push('configuration and membership delays keep posting disabled; early form submission does nothing and draft survives');
  await page.route('**/site.json', route => route.fulfill({ status: 503, body: 'Unavailable' }));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#status.error'));
  assert.match(await page.locator('#status').textContent(), /Could not initialize.*Reload to retry/);
  assert(await page.locator('#submit').isDisabled());
  assert.equal(await page.locator('#submit').textContent(), 'Unavailable');
  await page.unroute('**/site.json');
  await page.reload();
  await page.waitForFunction(() => !document.querySelector('#submit').disabled);
  assert.equal(await page.locator('#text').inputValue(), 'Draft composed during initialization');
  report.checks.push('configuration failure keeps posting disabled, explains reload recovery and preserves the draft');
  await page.waitForFunction(() => document.querySelector('#mode').textContent.includes('Local demo'));
  assert.equal(await page.locator('#disclosures').isVisible(), false);
  assert.equal(await page.locator('#disclosure-help').isVisible(), false);
  await page.locator('#text').fill('First anonymous browser post. <script>must remain text</script>');
  await page.locator('#submit').click();
  await page.locator('[data-account="demo-alice"]').waitFor({ state: 'visible', timeout: 120000 });
  await page.locator('[data-account="demo-alice"]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Your draft has not been posted'));
  assert.equal(accepted.length, 0);
  assert(await page.locator('#disclosures').isVisible());
  assert.equal(await page.locator('#disclosures input[value="4"]').isVisible(), false);
  report.checks.push('tags are hidden before verification; only earned tags are shown afterward');
  assert.equal(await page.locator('#text').inputValue(), 'First anonymous browser post. <script>must remain text</script>');
  await page.locator('#disclosures input[value="2"]').check();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Prover ready.'), {}, { timeout: 120000 });
  const warmDownloads = requests.filter(r => r.url.startsWith('/proving/')).length;
  report.checks.push('prover downloads and initializes before Submit while composing after verification');
  await page.evaluate(() => {
    window.postingStages = [];
    window.pendingFlashed = false;
    new MutationObserver(() => { if (!document.querySelector('#progress').hidden && !document.querySelector('#pending').hidden) window.pendingFlashed = true; }).observe(document.querySelector('#pending'), { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(() => window.postingStages.push(document.querySelector('#status').textContent)).observe(document.querySelector('#status'), { childList: true });
  });
  assert.equal(await page.locator('#show-trip').count(), 0);
  assert.equal(await page.locator('#posting-id').inputValue(), 'fresh');
  await page.waitForFunction(() => /^[a-f0-9]{12}$/.test(document.querySelector('#posting-id-preview').textContent));
  const freshPreview = await page.locator('#posting-id-preview').textContent();
  await page.locator('#submit').click();
  await page.locator('#progress').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('#posts article') || document.querySelector('#status.error'), { }, { timeout: 180000 });
  const failure = await page.locator('#status').textContent();
  assert(!await page.locator('#status').evaluate(el => el.classList.contains('error')), failure);
  assert.equal(await page.locator('#posts article').count(), 1);
  assert.match(await page.locator('#posts article').textContent(), /Employer/);
  assert((await page.locator('#posts article').textContent()).includes(freshPreview));
  await page.waitForFunction(previous => /^[a-f0-9]{12}$/.test(document.querySelector('#posting-id-preview').textContent) && document.querySelector('#posting-id-preview').textContent !== previous, freshPreview);
  report.checks.push('new-thread ID is previewed, included in the real proof and rotated for the next new thread');
  const stages = await page.evaluate(() => window.postingStages);
  for (const stage of ['witness', 'Generating your anonymous proof', 'Submitting your post']) assert(stages.some(text => text.includes(stage)), stage);
  assert.equal(await page.locator('#progress').isVisible(), false);
  const preparationStages = await page.evaluate(() => window.preparationStages);
  assert(preparationStages.some(text => /Loading proving files: 100%/.test(text)));
  assert(preparationStages.some(text => /Loading proving files: (?:[0-9]|[1-9][0-9])%/.test(text)));
  assert.equal(requests.filter(r => r.url.startsWith('/proving/')).length, warmDownloads);
  assert.equal(await page.locator('#downloads').count(), 0);
  assert.equal(await page.evaluate(() => window.pendingFlashed), false);
  report.checks.push('download percentage uses the main progress indicator; no separate transfer box or in-flight pending panel');
  report.checks.push('verification preserves draft without posting; first post supports earned tags and explicit submission');
  report.checks.push('witness, proving, and server acceptance stages are displayed; progress clears on completion');
  assert.equal(await page.locator('#posts script').count(), 0);
  report.checks.push('HTML-looking post rendered as text');
  report.firstTiming = await page.locator('#timing').textContent();
  await page.screenshot({ path: 'test-output/first-post.png', fullPage: true });
  const firstSubmission = requests.find(r => r.url === '/api/posts' && r.method === 'POST' && r.body === accepted[0]);
  assert(firstSubmission);
  assert(!firstSubmission.headers.cookie && !firstSubmission.headers.authorization);
  assert.deepEqual(Object.keys(JSON.parse(firstSubmission.body)).sort(), ['board', 'nonce', 'proof', 'publicInputs', 'text']);
  const secret = await page.evaluate(() => JSON.parse(localStorage.getItem('aip-identity-v1')).secret);
  assert(!requests.some(r => r.body?.includes(secret)));
  report.checks.push('posting sends no account ID, login cookie, token, commitment, or private secret');
  assert.deepEqual(external, []);
  report.checks.push('browser makes no third-party requests, including proving reference material');
  await page.goto(origin + '/off/1');
  await page.waitForFunction(previous => document.querySelector('#posting-id-preview').textContent === previous, freshPreview);
  await page.reload();
  await page.waitForFunction(previous => document.querySelector('#posting-id-preview').textContent === previous, freshPreview);
  await page.goto(origin + '/off/999');
  await page.waitForFunction(previous => /^[a-f0-9]{12}$/.test(document.querySelector('#posting-id-preview').textContent) && document.querySelector('#posting-id-preview').textContent !== previous, freshPreview);
  await page.goto(origin + '/off/1');
  await page.waitForFunction(previous => document.querySelector('#posting-id-preview').textContent === previous, freshPreview);
  await page.waitForFunction(() => !document.querySelector('#roll-id').disabled);
  await page.locator('#roll-id').click();
  await page.waitForFunction(previous => /^[a-f0-9]{12}$/.test(document.querySelector('#posting-id-preview').textContent) && document.querySelector('#posting-id-preview').textContent !== previous, freshPreview);
  const rolledPreview = await page.locator('#posting-id-preview').textContent();
  await page.reload();
  await page.waitForFunction(previous => document.querySelector('#posting-id-preview').textContent === previous, rolledPreview);
  report.checks.push('opening ID persists for replies across reloads and navigation; other threads differ; explicit roll persists');
  await page.goto(origin + '/how-it-works.html');
  assert.equal(await page.locator('h1').textContent(), 'How it works');
  assert.match(await page.locator('main').textContent(), /your posts in the same thread share a posting ID/);
  await page.goto(origin);
  await page.waitForFunction(() => !document.querySelector('#new-trip').disabled);
  await page.locator('#posting-id-name').fill('Private main');
  await page.locator('#posting-id-name').press('Enter');
  const firstPostingId = await page.evaluate(() => localStorage.getItem('aip-trip-v1'));
  await page.locator('#new-trip').click();
  assert.equal(await page.locator('#posting-id option').count(), 3);
  await page.locator('#posting-id').selectOption('0');
  assert.equal(await page.evaluate(() => localStorage.getItem('aip-trip-v1')), firstPostingId);
  const submission = JSON.parse(firstSubmission.body);
  async function post(value, extras = {}) {
    const response = await fetch(apiOrigin + '/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...extras }, body: JSON.stringify(value) });
    return { status: response.status, data: await response.json() };
  }
  assert.equal((await post(submission)).status, 201);
  assert.equal((await post({ ...submission, text: 'Changed after proving' })).status, 409);
  assert.equal((await post(submission, { Cookie: 'identity=alice' })).status, 400);
  report.checks.push('exact retry is idempotent; changed post and login-bearing posting request rejected');
  // Public-input mutation bypasses the already-spent check but must fail cryptographic verification.
  {
    const changed = structuredClone(submission);
    changed.publicInputs[8] = '0x' + (BigInt(changed.publicInputs[8]) ^ 1n).toString(16).padStart(64, '0');
    assert.equal((await post(changed)).status, 400);
    report.checks.push('cryptographic verification rejects tampered unspent nullifier');
  }
  let releaseSavedConfig;
  const savedConfigGate = new Promise(resolve => { releaseSavedConfig = resolve; });
  await page.route('**/site.json', async route => { await savedConfigGate; await route.continue(); });
  const savedConfigRequested = page.waitForRequest('**/site.json', { timeout: 10000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await savedConfigRequested;
  const savedIdentity = await page.evaluate(() => localStorage.getItem('aip-identity-v1'));
  assert(savedIdentity);
  assert(await page.locator('#submit').isDisabled());
  const postRequestsBefore = requests.filter(r => r.url === '/api/posts').length;
  await page.locator('#composer').dispatchEvent('submit');
  assert.equal(await page.locator('#status.error').count(), 0);
  assert.equal(requests.filter(r => r.url === '/api/posts').length, postRequestsBefore);
  releaseSavedConfig();
  await page.waitForFunction(() => !document.querySelector('#submit').disabled);
  await page.unroute('**/site.json');
  assert.equal(await page.evaluate(() => localStorage.getItem('aip-identity-v1')), savedIdentity);
  report.checks.push('saved-credential reload cannot submit before configuration is ready');
  assert.equal(await page.locator('#posting-id option').count(), 3);
  assert.equal(await page.locator('#posting-id').inputValue(), '0');
  assert.match(await page.locator('#posting-id option:checked').textContent(), /Private main/);
  report.checks.push('multiple equal posting IDs are saved, selectable and preserved across reload');
  await page.locator('#export-debug').evaluate(el => { el.closest('details').open = true; });
  const debugDownload = page.waitForEvent('download');
  await page.locator('#export-debug').click();
  await (await debugDownload).saveAs('test-output/debug.json');
  const debugText = readFileSync('test-output/debug.json', 'utf8'), diagnostic = JSON.parse(debugText);
  assert.equal(diagnostic.format, 'aipocalypse-diagnostics-v1');
  for (const event of ['download.done', 'runtime.done', 'witness.done', 'proof.done', 'api.done', 'submit.done']) assert(diagnostic.events.some(row => row.event === event), event);
  assert(!diagnostic.events.some(row => row.event === 'api.start' && row.operation === 'context'));
  const acceptedTiming = diagnostic.events.find(row => row.event === 'api.done' && row.operation === 'posts' && row.httpStatus === 201);
  for (const field of ['verifierMs', 'verifyMs', 'durabilityMs']) assert(Number.isFinite(acceptedTiming[field]), field);
  assert(!Object.hasOwn(acceptedTiming, 'publishMs'));
  for (const row of diagnostic.events.filter(row => row.event === 'download.done')) assert(['local-cache', 'network', 'unknown'].includes(row.cache));
  const parameterDownloads = diagnostic.events.filter(row => row.event === 'download.done' && row.resource !== 'circuit.json');
  assert.deepEqual(parameterDownloads.map(row => [row.resource, row.bytes]).sort(), [['g1', 2097152], ['g2', 128], ['vk', 3680]]);
  report.checks.push('prover downloads 2 MiB of BN254 points, 128 bytes of G2 and the 3680-byte precomputed key, with no Grumpkin file');
  const engineStart = diagnostic.events.find(row => row.event === 'engine.start');
  const engineDone = diagnostic.events.find(row => row.event === 'engine.done');
  const parameterStart = diagnostic.events.find(row => row.event === 'download.start' && row.resource === 'g1');
  assert(engineStart.t <= parameterStart.t && parameterStart.t < engineDone.t);
  report.checks.push('parameter download begins while the actual WASM engine is still initializing');
  const savedBeforeReset = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  await page.locator('#reset-downloads').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Prover reset.'));
  assert.equal(await page.evaluate(() => JSON.stringify({ ...localStorage })), savedBeforeReset);
  report.checks.push('posting has no separate context request; server timings are exported; download reset preserves all persistent browser state');
  for (const sensitive of [secret, firstPostingId, submission.text, submission.proof, submission.publicInputs[0]]) assert(!debugText.includes(sensitive));
  report.checks.push('exportable diagnostic log survives reload, records download/proof/API timings and excludes post/private material');
  await page.waitForFunction(() => document.querySelector('#identity-status').textContent.includes('Verified'));
  assert.equal(await page.locator('#posts article').count(), 1);
  report.checks.push('credential and post survive page reload');
  await page.locator('#recovery summary').click();
  await page.locator('#password').fill('a public test backup password');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export').click();
  const download = await downloadPromise;
  await download.saveAs('test-output/credential.json');
  const second = await browser.newContext();
  const restored = await second.newPage();
  await restored.goto(origin);
  await restored.locator('#recovery summary').click();
  await restored.locator('#backup-file').setInputFiles('test-output/credential.json');
  await restored.locator('#password').fill('a wrong test backup password');
  await restored.locator('#import').click();
  await restored.waitForFunction(() => document.querySelector('#status').textContent.includes('Could not unlock'));
  await restored.locator('#password').fill('a public test backup password');
  await restored.locator('#import').click();
  await restored.waitForFunction(() => document.querySelector('#status').textContent.includes('Credential restored'), {}, { timeout: 120000 });
  report.checks.push('encrypted backup restores into a fresh browser context; wrong password rejected');
  assert.equal(await restored.locator('#posting-id option').count(), 3);
  assert.match(await restored.locator('#posting-id option:checked').textContent(), /Private main/);
  assert.equal(await restored.evaluate(() => localStorage.getItem('aip-trip-v1')), firstPostingId);
  await restored.locator('#text').fill('Restored credential, organization tag and saved ID.');
  await restored.locator('#disclosures input[value="2"]').check();
  await restored.waitForFunction(() => /^[a-f0-9]{12}$/.test(document.querySelector('#posting-id-preview').textContent));
  const savedPreview = await restored.locator('#posting-id-preview').textContent();
  await restored.locator('#submit').click();
  await restored.waitForFunction(() => document.querySelectorAll('#posts article').length === 2 || document.querySelector('#status.error'), {}, { timeout: 180000 });
  assert.equal(await restored.locator('#posts article').count(), 2, await restored.locator('#status').textContent());
  assert.match(await restored.locator('#posts article').first().textContent(), /Employer.*[a-f0-9]{12}/s);
  assert((await restored.locator('#posts article').first().textContent()).includes(savedPreview));
  assert(!(await restored.locator('#posts').textContent()).includes('Private main'));
  await restored.waitForFunction(previous => document.querySelector('#posting-id-preview').textContent === previous, savedPreview);
  report.checks.push('restored named saved ID matches the real proof and remains selected; nickname stays private');
  report.restoredTiming = await restored.locator('#timing').textContent();
  await restored.screenshot({ path: 'test-output/restored-post.png', fullPage: true });
  await restored.waitForFunction(async api => !(await (await fetch(api + '/api/storage-status')).json()).pending, apiOrigin);
  const latestManifest = await (await fetch(origin + '/data/manifest.json')).json();
  const exported = await (await fetch(origin + '/data/' + latestManifest.archive.path)).json();
  assert.equal(exported.posts.length, 2);
  assert(!JSON.stringify(exported).includes('demo-alice'));
  report.checks.push('public proof archive excludes enrollment account IDs');
  report.circuitSha256 = createHash('sha256').update(JSON.stringify(exported.circuit)).digest('hex');
  const rejected = await browser.newContext(), rejectedPage = await rejected.newPage();
  await rejectedPage.goto(origin);
  await rejectedPage.locator('#text').fill('Draft must survive failed eligibility.');
  await rejectedPage.locator('#submit').click();
  await rejectedPage.locator('[data-account="demo-ineligible"]').waitFor({ state: 'visible' });
  await rejectedPage.locator('[data-account="demo-ineligible"]').click();
  await rejectedPage.waitForFunction(() => document.querySelector('#status').textContent.includes('not on the prototype eligibility list'));
  assert.equal(await rejectedPage.locator('#text').inputValue(), 'Draft must survive failed eligibility.');
  report.checks.push('ineligible account rejected without losing draft');
  await rejectedPage.locator('#submit').click();
  await rejectedPage.locator('[data-account="demo-alice"]').waitFor({ state: 'visible' });
  await rejectedPage.locator('[data-account="demo-alice"]').click();
  await rejectedPage.waitForFunction(() => document.querySelector('#status').textContent.includes('Your draft has not been posted'));
  report.checks.push('repeat verification creates a separate public credential without retaining an account mapping');
  await rejected.close();
  if (!process.env.TEST_ORIGIN) {
    await stopServer(); await startServer();
    const manifest = await (await fetch(origin + '/data/manifest.json')).json();
    assert.equal((await (await fetch(origin + '/data/' + manifest.posts.path)).json()).length, 2);
    assert.equal((await (await fetch(origin + '/data/' + manifest.snapshot.path)).json()).members.length, 2);
    const db = await import('../server/public-store.mjs');
    const check = new db.Store(join(temporary, 'test.sqlite'));
    assert(check.spent(submission.publicInputs.slice(8, 10).join(':'))); check.close();
    await restored.reload();
    await restored.waitForFunction(() => document.querySelector('#identity-status').textContent.includes('Verified'));
    report.checks.push('server restart preserves posts, membership, and spent nullifiers; browser credential still recognized');
    cpSync(publicData, mirrorData, { recursive: true });
    mirror = await startSite(5201, mirrorSiteDir, mirrorData);
    await stopServer();
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 2);
    report.checks.push('fresh static page load reads posts with write API stopped');
    await restored.locator('#text').fill('Draft survives API outage.');
    await restored.locator('#submit').click();
    await restored.waitForFunction(() => document.querySelector('#status').textContent.includes('Acceptance is unconfirmed'), {}, { timeout: 180000 });
    assert.equal(await restored.locator('#text').inputValue(), 'Draft survives API outage.');
    assert(await restored.locator('#pending').isVisible());
    assert.equal(await restored.locator('#pending-text').textContent(), 'Draft survives API outage.');
    report.checks.push('API outage preserves the exact pending request and draft while reading remains available');
    await stopChild(site);
    const mirrorPage = await context.newPage();
    await mirrorPage.goto(mirrorOrigin);
    await mirrorPage.waitForFunction(() => document.querySelectorAll('#posts article').length === 2, {}, { timeout: 15000 });
    assert.equal((await (await fetch(await mirrorPage.locator('#archive').getAttribute('href'))).json()).posts.length, 2);
    assert((await mirrorPage.locator('#data-status').textContent()).includes('Reading does not require'));
    report.checks.push('independent static mirror and copied data work with both primary host and API stopped');
    assert(!requests.some(r => ['/api/posts', '/api/snapshot', '/api/circuit', '/api/archive'].includes(r.url) && r.method === 'GET'));
    report.checks.push('browser public reads use static objects, never dynamic data endpoints');
    await startServer(); site = await startSite(5199, siteDir, publicData);
    await page.goto(origin);
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    const rapidStarted = Date.now();
    for (const count of [3, 4]) {
      await page.locator('#text').fill('Intentional identical post');
      await page.locator('#submit').click();
      await page.waitForFunction(count => document.querySelectorAll('#posts article').length === count || document.querySelector('#status.error'), count, { timeout: 180000 });
      assert.equal(await page.locator('#posts article').count(), count, await page.locator('#status').textContent());
    }
    const latest = requests.filter(r => r.url === '/api/posts' && r.method === 'POST').slice(-2).map(r => JSON.parse(r.body));
    assert.notEqual(latest[0].nonce, latest[1].nonce);
    assert.notDeepEqual(latest[0].publicInputs.slice(8, 10), latest[1].publicInputs.slice(8, 10));
    assert.equal((await post(latest[1])).status, 201);
    const postingContext = await (await fetch(apiOrigin + '/api/posting-context')).json();
    assert.deepEqual(Object.keys(postingContext), ['root']);
    assert(!Object.hasOwn(await (await fetch(apiOrigin + '/api/config')).json(), 'quotaSeconds'));
    report.identicalPostsMs = Date.now() - rapidStarted;
    if (browserType === chromium) assert(report.identicalPostsMs < 30000);
    report.checks.push('same credential posts identical content twice without waiting; distinct nonces, exact retry and no time-window contract');
    // Change membership through real enrollment AFTER successful cryptographic
    // verification. The final pre-commit check must reject and trigger reproof.
    let enrollmentInserted = false, submissionAttempts = 0;
    const serverMessage = expected => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { server.off('message', receive); reject(Error('Timed out waiting for ' + expected)); }, 60000);
      const receive = message => { if (message === expected) { clearTimeout(timeout); server.off('message', receive); resolve(); } };
      server.on('message', receive);
    });
    await page.route(apiOrigin + '/api/posts', async route => {
      submissionAttempts++;
      if (!enrollmentInserted) {
        enrollmentInserted = true;
        const armed = serverMessage('verification-armed'); server.send('arm-verification'); await armed;
        const paused = serverMessage('verification-paused');
        await route.continue(); await paused;
        const newcomerContext = await browser.newContext(), newcomer = await newcomerContext.newPage();
        try {
          await newcomer.goto(origin);
          await newcomer.waitForFunction(() => !document.querySelector('#submit').disabled);
          await newcomer.locator('#submit').click();
          await newcomer.locator('[data-account="demo-bob"]').click();
          await newcomer.waitForFunction(() => document.querySelector('#identity-status').textContent.includes('Verified'));
        } finally { server.send('resume-verification'); await newcomerContext.close(); }
        return;
      }
      await route.continue();
    });
    await page.locator('#text').fill('Membership changed while this proof was in flight.');
    await page.locator('#submit').click();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 5 || document.querySelector('#status.error'), {}, { timeout: 180000 });
    assert.equal(await page.locator('#posts article').count(), 5, await page.locator('#status').textContent());
    assert.equal(submissionAttempts, 2);
    await page.unroute(apiOrigin + '/api/posts');
    report.checks.push('enrollment after real cryptographic verification is rejected by the final root check, with exactly one reproof and accepted post');

    await page.locator('#text').fill('Separate new-thread draft');
    await page.locator('#post-1 .open-thread').click();
    await page.waitForFunction(() => document.querySelector('#composer-label').textContent === 'Reply to thread #1');
    assert.equal(await page.locator('#text').inputValue(), '');
    await page.locator('#text').fill('A reply with a lost acceptance response');
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    assert.equal(await page.locator('#text').inputValue(), 'A reply with a lost acceptance response');
    await page.locator('#posting-id').selectOption('fresh');
    await page.waitForFunction(previous => document.querySelector('#posting-id-preview').textContent === previous, rolledPreview);
    await page.route(apiOrigin + '/api/posts', async route => { await route.fetch(); await route.abort(); });
    await page.locator('#submit').click();
    await page.locator('#pending').waitFor({ state: 'visible', timeout: 180000 });
    assert.match(await page.locator('#pending-context').textContent(), /Reply to thread #1/);
    const replySubmission = JSON.parse(await page.evaluate(() => localStorage.getItem('aip-pending-post-v1'))).submission;
    assert.equal(replySubmission.threadId, 1);
    assert.equal(replySubmission.publicInputs.slice(10, 12).map(value => BigInt(value).toString(16).padStart(32, '0')).join('').slice(0, 12), rolledPreview);
    assert.equal(await page.locator('#posting-id-preview').textContent(), rolledPreview);
    await page.unroute(apiOrigin + '/api/posts');
    await page.locator('#new-thread').click();
    await page.waitForFunction(() => document.querySelector('#composer-label').textContent === 'Start a thread');
    assert.equal(await page.locator('#text').inputValue(), 'Separate new-thread draft');
    await page.locator('#text').fill(replySubmission.text);
    await page.locator('#resolve').click();
    await page.locator('#pending').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Posted.'));
    assert.equal(await page.locator('#text').inputValue(), replySubmission.text);
    assert.equal((await post(replySubmission)).status, 201);
    assert.equal((await post({ ...replySubmission, threadId: 2 })).status, 409);
    assert.equal((await post({ ...replySubmission, threadId: 6 })).status, 400);
    await page.locator('#post-1 .open-thread').click();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 2);
    assert.equal(await page.locator('#post-6 p').textContent(), replySubmission.text);
    assert.equal(await page.locator('#text').inputValue(), '');
    assert(!/verified member|![a-f0-9]{12}/.test(await page.locator('#posts').textContent()));
    report.checks.push('reply proof binds its thread; exact lost-response retry preserves destination and a separate identical draft');

    const replyingContext = await browser.newContext(), replying = await replyingContext.newPage();
    try {
      await replying.goto(origin + '/#thread=1&page=1');
      await replying.waitForFunction(() => !document.querySelector('#submit').disabled);
      await replying.locator('#text').fill('Unverified reply draft');
      await replying.locator('#submit').click();
      await replying.locator('[data-account="demo-alice"]').click();
      await replying.waitForFunction(() => document.querySelector('#status').textContent.includes('Your draft has not been posted'));
      assert.equal(await replying.locator('#composer-label').textContent(), 'Reply to thread #1');
      assert.equal(await replying.locator('#text').inputValue(), 'Unverified reply draft');
    } finally { await replyingContext.close(); }
    report.checks.push('signup returns to the original reply thread and preserves its unsubmitted draft');

    await page.locator('#boards a[data-board="agi"]').click();
    await page.waitForFunction(() => document.querySelector('#post-board').value === 'agi');
    assert.equal(await page.locator('#board-tagline').textContent(), 'Pushing the frontier');
    assert.equal(await page.locator('#posts article').count(), 0);
    assert(await page.locator('#post-board').isDisabled());
    assert(await page.evaluate(() => document.querySelector('#composer').getBoundingClientRect().top > document.querySelector('#pagination').getBoundingClientRect().bottom));
    await page.setViewportSize({ width: 1600, height: 1000 });
    assert(await page.locator('main').evaluate(el => el.getBoundingClientRect().width > 1500));
    await page.locator('#text').fill('AGI board proof test');
    await page.locator('#submit').click();
    await page.waitForFunction(() => document.querySelector('#posts article p')?.textContent === 'AGI board proof test' || document.querySelector('#status.error'), {}, { timeout: 180000 });
    assert.equal(await page.locator('#posts article').count(), 1);
    const boardSubmission = JSON.parse(accepted.at(-1));
    assert.equal(boardSubmission.board, 'agi');
    assert.equal((await post({ ...boardSubmission, board: 'off' })).status, 409);
    assert.equal((await post(boardSubmission)).status, 201);
    await page.reload(); await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    assert.equal(await page.locator('#posts article').count(), 1);
    await page.locator('#boards a[data-board="mnm"]').click();
    await page.waitForFunction(() => document.querySelector('#post-board').value === 'mnm');
    assert.equal(await page.locator('#posts article').count(), 0);
    report.checks.push('board filters, board-bound real posts, full-width layout and bottom composer work across reloads');

    // Populate the real SQLite/publication path for UI pagination, without
    // spending a proof per fixture. Real reply acceptance was exercised above.
    capturedPostDebug = readFileSync(debugEnv.POST_DEBUG_FILE, 'utf8');
    await stopServer();
    const seed = new Store(join(temporary, 'test.sqlite'));
    let seededGeneration;
    try {
      for (let i = 0; i < 25; i++) seed.addPost({ text: `History thread ${i}`, disclosed: 0, tripcode: null, nullifier: `fixture-thread-${i}`, root: 'fixture', proof: '', publicInputs: [] });
      for (let i = 0; i < 45; i++) seed.addPost({ text: `History reply ${i}`, disclosed: 0, tripcode: null, nullifier: `fixture-reply-${i}`, root: 'fixture', proof: '', publicInputs: [], threadId: 1 });
      seededGeneration = seed.generation;
    } finally { seed.close(); }
    await startServer();
    for (let i = 0; i < 100; i++) { if (JSON.parse(readFileSync(join(publicData, 'manifest.json'))).generation === seededGeneration) break; await new Promise(resolve => setTimeout(resolve, 50)); }
    assert.equal(JSON.parse(readFileSync(join(publicData, 'manifest.json'))).generation, seededGeneration);
    await page.goto(origin);
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    assert.equal(await page.locator('#posts article').count(), 20);
    assert.match(await page.locator('#pagination').textContent(), /Page 1 of 2 · 31 threads/);
    assert.equal(await page.locator('#posts article').first().getAttribute('id'), 'post-1');
    await page.locator('#pagination a', { hasText: 'Next' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 11);
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    assert.equal(await page.locator('#posts article').count(), 11);
    await page.goBack();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 20);
    await page.locator('#post-1 .open-thread').click();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 21);
    assert.match(await page.locator('#pagination').textContent(), /Page 1 of 3 · 46 replies/);
    await page.locator('#pagination a', { hasText: 'Last' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#posts article').length === 7);
    assert.equal(await page.locator('#posts article').last().locator('p').textContent(), 'History reply 44');
    await stopServer();
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    assert.equal(await page.locator('#posts article').count(), 7);
    report.checks.push('thread and reply pagination survives deep-link reload, browser Back and an offline write API; all history remains reachable');
    await page.goto(origin + '/off/1#p77');
    await page.waitForFunction(() => document.querySelector('#post-77.linked-post'));
    assert.equal(new URL(page.url()).pathname, '/off/1');
    assert.equal(new URL(page.url()).search, '?page=3');
    assert.equal(new URL(page.url()).hash, '#p77');
    await page.locator('#pagination a', { hasText: 'Previous' }).click();
    await page.waitForFunction(() => location.search === '?page=2');
    assert.equal(new URL(page.url()).hash, '');
    await page.goBack();
    await page.waitForFunction(() => document.querySelector('#post-77.linked-post'));
    await page.goto(origin + '/#thread=1&page=3');
    await page.waitForFunction(() => location.pathname === '/off/1');
    assert.equal(new URL(page.url()).search, '?page=3');
    await page.goto(origin + '/agi/');
    await page.waitForFunction(() => !document.querySelector('#submit').disabled);
    assert.equal(await page.locator('#posts article').count(), 1);
    assert.equal(new URL(page.url()).search, '');
    await page.goto(origin + '/agi/not-a-thread');
    // Unknown paths can be a host 404 or an application 404. Both are safe;
    // the local simulator deliberately returns a real HTTP 404.
    assert(!(await page.content()).includes('AGI board proof test'));
    report.checks.push('clean board/thread URLs, legacy conversion and reply anchors work with the API offline, including automatic page selection and Back');
  }
  assert.deepEqual(errors, []);
  if (!process.env.TEST_ORIGIN) {
    const debugText = capturedPostDebug || readFileSync(debugEnv.POST_DEBUG_FILE, 'utf8');
    const rows = JSON.parse(debugText).events;
    for (const event of ['started', 'body_received', 'verification_started', 'verification_finished', 'committed', 'response_finished']) assert(rows.some(row => row.event === event), event);
    assert(rows.some(row => row.event === 'response_finished' && row.status === 201));
    for (const sensitive of [secret, submission.text, submission.proof, submission.publicInputs[0]]) assert(!debugText.includes(sensitive));
    report.checks.push('temporary server diagnostics trace real posting stages without content, proofs or credential identifiers');
  }
  if (!process.env.TEST_ORIGIN) {
    await stopServer(); enrollmentPolicy = 'open-test'; await startServer();
    const friends = await browser.newContext(), friend = await friends.newPage();
    try {
      await friend.goto(origin + '/agi/');
      await friend.waitForFunction(() => !document.querySelector('#submit').disabled);
      await friend.locator('#submit').click();
      await friend.locator('[data-account="demo-ineligible"]').click();
      await friend.waitForFunction(() => !document.querySelector('#disclosures').hidden);
      const choices = friend.locator('#disclosures input:enabled');
      const employer = friend.locator('#disclosures input:is(' + EMPLOYERS.map(e => `[value="${e.bit}"]`).join(',') + '):enabled');
      assert.equal(await employer.count(), 1);
      const employerBit = Number(await employer.inputValue());
      const assigned = EMPLOYERS.find(e => e.bit === employerBit);
      assert.equal(await choices.count(), 2 + [4, 8, 16].filter(bit => assigned.domains & bit).length);
      const domain = friend.locator('#disclosures input:is([value="4"],[value="8"],[value="16"]):enabled').first();
      await friend.locator(`#disclosures input[value="${assigned.parent}"]`).check();
      await employer.check();
      assert.equal(await friend.locator(`#disclosures input[value="${assigned.parent}"]`).isChecked(), false);
      await domain.check();
      const disclosed = Number(await employer.inputValue()) | Number(await domain.inputValue());
      await friend.locator('#text').fill('Random-tag open enrollment proof');
      const response = friend.waitForResponse(r => r.url() === apiOrigin + '/api/posts', { timeout: 180000 });
      await friend.locator('#submit').click();
      const result = await response;
      assert.equal(result.status(), 201);
      assert.equal(JSON.parse(result.request().postData()).publicInputs[6], '0x' + disclosed.toString(16).padStart(64, '0'));
      await friend.waitForFunction(() => document.querySelector('#posts').textContent.includes('Random-tag open enrollment proof'));
      assert.equal(await friend.locator('#posts article').first().locator('.tag').count(), 2);
      assert(!(await friend.locator('#posts article').first().textContent()).includes('Test:'));
      report.checks.push('open enrollment admits an unlisted account, assigns random claims and accepts a real selectively disclosed proof with ordinary labels');
    } finally { await friends.close(); }
  }
  await second.close();
  console.log(JSON.stringify(report, null, 2));
  writeFileSync('test-output/browser-results.json', JSON.stringify(report, null, 2) + '\n');
  writeFileSync(`test-output/${browserType.name()}-results.json`, JSON.stringify(report, null, 2) + '\n');
} finally { await browser.close(); await stopServer(); await stopChild(site); await stopChild(mirror); rmSync(temporary, { recursive: true }); }
