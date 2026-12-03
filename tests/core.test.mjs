import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store } from '../server/public-store.mjs';
import { challenge, authorizationUrl, transaction } from '../server/oauth.mjs';
import { encryptBackup, decryptBackup } from '../web/recovery.mjs';
import { BarretenbergSync, BackendType } from '@aztec/bb.js';
import { hex, makeHash, scalarBytes, tree, validateIdentity, newSecret } from '../protocol/shared.mjs';
import { publish } from '../server/publish.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

test('publication uses immutable hashed objects and a complete manifest', () => {
  const directory = mkdtempSync(join(tmpdir(), 'aip-public-test-'));
  try {
    const state = { members: [{ commitment: 'public commitment', claims: 3 }], root: 'root', posts: [{ text: 'hello' }], archive: { posts: [] }, authMode: 'demo' };
    const first = publish(directory, state);
    for (const name of ['snapshot', 'posts', 'archive']) {
      const data = readFileSync(join(directory, first[name].path));
      assert.equal(createHash('sha256').update(data).digest('hex'), first[name].sha256);
    }
    const second = publish(directory, { ...state, posts: [{ text: 'new generation' }] });
    assert.equal(first.snapshot.path, second.snapshot.path);
    assert.notEqual(first.posts.path, second.posts.path);
    assert.equal(JSON.parse(readFileSync(join(directory, first.posts.path)))[0].text, 'hello');
    assert.deepEqual(JSON.parse(readFileSync(join(directory, 'manifest.json'))), second);
  } finally { rmSync(directory, { recursive: true }); }
});

test('PKCE S256 matches RFC 7636 Appendix B and X authorize contract', () => {
  assert.equal(challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const tx = transaction('00'.repeat(32)), url = new URL(authorizationUrl(tx, 'test-client', 'https://example.com/auth/callback'));
  assert.equal(url.origin + url.pathname, 'https://x.com/i/oauth2/authorize');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.com/auth/callback');
  assert.equal(url.searchParams.get('scope'), 'tweet.read users.read');
  assert(!url.href.includes(tx.verifier));
  assert.notEqual(transaction('00'.repeat(32)).state, tx.state);
});

test('SQLite enforces unique commitments and atomic unique submission markers', () => {
  const store = new Store(':memory:');
  try {
    store.enroll('a', 3); store.enroll('a', 3);
    assert.equal(store.members().length, 1);
    store.enroll('b', 5);
    assert.equal(store.members().length, 2);
    const post = { text: 'hello', disclosed: 0, tripcode: null, nullifier: 'n', root: 'r', proof: 'p', publicInputs: [] };
    store.addPost(post);
    assert.throws(() => store.addPost(post));
    assert.equal(store.posts().length, 1);
    assert(!JSON.stringify(store.archive()).includes('alice'));
  } finally { store.close(); }
});

test('encrypted backup round trip, wrong password, and tamper rejection', async () => {
  const data = { version: 1, secret: 'public fixture' }, password = 'public test password';
  const backup = await encryptBackup(data, password);
  assert(!JSON.stringify(backup).includes(data.secret));
  assert.deepEqual(await decryptBackup(backup, password), data);
  await assert.rejects(decryptBackup(backup, 'a different password'));
  await assert.rejects(decryptBackup({ ...backup, ciphertext: 'AA' + backup.ciphertext.slice(2) }, password));
});

test('real Poseidon membership tree and canonical identity validation', async () => {
  const api = await BarretenbergSync.new({ backend: BackendType.Wasm, skipSrsInit: true });
  try {
    const hash = makeHash(api), secret = newSecret(), commitment = hex(hash([6], scalarBytes(secret)));
    const identity = { version: 1, secret, commitment };
    assert.equal(validateIdentity(identity, hash), identity);
    assert.throws(() => validateIdentity({ ...identity, secret: '0' }, hash));
    const membership = tree([{ commitment, claims: 3 }], hash);
    assert.equal(membership.path(0).length, 10);
    assert.notEqual(tree([{ commitment, claims: 1 }], hash).root, membership.root);
    assert.notEqual(tree([], hash).root, membership.root);
  } finally { api.destroy(); }
});
