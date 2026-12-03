import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { Store, CREDENTIAL_MS } from '../server/public-store.mjs';
import { PublicSync } from '../server/public-sync.mjs';
import { publish } from '../server/publish.mjs';
import { verifyManifest } from '../archive/manifest-signature.mjs';
import { restorePublic } from '../archive/public-recovery.mjs';

test('90 days from enrollment; active callbacks cannot extend expiry; renewal updates claims; no account columns', () => {
  const store = new Store(':memory:');
  try {
    const now = 1000000000000, commitment = '11'.repeat(32);
    store.enroll(commitment, 3, now);
    store.enroll(commitment, 7, now + 1000);
    assert.deepEqual(store.members().map(row => ({ ...row })), [{ commitment, claims: 3, expiresAt: now + CREDENTIAL_MS }]);
    assert(!store.expire(now + CREDENTIAL_MS - 1));
    assert(store.expire(now + CREDENTIAL_MS));
    assert.deepEqual(store.members(), []);
    store.enroll(commitment, 4, now + CREDENTIAL_MS);
    assert.equal(store.members()[0].claims, 4);
    assert.equal(store.members()[0].expiresAt, now + 2 * CREDENTIAL_MS);
    assert.deepEqual(store.db.prepare('PRAGMA table_info(members)').all().map(r => r.name), ['commitment', 'claims', 'expiresAt']);
  } finally { store.close(); }
});

test('background sync coalesces commits, retries failure and reconstructs pending work on restart', async () => {
  let generation = 0, release, fail = false, writes = [];
  const sync = new PublicSync({ generation: () => generation, publish: async () => { const captured = generation; if (release) await release.promise; if (fail) throw Error('provider down'); writes.push(captured); }, retryMs: 100000 });
  try {
    await sync.flush();
    release = {}; release.promise = new Promise(resolve => { release.resolve = resolve; });
    generation++; const pending = sync.flush();
    generation++;
    assert.equal(sync.status().pending, true);
    const unblock = release.resolve; release = null; unblock(); await pending;
    assert.deepEqual(writes, [0, 1, 2]);
    fail = true; generation++; await assert.rejects(sync.flush()); assert(sync.status().error);
    fail = false; await sync.flush(); assert(!sync.status().pending);
    const restarted = new PublicSync({ generation: () => generation, publish: async () => writes.push(generation) });
    await restarted.flush(); restarted.close(); assert.equal(writes.at(-1), 3);
  } finally { sync.close(); }
});

test('signed public snapshot restores full public database and rejects modified manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aip-public-state-'));
  const store = new Store(join(dir, 'source.sqlite'));
  try {
    store.enroll('11'.repeat(32), 49);
    store.addPost({ text: 'public', disclosed: 0, tripcode: null, nullifier: 'n', root: 'r', proof: 'p', publicInputs: [] });
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const key = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
    const manifest = publish(dir, { members: store.members(), root: 'r', posts: store.posts(), archive: { posts: store.archive() }, authMode: 'demo', generation: store.generation }, privateKey.export({ format: 'pem', type: 'pkcs8' }));
    verifyManifest(manifest, key);
    assert.throws(() => verifyManifest({ ...manifest, generation: 99 }, key));
    const data = { manifest };
    for (const name of ['snapshot', 'posts', 'archive']) data[name] = JSON.parse(readFileSync(join(dir, manifest[name].path)));
    restorePublic(data, join(dir, 'restored.sqlite'));
    const restored = new Store(join(dir, 'restored.sqlite'));
    try { assert.deepEqual(restored.members(), store.members()); assert.deepEqual(restored.archive(), store.archive()); assert.equal(restored.generation, store.generation); }
    finally { restored.close(); }
    assert.throws(() => restorePublic(data, join(dir, 'restored.sqlite')), /fresh database/);
  } finally { store.close(); rmSync(dir, { recursive: true }); }
});
