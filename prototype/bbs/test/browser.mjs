import { chromium, firefox } from 'playwright';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from '../serve.mjs';
import { EPOCH_MS, configuration, newIssuer } from '../../../protocol/bbs.mjs';
import { prepareRelease } from '../release.mjs';

const output = [];
for (const [name, type] of [['chromium', chromium], ['firefox', firefox]]) {
  const directory = mkdtempSync(join(tmpdir(), 'aip-bbs-browser-'));
  let clock = 200 * EPOCH_MS + 1000;
  const dbPath = join(directory, 'state.sqlite');
  const releasePath = join(directory, 'release.json');
  await prepareRelease(dbPath, releasePath);
  let app = await serve({ dbPath, releasePath, now: () => clock });
  const browser = await type.launch({ headless: true });
  let context = await browser.newContext({ acceptDownloads: true });
  let page = await context.newPage();
  await page.addInitScript(now => { Date.now = () => now; }, clock);
  const checks = [], errors = [];
  const record = label => { checks.push(label); console.log(name + ': ' + label); };
  const localState = () => page.evaluate(() => JSON.parse(localStorage.getItem('aipocalypse-bbs-nym-local-v1')));
  const waitStatus = async regex => {
    try { await page.waitForFunction(source => new RegExp(source).test(document.getElementById('status').textContent), regex.source, { timeout: 60000 }); }
    catch (error) { throw Error(`${name} expected ${regex}, status: ${await page.locator('#status').textContent()}; page errors: ${errors.join('; ')}`, { cause: error }); }
    await page.waitForFunction(() => !document.getElementById('enroll').disabled);
  };
  const goto = async () => {
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(now => { Date.now = () => now; }, clock);
    await page.goto(app.url); await waitStatus(/Ready/);
  };
  const post = async text => {
    await page.locator('#text').fill(text); await page.locator('#post').click(); await waitStatus(/Posted anonymously/);
    const articles = page.locator('article'); return articles.last().getAttribute('data-posting-id');
  };
  const exportPacket = async filename => {
    const download = page.waitForEvent('download'); await page.locator('#export').click();
    const file = join(directory, filename); await (await download).saveAs(file); await waitStatus(/packet exported/);
    const packet = JSON.parse(readFileSync(file, 'utf8'));
    packet.config = Object.fromEntries(Object.entries(packet.config).reverse());
    writeFileSync(file, JSON.stringify(packet));
    return file;
  };
  try {
    await page.route('**/api/config', async route => {
      const response = await route.fetch(), data = await response.json();
      await route.fulfill({ response, json: { ...data, config: { ...data.config, serviceId: '941b07e6-0ee0-4a2b-9019-b8b94eeec2c6' } } });
    });
    await page.goto(app.url);
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('Unexpected forum identifier'));
    assert(await page.locator('#enroll').isDisabled());
    await page.unroute('**/api/config');
    record('fresh browser rejects a different forum identifier');
    const replacement = configuration(newIssuer());
    for (const [change, message] of [
      [data => ({ ...data, config: replacement }), 'does not match this frontend release'],
      [data => ({ ...data, config: { ...data.config, tagSchema: '00'.repeat(32) } }), 'does not match this frontend release'],
      [data => ({ ...data, epoch: data.epoch + 1 }), 'does not match the common calendar'],
    ]) {
      await page.route('**/api/config', async route => {
        const response = await route.fetch();
        await route.fulfill({ response, json: change(await response.json()) });
      });
      await page.goto(app.url);
      await page.waitForFunction(message => document.getElementById('status').textContent.includes(message), message);
      assert(await page.locator('#enroll').isDisabled());
      assert(await page.locator('#recover').isDisabled());
      assert.equal(await localState(), null);
      await page.unroute('**/api/config');
    }
    record('fresh browser rejects a valid replacement issuer key, vocabulary substitution and a non-calendar epoch before enrollment');
    await goto(); assert(await page.locator('#tags').isHidden());
    await page.locator('#unlock').fill('malformed'); await page.locator('#enroll').click(); await waitStatus(/Invalid hex/);
    assert(!(await localState())?.pendingEnrollment); await page.locator('#unlock').fill('');
    record('malformed recovery secret does not persist a partial issuance request');
    const wire = []; page.on('request', req => { if (req.url().includes('/api/demo/enroll')) wire.push(req.postData()); });
    let dropped = false;
    await page.route('**/api/demo/enroll', async route => {
      if (!dropped) { dropped = true; await route.fetch(); await route.abort(); }
      else await route.continue();
    });
    await page.locator('#enroll').click(); await waitStatus(/fetch|Network|Load failed/i);
    await page.reload(); await waitStatus(/Ready/);
    await page.locator('#enroll').click(); await waitStatus(/Verified/);
    await page.unroute('**/api/demo/enroll');
    const enrolled = await localState(), secret = enrolled.recoverySecret;
    assert.deepEqual(enrolled.credential.attributes, [1, 2, 4, 8, 0]);
    assert((await page.locator('#tags').textContent()).includes('Employer'));
    assert(secret.length === 64); assert(await page.locator('#tags').isVisible());
    assert(wire.length >= 2); assert.equal(wire[0], wire.at(-1));
    for (const value of [secret, enrolled.pendingEnrollment.secret, enrolled.pendingEnrollment.blinding]) assert(!wire.some(body => body.includes(value)));
    record('blank composer signup; lost issuance response survives reload and exact retry; private values omitted from wire');
    await page.locator('#tags input[data-slot="3"]').check();
    const first = await post('First synthetic post');
    const firstArchive = await (await page.request.get(new URL('/api/archive', app.url).href)).json();
    assert.deepEqual(firstArchive.posts[0].envelope.post.tags, [[3, 2]]);
    await page.locator('article').first().getByRole('button', { name: 'Reply' }).click();
    assert.equal(await post('Reply from same ID'), first);
    await page.locator('#new-id').click(); assert.notEqual(await post('Rolled ID'), first);
    await page.locator('#id-mode').selectOption('saved'); await page.locator('#id-slot').fill('0');
    const saved = await post('Saved identity');
    await page.locator('#new-thread').click(); await page.locator('#id-mode').selectOption('saved');
    assert.equal(await post('Saved identity in another thread'), saved);
    record('selective tags; same-thread ID; rolled ID; saved ID across threads');
    let postDropped = false;
    await page.route('**/api/post', async route => {
      if (!postDropped) { postDropped = true; await route.fetch(); await route.abort(); } else await route.continue();
    });
    await page.locator('#text').fill('Accepted response lost'); await page.locator('#post').click(); await waitStatus(/fetch|Network|Load failed/i);
    assert((await localState()).pendingPost);
    // Discard the page, retaining the browser context/storage. This avoids racing
    // Vite's automatic reconnect navigation against a simultaneous manual reload.
    const port = Number(new URL(app.url).port); await page.close(); await app.close();
    const release = JSON.parse(readFileSync(releasePath, 'utf8'));
    writeFileSync(releasePath, JSON.stringify(Object.fromEntries(Object.entries(release).reverse())));
    app = await serve({ dbPath, releasePath, port, now: () => clock });
    page = await context.newPage(); await goto();
    await page.locator('#retry').click(); await waitStatus(/Posted anonymously/);
    assert.equal(await page.locator('article').count(), 6);
    record('lost acceptance response and server restart preserve exact pending request without duplicate post');
    const packet = await exportPacket('recovery.json');
    await context.close();
    const previousApp = app; app = await serve({ dbPath, releasePath, now: () => clock }); await previousApp.close();
    assert.notEqual(new URL(app.url).origin, new URL(previousApp.url).origin);
    context = await browser.newContext({ acceptDownloads: true }); page = await context.newPage(); await goto();
    await page.locator('#unlock').fill(secret); await page.locator('#import').setInputFiles(packet); await waitStatus(/packet restored/);
    assert.equal(await post('Restored saved ID'), saved);
    record('reordered release, archive and packet configurations preserve recovery and saved ID at a new origin');
    await page.route('**/api/post', route => route.abort());
    await page.locator('#text').fill('Unaccepted post at expiry'); await page.locator('#post').click(); await waitStatus(/fetch|Network|Load failed/i);
    clock += EPOCH_MS;
    await page.evaluate(now => { Date.now = () => now; }, clock);
    await page.unroute('**/api/post'); await page.locator('#retry').click(); await waitStatus(/expired presentation/);
    await page.locator('#discard').click(); assert.equal(await page.locator('#text').inputValue(), 'Unaccepted post at expiry');
    assert(!(await localState()).pendingPost);
    const originalUnconfirmed = (await localState()).unconfirmedPosts[0];
    assert.equal(originalUnconfirmed.post.text, 'Unaccepted post at expiry');
    await page.locator('#unconfirmed button').click(); await waitStatus(/original remains saved/);
    assert.deepEqual((await localState()).unconfirmedPosts[0], originalUnconfirmed);
    record('expired retry is an observation; copying to draft preserves the exact original for later checks');
    const previousRequest = (await localState()).pendingEnrollment;
    await page.locator('#unlock').fill('malformed'); await page.locator('#enroll').click(); await waitStatus(/Invalid hex/);
    assert.deepEqual((await localState()).pendingEnrollment, previousRequest); await page.locator('#unlock').fill(secret);
    record('malformed renewal secret leaves the old issuance and vault intact');
    // Interrupt renewal before the API receives it, then export the mixed pending/issued state.
    await page.route('**/api/demo/enroll', route => route.abort());
    await page.locator('#enroll').click(); await waitStatus(/fetch|Network|Load failed/i);
    const interrupted = await exportPacket('interrupted-renewal.json');
    await context.close(); context = await browser.newContext({ acceptDownloads: true }); page = await context.newPage(); await goto();
    await page.locator('#unlock').fill(secret); await page.locator('#import').setInputFiles(interrupted); await waitStatus(/packet restored/);
    assert.deepEqual((await localState()).unconfirmedPosts[0], originalUnconfirmed);
    await page.locator('#enroll').click(); await waitStatus(/Verified/);
    assert.equal(await post('Renewed saved ID'), saved);
    record('interrupted renewal backup imports; completing renewal preserves saved ID');
    // Advance again: latest server vault belongs to the prior epoch, but must remain recoverable.
    clock += EPOCH_MS;
    await context.close(); context = await browser.newContext({ acceptDownloads: true }); page = await context.newPage(); await goto();
    await page.locator('#unlock').fill(secret); await page.locator('#recover').click(); await waitStatus(/Recovered the original/);
    await page.locator('#enroll').click(); await waitStatus(/Verified/);
    await page.locator('article').first().getByRole('button', { name: 'Reply' }).click();
    assert.equal(await post('Recovered old epoch and renewed'), first);
    record('server recovery after epoch boundary restores holder secret and original thread ID through renewal');
    await page.locator('#refresh').click(); await page.waitForFunction(() => document.getElementById('archive-status').textContent.startsWith('9 '));
    const archive = await page.request.get(new URL('/api/archive', app.url).href);
    const archiveText = await archive.text();
    for (const value of [secret, enrolled.pendingEnrollment.secret, enrolled.pendingEnrollment.blinding, enrolled.pendingEnrollment.request.commitment, 'alice']) assert(!archiveText.includes(value));
    mkdirSync('private', { recursive: true });
    const guardDir = mkdtempSync(join('private', 'bbs-file-test-')), guardPath = join(guardDir, 'guard.sqlite');
    writeFileSync(guardPath, 'synthetic private file guard');
    for (const path of ['/' + guardPath, '/@fs' + resolve(guardPath), '/@fs' + dbPath]) {
      const denied = await page.request.get(new URL(path, app.url).href);
      assert([403, 404].includes(denied.status()), `Private path unexpectedly served: ${path}`);
    }
    record('public archive verifies across epochs and omits account, issuance commitment and secrets; private paths denied');
    for (const query of ['after=-1', 'after=1.5', 'after=9007199254740992', 'after=0&after=1', 'limit=100000']) {
      assert.equal((await page.request.get(new URL(`/api/archive?${query}`, app.url).href)).status(), 400);
    }
    const source = JSON.parse(archiveText);
    let pageRequests = 0;
    await page.route('**/api/archive?*', async route => {
      pageRequests++;
      const after = new URL(route.request().url()).searchParams.get('after');
      const posts = after === '25' ? [{ ...source.posts[0], id: 26 }] : Array.from({ length: 25 }, (_, i) => ({ ...source.posts[i % source.posts.length], id: i + 1 }));
      await route.fulfill({ json: { config: source.config, posts, next: after === '25' ? null : 25 } });
    });
    await page.waitForFunction(() => !document.getElementById('enroll').disabled);
    await page.locator('#refresh').click();
    try { await page.waitForFunction(() => document.getElementById('archive-status').textContent.startsWith('25 ')); }
    catch (error) { throw Error(`Pagination failed (${pageRequests} requests, busy=${await page.locator('#enroll').isDisabled()}): ${await page.locator('#status').textContent()}; archive: ${await page.locator('#archive-status').textContent()}`, { cause: error }); }
    assert.equal(await page.locator('article').count(), 25);
    await page.locator('#next-page').click(); await page.waitForFunction(() => document.getElementById('archive-status').textContent.startsWith('1 '));
    assert.equal(await page.locator('article').count(), 1);
    assert.equal(await page.locator('article').first().getAttribute('data-id'), '26');
    assert(await page.locator('#next-page').isHidden());
    await page.unroute('**/api/archive?*');
    record('archive cursor rejects invalid inputs; next-page navigation verifies proofs and replaces the bounded visible page');
    assert.deepEqual(errors, []);
    output.push({ browser: name, version: browser.version(), checks, errors });
  } finally { await browser.close(); await app.close(); }
}
mkdirSync('test-output', { recursive: true });
writeFileSync('test-output/bbs-browser.json', JSON.stringify(output, null, 2));
console.log(JSON.stringify(output, null, 2));
