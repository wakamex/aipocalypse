import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { fork } from 'node:child_process';
import * as p from '../../../protocol/bbs.mjs';
import { CredentialStore } from '../../../server/credential-store.mjs';
import { serve } from '../serve.mjs';
import { attributesForEmployerId } from '../../../protocol/tag-vocabulary.mjs';

await p.initialize();
test('dev server rejects unprotected in-workspace database paths before opening them', async () => {
  await assert.rejects(() => serve({ dbPath: resolve('unsafe-prototype.db') }), /under private/);
});
const attrs = attributesForEmployerId(2);
const now = 200 * p.EPOCH_MS + 1000;
const fixture = () => {
  const secret = p.newIssuer(), config = p.configuration(secret), pending = p.newRequest(config, p.epochAt(now));
  const response = p.issue(secret, pending.request, attrs), credential = p.finish(config, pending, response);
  const post = { epoch: p.epochAt(now), board: 'agi', thread: '01'.repeat(16), text: 'Synthetic post', idMode: 'thread', idContext: '0', nonce: '02'.repeat(32), tags: [[2, attrs[0]], [4, attrs[2]]] };
  return { secret, config, pending, response, credential, post };
};
test('BBS presentation binds post, tags, issuer, nonce, epoch and posting ID', () => {
  const f = fixture(), envelope = p.present(f.config, f.credential, f.post);
  assert(p.verifyCurrent(f.config, envelope, now));
  for (const change of [x => x.post.text += ' changed', x => x.post.board = 'off', x => x.post.thread = '03'.repeat(16), x => x.post.nonce = '04'.repeat(32), x => x.post.idContext = '1', x => x.post.tags[0][1] = 'Other', x => x.post.epoch++, x => x.pseudonym = '00'.repeat(48)]) {
    const changed = structuredClone(envelope); change(changed); assert.equal(p.verifyPresentation(f.config, changed), false);
  }
  assert.equal(p.verifyPresentation(p.configuration(p.newIssuer()), envelope), false);
  assert.equal(p.verifyCurrent(f.config, envelope, now + p.EPOCH_MS), false);
  assert(p.verifyPresentation(f.config, envelope), 'archive remains mathematically verifiable after expiry');
  assert.notEqual(p.present(f.config, f.credential, f.post).proof, envelope.proof);
  for (const tags of [[], [[2, attrs[0]]], [[4, attrs[2]]], [[3, attrs[1]]], [[2, attrs[0]], [4, attrs[2]], [5, attrs[3]]]]) assert(p.verifyCurrent(f.config, p.present(f.config, f.credential, { ...f.post, tags }), now));
  assert.throws(() => p.present(f.config, f.credential, { ...f.post, tags: [[2, attrs[0]], [3, attrs[1]]] }));
  assert.throws(() => p.present(f.config, f.credential, { ...f.post, tags: [[3, attrs[1]], [4, attrs[2]]] }));
  assert.equal(p.verifyPresentation(f.config, p.present(f.config, f.credential, { ...f.post, tags: [[3, 32]] })), false);
  const other = fixture().credential;
  assert.equal(p.verifyPresentation(f.config, p.present(f.config, other, f.post)), false);
});
test('blind request verifies possession; only browser can finish and validate issuance', () => {
  const f = fixture(), another = p.newRequest(f.config, f.post.epoch);
  p.validateRequest(f.config, f.pending.request);
  p.validateRequest(f.config, another.request);
  assert.throws(() => p.finish(f.config, another, f.response));
  assert.throws(() => p.finish(f.config, f.pending, { ...f.response, attributes: ['other', ...attrs.slice(1)] }));
  assert.throws(() => p.validateRequest(f.config, { ...f.pending.request, secret: f.pending.secret }));
});
test('encrypted recovery preserves thread, rolled and saved IDs; renewal reuses holder secret', async () => {
  const f = fixture(), unlock = p.recoverySecret();
  const vault = await p.seal(f.config, unlock, f.pending);
  const restored = p.finish(f.config, await p.open(f.config, unlock, vault), f.response);
  for (const post of [f.post, { ...f.post, idContext: '2' }, { ...f.post, idMode: 'saved', idContext: '1' }]) {
    assert.equal(p.present(f.config, f.credential, post).pseudonym, p.present(f.config, restored, post).pseudonym);
  }
  const next = p.newRequest(f.config, f.post.epoch + 1, f.pending.secret);
  const renewed = p.finish(f.config, next, p.issue(f.secret, next.request, attrs, f.config.serviceId, f.response.issuerEntropy));
  assert.equal(p.present(f.config, renewed, { ...f.post, epoch: next.request.epoch }).pseudonym, p.present(f.config, f.credential, f.post).pseudonym);
  await assert.rejects(() => p.open(f.config, p.recoverySecret(), vault));
  await assert.rejects(() => p.open(f.config, unlock, { ...vault, ciphertext: (vault.ciphertext.startsWith('00') ? '01' : '00') + vault.ciphertext.slice(2) }));
});
test('SQLite restart retains exact issuance, private vault and idempotent post acceptance', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'aip-bbs-store-')), 'state.sqlite');
  let store = new CredentialStore(path);
  const config = store.config, pending = p.newRequest(config, p.epochAt(now)), unlock = p.recoverySecret(), vault = await p.seal(config, unlock, pending);
  const issued = store.enroll('alice', pending.request, vault, attrs, now);
  assert.deepEqual(store.enroll('alice', pending.request, vault, attrs, now), issued);
  assert.throws(() => store.enroll('alice', p.newRequest(config, p.epochAt(now)).request, vault, attrs, now), /Already enrolled/);
  assert.throws(() => store.enroll('alice', pending.request, vault, attrs, now + p.EPOCH_MS), /Epoch changed/);
  const credential = p.finish(config, pending, issued.response), envelope = p.present(config, credential, fixture().post);
  const accepted = store.accept(envelope, now); store.close(); store = new CredentialStore(path);
  assert.deepEqual(store.config, config); assert.deepEqual(store.recover('alice', p.epochAt(now)), issued);
  assert.deepEqual(store.accept(envelope, now + p.EPOCH_MS), accepted, 'accepted retry remains acknowledged after epoch boundary');
  assert.throws(() => store.accept({ ...envelope, proof: '00' }, now), /nonce already used/);
  const archive = JSON.stringify(store.archive());
  for (const privateValue of ['alice', unlock, pending.secret, pending.blinding, pending.request.commitment, vault.ciphertext, store.secret]) assert(!archive.includes(privateValue));
  assert(!readFileSync(path).includes(Buffer.from(pending.secret)), 'holder secret absent from server DB');
  assert(!readFileSync(path).includes(Buffer.from(unlock)), 'recovery secret absent from server DB');
  store.close();
});
test('independent SQLite connections cannot issue two different credentials for one account/epoch', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'aip-bbs-race-')), 'state.sqlite');
  const store = new CredentialStore(path), config = store.config; store.close();
  const attempts = await Promise.all([0, 1].map(async () => {
    const pending = p.newRequest(config, p.epochAt(now));
    return { path, now, request: pending.request, vault: await p.seal(config, p.recoverySecret(), pending), attrs };
  }));
  const results = await Promise.all(attempts.map(workerData => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./race-worker.mjs', import.meta.url), { workerData });
    worker.on('message', resolve); worker.on('error', reject);
  })));
  assert.equal(results.filter(x => x.ok).length, 1);
  assert.match(results.find(x => !x.ok).error, /Already enrolled/);
});
test('acknowledged issuance survives abrupt issuer process termination', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'aip-bbs-crash-')), 'state.sqlite');
  const original = new CredentialStore(path), config = original.config; original.close();
  const pending = p.newRequest(config, p.epochAt(now)), unlock = p.recoverySecret(), vault = await p.seal(config, unlock, pending);
  const child = fork(new URL('./crash-child.mjs', import.meta.url), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const exited = new Promise(resolve => child.once('exit', resolve));
  const committed = new Promise((resolve, reject) => { child.once('message', resolve); child.once('error', reject); child.once('exit', () => reject(Error('Issuer exited before acknowledgement'))); });
  try {
    child.send({ path, request: pending.request, vault, attrs, now });
    const issued = await committed; assert(issued.response);
    child.kill('SIGKILL'); await exited;
    const restored = new CredentialStore(path);
    try {
      assert.deepEqual(restored.config, config);
      assert.deepEqual(restored.recover('alice'), issued);
      assert.deepEqual(restored.enroll('alice', pending.request, vault, attrs, now), issued);
      assert.throws(() => restored.enroll('alice', p.newRequest(config, p.epochAt(now)).request, vault, attrs, now), /Already enrolled/);
      const recovered = p.finish(config, await p.open(config, unlock, issued.vault), issued.response);
      assert(p.verifyCurrent(config, p.present(config, recovered, fixture().post), now));
    } finally { restored.close(); }
  } finally { if (child.exitCode === null) child.kill('SIGKILL'); await exited; }
});
