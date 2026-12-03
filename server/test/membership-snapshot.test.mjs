import test from 'node:test';
import assert from 'node:assert/strict';
import { BarretenbergSync, BackendType } from '@aztec/bb.js';
import { Store, CREDENTIAL_MS } from '../public-store.mjs';
import { membershipSnapshot } from '../membership-snapshot.mjs';
import { makeHash, tree } from '../../protocol/shared.mjs';

test('membership snapshots reuse roots across posts and refresh from authoritative rows', async () => {
  const api = await BarretenbergSync.new({ backend: BackendType.Wasm, skipSrsInit: true });
  const store = new Store(':memory:');
  try {
    const hash = makeHash(api);
    let calls = 0, expirations = 0;
    const snapshot = membershipSnapshot(store, (...parts) => { calls++; return hash(...parts); }, () => expirations++);
    const check = () => {
      const result = snapshot();
      assert.deepEqual(result.members, store.members());
      assert.equal(result.root, tree(store.members(), hash).root);
      return result;
    };
    const empty = check(), emptyCalls = calls;
    assert.strictEqual(check(), empty);
    assert.equal(calls, emptyCalls);
    const commitment = '01'.repeat(32);
    store.enroll(commitment, 3);
    const enrolled = check(), enrolledCalls = calls;
    assert.notEqual(enrolled.root, empty.root);
    store.enroll(commitment, 3);
    assert.strictEqual(check(), enrolled);
    store.addPost({ text: 'synthetic', disclosed: 0, tripcode: null, nullifier: 'one', root: enrolled.root, proof: '', publicInputs: [] });
    assert.strictEqual(check(), enrolled);
    assert.equal(calls, enrolledCalls);
    // Direct database changes are detected too, without invalidation hooks.
    store.db.prepare('UPDATE members SET claims=5').run();
    const changed = check();
    assert.notEqual(changed.root, enrolled.root);
    store.db.prepare('UPDATE members SET expiresAt=?').run(Date.now() + CREDENTIAL_MS * 2);
    const extended = check();
    assert.notStrictEqual(extended, changed);
    assert.equal(extended.root, changed.root);
    store.db.prepare('UPDATE members SET expiresAt=0').run();
    assert.equal(check().root, empty.root);
    assert.equal(expirations, 1);
    const expiredCalls = calls;
    check();
    assert.equal(calls, expiredCalls);
    store.enroll(commitment, 3);
    const renewed = check();
    const restarted = membershipSnapshot(store, hash, () => {});
    assert.deepEqual(restarted(), renewed);
  } finally { store.close(); api.destroy(); }
});
