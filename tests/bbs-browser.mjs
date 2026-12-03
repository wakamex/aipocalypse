import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:net';
import { prepareRelease } from '../prototype/bbs/release.mjs';
import { IssuanceBackup } from '../server/issuance-backup.mjs';
import { restorePublicHistory } from '../archive/restore-bbs.mjs';
import { CredentialStore } from '../server/credential-store.mjs';

const dir = mkdtempSync(join(tmpdir(), 'bbs-integrated-'));
const file = name => join(dir, name);
const reserve = async () => { const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const port = s.address().port; await new Promise(r => s.close(r)); return port; };
const apiPort = await reserve(), sitePort = await reserve(), mirrorPort = await reserve();
const api = `http://127.0.0.1:${apiPort}`, origin = `http://127.0.0.1:${sitePort}`, mirror = `http://127.0.0.1:${mirrorPort}`;
let database = file('original.sqlite');
await prepareRelease(database, file('release.json'));
const config = JSON.parse(readFileSync(file('release.json'))), backupKey = randomBytes(32);
writeFileSync(file('backup-key'), backupKey.toString('hex'));
const providers = [{ directory: file('private-a') }, { directory: file('private-b') }];
writeFileSync(file('backup.json'), JSON.stringify({ providers, keyFile: file('backup-key') }));
const signing = generateKeyPairSync('ed25519'), manifestPublicKey = signing.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
writeFileSync(file('manifest.pem'), signing.privateKey.export({ type: 'pkcs8', format: 'pem' }));
const children = [];
async function run(args, env = {}) {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
  const [code] = await once(child, 'exit'); if (code) throw Error(output);
}
async function start(args, env, url) {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(child);
  let output = ''; child.stdout.on('data', b => { output += b; }); child.stderr.on('data', b => { output += b; });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error(output);
    try { if ((await fetch(url)).ok) return child; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw Error('Server startup timeout: ' + output);
}
async function stop(child) { if (child.exitCode === null) { const exit = once(child, 'exit'); child.kill('SIGTERM'); await exit; } }
const serverEnv = { AUTH_MODE: 'demo', PORT: String(apiPort), PUBLIC_ORIGIN: api, FRONTEND_ORIGINS: origin + ',' + mirror, BBS_RELEASE: file('release.json'), ISSUANCE_BACKUP_FILE: file('backup.json'), PUBLIC_DATA_DIR: file('data'), MANIFEST_KEY_FILE: file('manifest.pem') };
const startAPI = () => start(['server/server.mjs'], { ...serverEnv, DB_PATH: database }, api + '/api/config');
const ready = page => page.waitForFunction(() => !document.querySelector('#submit').disabled, null, { timeout: 60000 });
const posted = page => page.waitForFunction(() => document.querySelector('#status').textContent === 'Posted.' && !document.querySelector('#submit').disabled, null, { timeout: 30000 });
const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('aipocalypse-browser-bbs-v1')));
const preview = async page => {
  await ready(page);
  const text = await page.locator('#posting-id-preview').textContent();
  assert.match(text, /^Posting as [0-9a-f]{12}/);
  return text.match(/^Posting as ([0-9a-f]{12})/)[1];
};
async function login(page, account, recover = false) {
  await page.locator(recover ? '#recover-server' : '#submit').click();
  await page.waitForURL(api + '/auth/demo?*').catch(async e => { throw Error(e.message + '\n' + await page.locator('body').innerText()); }); await page.locator(`button[value="${account}"]`).click();
  await page.waitForURL(origin + '/**'); await ready(page);
  assert.match(await page.locator('#identity-status').textContent(), /Verified until/);
}
try {
  await run(['node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.mjs'], { BBS_RELEASE: file('release.json'), STATIC_OUTPUT_DIR: file('dist') });
  await run(['web/prepare-static.mjs'], { STATIC_OUTPUT_DIR: file('dist'), API_ORIGIN: api, DATA_SOURCES: '/data/', MANIFEST_PUBLIC_KEY: manifestPublicKey });
  let server = await startAPI();
  await start(['web/site.mjs'], { SITE_PORT: String(sitePort), SITE_DIR: file('dist'), PUBLIC_DATA_DIR: file('data') }, origin + '/site.json');
  for (const [name, type, account] of [['chromium', chromium, 'demo-alice'], ['firefox', firefox, 'demo-bob']]) {
    const browser = await type.launch(), errors = [];
    try {
      const context = await browser.newContext(), page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
      if (name === 'chromium') await page.route('**/auth/result?*', route => route.abort(), { times: 1 });
      await page.goto(origin + '/agi/'); await ready(page);
      assert(await page.locator('#disclosures').isHidden()); assert.equal(await page.locator('#text').inputValue(), '');
      assert.equal(await page.locator('#posting-id-preview').textContent(), 'Verify to see your posting ID.');
      if (name === 'chromium') {
        const frontendRequests = []; page.on('request', r => { if (r.url().startsWith(origin)) frontendRequests.push(r.url()); });
        await page.locator('#submit').click(); await page.waitForURL(api + '/auth/demo?*'); await page.locator(`button[value="${account}"]`).click();
        await page.waitForURL(origin + '/**'); await ready(page);
        // The verification result rides in the fragment, so the frontend host never receives it.
        assert(!frontendRequests.some(u => /[?&](ticket|error|code)=/.test(u)), 'auth result reached the frontend host');
        assert((await state(page)).ticket); await page.reload(); await ready(page);
        assert.equal((await state(page)).ticket, undefined);
        assert.match(await page.locator('#status').textContent(), /^Verified\./);
      } else await login(page, account);
      assert(await page.locator('#disclosures').isVisible());
      // With two demo accounts, no employer reaches the disclosure minimum: the tag is hidden and refused.
      assert.match(await page.locator('#disclosures').textContent(), /hidden until 20 people from your employer join/);
      const forged = await fetch(api + '/api/posts', {method: 'POST', headers: {'Content-Type': 'application/json', Origin: origin}, body: JSON.stringify({post: {tags: [[3, 2]]}, pseudonym: '', proof: ''})});
      assert.equal(forged.status, 400); assert.match((await forged.json()).error, /employer tag is hidden/);
      assert(await page.locator('#save-secret').isVisible());
      // Copying does not dismiss the warning; only an explicit confirmation does.
      await page.locator('#callout-copy').click(); await page.waitForTimeout(100); assert(await page.locator('#save-secret').isVisible());
      await page.locator('#secret-saved').click(); assert(await page.locator('#save-secret').isHidden());
      const credential = (await state(page)).credential;
      const openingPreview = await preview(page);
      assert.equal(await page.locator('#posting-id-scope').textContent(), 'New thread, new ID');
      await page.locator('#disclosures input').last().check();
      await page.locator('#text').fill(name + ' opening'); await page.locator('#submit').click(); await posted(page);
      const first = await page.locator('article').first().getAttribute('id'); const rootId = Number(first.slice(5));
      assert.equal(await page.locator('article .post-id').first().textContent(), openingPreview);
      assert.notEqual(await preview(page), openingPreview);
      await page.goto(origin + `/agi/${rootId}`); await ready(page);
      assert.equal(await preview(page), openingPreview);
      await page.locator('#text').fill(name + ' reply'); await page.locator('#submit').click(); await posted(page);
      const rows = await page.locator('article .post-id').allTextContents();
      assert.equal(rows[0], rows[1]);
      await page.reload(); await ready(page); await page.locator('#roll-id').click();
      const rolledPreview = await preview(page); assert.notEqual(rolledPreview, openingPreview);
      await page.locator('#text').fill(name + ' rolled reply'); await page.locator('#submit').click(); await posted(page);
      assert.notEqual(await page.locator('article .post-id').last().textContent(), rows[0]);
      assert.equal(await page.locator('article .post-id').last().textContent(), rolledPreview);
      await page.locator('#id-options > summary').click();
      await page.locator('#create-id > summary').click();
      await page.locator('#posting-id-name').fill('Main'); await page.locator('#new-trip').click();
      const savedPreview = await preview(page);
      assert.match(await page.locator('#posting-id-preview').textContent(), /\(Main\)$/);
      const savedAcceptance = page.waitForResponse(r => r.url() === api + '/api/posts' && r.status() === 201);
      await page.locator('#text').fill(name + ' saved ID'); await page.locator('#submit').click(); await posted(page);
      const savedPost = (await (await savedAcceptance).json()).post.envelope;
      assert.equal(savedPost.pseudonym.slice(0, 12), savedPreview);
      // Rolled and saved contexts are random, so published contexts do not count a person's IDs.
      assert.notEqual(savedPost.post.idContext, '2'); assert.equal((await state(page)).nextSlot, undefined);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload(); await ready(page);
      assert.equal(await page.locator('#status').textContent(), 'Ready to post.');
      assert(await page.locator('#board-picker').isHidden());
      assert(await page.locator('#pagination').isHidden());
      assert.equal(await page.locator('#id-options').evaluate(e => e.open), false);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#composer').scrollIntoViewIfNeeded();
      await page.screenshot({ path: file(name + '-mobile-composer.png') });
      await page.screenshot({ path: file(name + '-mobile-full.png'), fullPage: true });
      const saved = await state(page);
      await page.locator('#recovery').evaluate(e => { e.open = true; });
      assert.equal(await page.locator('#saved-secret').inputValue(), saved.unlock);
      await page.locator('#show-secret').click(); assert.equal(await page.locator('#saved-secret').getAttribute('type'), 'text');
      await page.locator('#recovery > summary').click(); await page.locator('#recovery > summary').click();
      assert.equal(await page.locator('#saved-secret').getAttribute('type'), 'password');
      await page.locator('#restore').evaluate(e => { e.open = true; });
      await page.locator('#recovery-secret').fill('00'.repeat(32));
      await page.locator('#recover-server').click(); await page.waitForURL(api + '/auth/demo?*'); await page.locator(`button[value="${account}"]`).click();
      await page.waitForURL(origin + '/**'); await ready(page);
      assert.equal((await state(page)).unlock, saved.unlock); assert.deepEqual((await state(page)).credential, saved.credential);
      await page.locator('#recovery').evaluate(e => { e.open = true; });
      await page.locator('#password').fill('synthetic password 123');
      const download = page.waitForEvent('download'); await page.locator('#export').click(); const packet = await download; await packet.saveAs(file(name + '-backup.json'));
      const fresh = await browser.newContext(), imported = await fresh.newPage();
      await imported.goto(origin); await ready(imported); await imported.locator('#recovery').evaluate(e => { e.open = true; });
      assert(await imported.locator('#keep-access').isHidden()); assert.equal(await imported.locator('#restore').evaluate(e => e.open), true);
      await imported.locator('#restore-password').fill('synthetic password 123'); await imported.locator('#backup-file').setInputFiles(file(name + '-backup.json')); await imported.locator('#import').click();
      await imported.waitForFunction(() => document.querySelector('#status').textContent === 'Credential restored.');
      assert.deepEqual((await state(imported)).credential, credential); assert.deepEqual((await state(imported)).saved, saved.saved);
      // Reset stays available when startup fails on a credential from another issuer release.
      await imported.evaluate(() => { const s = JSON.parse(localStorage.getItem('aipocalypse-browser-bbs-v1')); s.config = { ...s.config, serviceId: '00000000-0000-4000-8000-000000000000' }; localStorage.setItem('aipocalypse-browser-bbs-v1', JSON.stringify(s)); });
      await imported.reload(); await imported.waitForFunction(() => /another issuer release/.test(document.querySelector('#status').textContent), null, { timeout: 60000 });
      assert(await imported.locator('#reset-browser').isEnabled());
      // Recovery requires both the same authenticated account and the holder's secret.
      const recoverContext = await browser.newContext(), recovered = await recoverContext.newPage();
      await recovered.goto(origin); await ready(recovered); await recovered.locator('#recovery').evaluate(e => { e.open = true; });
      assert.equal(await recovered.locator('#recovery-secret').inputValue(), '');
      await recovered.locator('#recovery-secret').fill('00'.repeat(32));
      await recovered.locator('#recover-server').click(); await recovered.waitForURL(api + '/auth/demo?*'); await recovered.locator(`button[value="${account}"]`).click();
      await recovered.waitForURL(origin + '/**'); await ready(recovered);
      assert.match(await recovered.locator('#status').textContent(), /recovery secret does not match/);
      // A later enrollment attempt reports the duplicate instead of reusing the failed recovery result.
      await recovered.locator('#submit').click(); await recovered.waitForURL(api + '/auth/demo?*'); await recovered.locator(`button[value="${account}"]`).click();
      await recovered.waitForURL(origin + '/**'); await ready(recovered);
      assert.match(await recovered.locator('#status').textContent(), /already has a credential/);
      assert(await recovered.locator('#keep-access').isHidden()); assert.equal(await recovered.locator('#recovery-secret').inputValue(), '');
      assert.equal(await recovered.locator('#restore').evaluate(e => e.open), true);
      // An expired or unknown result is discarded instead of failing on every reload.
      await recovered.evaluate(() => { const s = JSON.parse(localStorage.getItem('aipocalypse-browser-bbs-v1')); s.ticket = 'expired'; localStorage.setItem('aipocalypse-browser-bbs-v1', JSON.stringify(s)); });
      await recovered.reload(); await ready(recovered);
      assert.match(await recovered.locator('#status').textContent(), /expired/); assert.equal((await state(recovered)).ticket, undefined);
      await recovered.reload(); await ready(recovered); assert.equal(await recovered.locator('#status').textContent(), 'Verify with X to post.');
      // A second tab open before recovery adopts the credential instead of overwriting it.
      const other = await recoverContext.newPage(); await other.goto(origin);
      await other.waitForFunction(() => !document.querySelector('#passive').hidden && !document.querySelector('#status').textContent.startsWith('Loading'), null, { timeout: 60000 });
      // A takeover during verification stops the old tab before it leaves for X.
      let leftForX = false; const watchStart = request => { if (request.url().endsWith('/auth/start')) leftForX = true; };
      recovered.on('request', watchStart);
      await recovered.route('**/api/config', async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); }, { times: 1 });
      await recovered.locator('#submit').click();
      await other.locator('#use-tab').click(); await other.waitForFunction(() => document.querySelector('#passive').hidden);
      await recovered.waitForFunction(() => /active in another tab/.test(document.querySelector('#status').textContent));
      await recovered.waitForTimeout(3000); recovered.off('request', watchStart); assert.equal(leftForX, false);
      await recovered.locator('#use-tab').click(); await recovered.waitForFunction(() => document.querySelector('#passive').hidden);
      await other.waitForFunction(() => !document.querySelector('#passive').hidden);
      // A result for an attempt that another tab replaced is refused without ending the newer attempt.
      await recovered.locator('#recovery').evaluate(e => { e.open = true; });
      await recovered.locator('#recovery-secret').fill(saved.unlock); await recovered.locator('#recover-server').click(); await recovered.waitForURL(api + '/auth/demo?*');
      await other.evaluate(() => { const s = JSON.parse(localStorage.getItem('aipocalypse-browser-bbs-v1')); s.attempt = 'b'.repeat(32); localStorage.setItem('aipocalypse-browser-bbs-v1', JSON.stringify(s)); });
      await recovered.locator(`button[value="${account}"]`).click(); await recovered.waitForURL(origin + '/**'); await ready(recovered);
      assert.match(await recovered.locator('#status').textContent(), /replaced by a newer attempt/);
      const replaced = await state(recovered); assert.equal(replaced.attempt, 'b'.repeat(32)); assert.equal(replaced.ticket, undefined); assert.equal(replaced.credential, undefined);
      await recovered.locator('#recovery').evaluate(e => { e.open = true; });
      await recovered.locator('#recovery-secret').fill(` ${saved.unlock.toUpperCase()} `); await login(recovered, account, true);
      assert.deepEqual((await state(recovered)).credential, credential);
      assert(await recovered.locator('#save-secret').isHidden());
      await other.waitForFunction(() => /Verified until/.test(document.querySelector('#identity-status').textContent));
      // The second tab is inactive: it cannot post or type, so it never writes state.
      assert(await other.locator('#passive').isVisible()); assert(await other.locator('#submit').isDisabled()); assert(await other.locator('#text').isDisabled());
      assert.deepEqual((await state(recovered)).credential, credential);
      // Taking over moves the active role; the first tab becomes inactive.
      await other.locator('#use-tab').click(); await ready(other); assert(await other.locator('#passive').isHidden());
      await recovered.waitForFunction(() => !document.querySelector('#passive').hidden); assert(await recovered.locator('#submit').isDisabled());
      await other.close(); await recovered.locator('#use-tab').click(); await ready(recovered);
      assert.deepEqual((await state(recovered)).credential, credential);
      // Lose one acceptance response after the real API has committed it.
      await recovered.route('**/api/posts', async route => { await route.fetch(); await route.abort(); }, { times: 1 });
      await recovered.locator('#text').fill(name + ' uncertain'); await recovered.locator('#submit').click();
      await recovered.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Acceptance is unconfirmed'));
      const pending = (await state(recovered)).pending; await recovered.reload();
      await recovered.waitForFunction(() => !document.querySelector('#resolve').disabled); await recovered.locator('#resolve').click(); await posted(recovered);
      assert.equal((await state(recovered)).pending, null);
      const db = new CredentialStore(database); assert.equal(db.db.prepare('SELECT count(*) AS n FROM bbs_posts WHERE nonce=?').get(pending.post.nonce).n, 1); db.close();
      assert.deepEqual(errors, []);
      console.log(`${name}: blank signup, tags, thread/reply IDs, rolling/saved IDs, encrypted import, account recovery, lost-acceptance retry passed`);
    } finally { await browser.close(); }
  }
  // Wait for public publication, then make the original API database unavailable.
  for (let i = 0; i < 100 && (await (await fetch(api + '/api/storage-status')).json()).pending; i++) await new Promise(r => setTimeout(r, 100));
  await stop(server);
  cpSync(file('data'), file('mirror-data'), { recursive: true });
  await start(['web/site.mjs'], { SITE_PORT: String(mirrorPort), SITE_DIR: file('dist'), PUBLIC_DATA_DIR: file('mirror-data') }, mirror + '/site.json');
  renameSync(database, file('unavailable.sqlite')); database = file('restored.sqlite');
  const backup = new IssuanceBackup({ providers, key: backupKey, scratch: file('restore-scratch'), local: true });
  await backup.restore(database, config, { oldWriterFenced: true });
  const restored = await restorePublicHistory(database, [mirror + '/data/'], { credentialConfig: config, manifestPublicKey });
  assert.equal(restored.posts, 10);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext(), page = await context.newPage();
    await page.goto(mirror); await ready(page); assert(await page.locator('article').count() > 0);
    server = await startAPI();
    const original = JSON.parse(readFileSync(file('chromium-backup.json'))); assert(original);
    await page.goto(origin); await ready(page); await page.locator('#recovery').evaluate(e => { e.open = true; });
    await page.locator('#restore-password').fill('synthetic password 123'); await page.locator('#backup-file').setInputFiles(file('chromium-backup.json')); await page.locator('#import').click();
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Credential restored.');
    await page.locator('#text').fill('Post after API host recovery'); await page.locator('#submit').click(); await posted(page);
    console.log('Host-loss drill: independent public mirror browsable while API offline; two credentials and ten posts restored; original browser credential posts to restored API');
  } finally { await browser.close(); }
  console.log('Integrated browser checks passed. Scratch: ' + dir);
} finally { for (const child of children.reverse()) await stop(child); }
