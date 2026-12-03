import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { CredentialStore } from '../credential-store.mjs';
import { publishBBS } from '../bbs-publication.mjs';
import { readDiscussion } from '../../archive/bbs-reader.mjs';
import { restorePublicHistory } from '../../archive/restore-bbs.mjs';
import * as p from '../../protocol/bbs.mjs';
await p.initialize();
test('signed bounded history pages preserve replies, anchor routes and full public restoration', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bbs-pages-')), store = new CredentialStore(join(dir, 'original.sqlite'));
  const config = store.config, epoch = p.epochAt(), pending = p.newRequest(config, epoch);
  const issued = store.enroll('synthetic', pending.request, await p.seal(config, p.recoverySecret(), { pending }), [1, 2, 4, 8, 0]);
  const credential = p.finish(config, pending, issued.response), thread = randomBytes(16).toString('hex');
  for (let i = 0; i < 23; i++) store.accept(p.present(config, credential, { epoch, board: 'agi', thread, text: `Post ${i}`, idMode: 'thread', idContext: '0', nonce: randomBytes(32).toString('hex'), tags: [] }));
  // The single-row view returned after posting matches the full public projection.
  for (const view of store.publicPosts()) assert.deepEqual(store.post(view.id), view);
  assert.equal(store.post(999), undefined);
  const signing = generateKeyPairSync('ed25519');
  const manifest = publishBBS(dir, store, { authMode: 'x', enrollmentPolicy: 'curated', signingKey: signing.privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  assert.equal(manifest.threads[1].pages.length, 2);
  const server = createServer((req, res) => { try { const file = req.url === '/manifest.json' ? 'manifest.json' : /^\/objects\/[a-f0-9]{64}\.json$/.test(req.url) ? req.url.slice(1) : null; if (!file) throw Error(); res.end(readFileSync(join(dir, file))); } catch { res.writeHead(404); res.end(); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const source = `http://127.0.0.1:${server.address().port}/`, readerConfig = { credentialConfig: config, dataSources: [source], manifestPublicKey: signing.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
  try {
    const page = await readDiscussion(readerConfig, { board: 'agi', threadId: 1, page: 1, postId: 23 }, envelope => p.verifyPresentation(config, envelope));
    assert.equal(page.page, 2); assert.equal(page.view.items.length, 2); assert.equal(page.view.thread.post.id, 1);
    assert.equal(page.view.thread.replies, undefined);
    assert.match(page.indexHash, /^[a-f0-9]{64}$/);
    const repeat = await readDiscussion({ ...readerConfig, minimumGeneration: manifest.generation, seenIndex: { generation: manifest.generation, hash: page.indexHash } }, { board: 'agi', threadId: 1, page: 2 }, envelope => p.verifyPresentation(config, envelope));
    assert.equal(repeat.indexHash, page.indexHash);
    const target = new CredentialStore(join(dir, 'target.sqlite'));
    target.db.prepare('UPDATE issuer SET secret=?').run(store.secret); target.db.prepare('UPDATE credential_protocol SET config=?').run(JSON.stringify(config)); target.close();
    assert.deepEqual(await restorePublicHistory(join(dir, 'target.sqlite'), [source], readerConfig), { posts: 23 });
    const restored = new CredentialStore(join(dir, 'target.sqlite')); assert.deepEqual(restored.publicPosts(), store.publicPosts()); restored.close();
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); store.close(); }
});
test('employer names are published only for employers already shown on accepted posts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bbs-disclose-')), store = new CredentialStore(join(dir, 'store.sqlite'));
  const config = store.config, epoch = p.epochAt(), pending = p.newRequest(config, epoch);
  const issued = store.enroll('synthetic', pending.request, await p.seal(config, p.recoverySecret(), { pending }), [1, 2, 4, 8, 0]);
  const credential = p.finish(config, pending, issued.response), thread = randomBytes(16).toString('hex');
  const post = tags => p.present(config, credential, { epoch, board: 'agi', thread, text: 'Tagged', idMode: 'thread', idContext: '0', nonce: randomBytes(32).toString('hex'), tags });
  store.accept(post([[2, 1], [4, 4]]));
  assert.deepEqual(store.disclosedEmployers(), []);
  store.accept(post([[3, 2]])); store.accept(post([[3, 2]]));
  assert.deepEqual(store.disclosedEmployers(), [2]);
  store.close();
});
