import test from 'node:test';
import assert from 'node:assert/strict';
import { BarretenbergSync, BackendType } from '@aztec/bb.js';
import { makeHash, tree, hex, bytes, CAPACITY, DEPTH } from '../shared.mjs';

// Original full-tree implementation is the independent equivalence oracle.
function reference(members, hash) {
  const empty = hash([0]);
  const levels = [Array.from({ length: CAPACITY }, (_, i) => {
    if (!members[i]) return empty;
    const claims = new Uint8Array(4);
    new DataView(claims.buffer).setUint32(0, members[i].claims, true);
    return hash([1], bytes(members[i].commitment), claims);
  })];
  for (let depth = 0; depth < DEPTH; depth++) {
    const level = levels[depth], next = [];
    for (let i = 0; i < level.length; i += 2) next.push(hash([2], level[i], level[i + 1]));
    levels.push(next);
  }
  return { root: hex(levels[DEPTH][0]), path: index => levels.slice(0, DEPTH).map((level, depth) => Array.from(level[(index >> depth) ^ 1])) };
}

test('empty-subtree reuse preserves every path across occupancies, claims and membership changes', async () => {
  const api = await BarretenbergSync.new({ backend: BackendType.Wasm, skipSrsInit: true });
  try {
    const hash = makeHash(api);
    const member = i => ({ commitment: (i + 1).toString(16).padStart(64, '0'), claims: i % 256 });
    const cases = [0, 1, 2, 3, 17, 511, 512, 513, 1023, 1024].map(count => Array.from({ length: count }, (_, i) => member(i)));
    const scattered = Array(CAPACITY); for (const i of [0, 16, 511, 777, 1023]) scattered[i] = member(i);
    cases.push(scattered, cases[4].slice(1), [...cases[4]].reverse(), cases[4].map(row => ({ ...row, claims: 0x40000100 })));
    for (const members of cases) {
      const expected = reference(members, hash), actual = tree(members, hash);
      assert.equal(actual.root, expected.root);
      for (let i = 0; i < CAPACITY; i++) assert.deepEqual(actual.path(i), expected.path(i));
    }
    let calls = 0;
    tree([member(0), member(1)], (...parts) => { calls++; return hash(...parts); });
    assert.equal(calls, 23);
    assert.throws(() => tree(Array(CAPACITY + 1), hash), /full/);
  } finally { api.destroy(); }
});
