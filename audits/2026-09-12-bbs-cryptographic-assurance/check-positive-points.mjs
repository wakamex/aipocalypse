// Read-only validation of fixed published positive point encodings.
// Usage: node <this-file> <ark-bls12-381-0.4.0/src/curves/tests>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import * as dock from '@docknetwork/crypto-wasm-ts';

const C = dock.default || dock;
const directory = process.argv[2];
assert(directory, 'Pass the existing authoritative vector directory');
const cases = [
  ['g1', 48, C.BBSPlusPublicKeyG1, '8acaa1d512b4cf96f4740e4c9afc19ba4618d48fe251c452a19382395bcd0929'],
  ['g2', 96, C.BBSPlusPublicKeyG2, 'b75bc2e41289adda41e448e56a1ea39b11009a27b02e8676c8b86defedc05deb'],
];
await C.initializeWasm();
const results = [];
for (const [group, width, PublicKey, expectedHash] of cases) {
  const file = `${group}_compressed_valid_test_vectors.dat`;
  const bytes = readFileSync(join(directory, file));
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash, expectedHash, `${file}: unexpected vector contents`);
  assert.equal(bytes.length, width * 1000, `${file}: unexpected vector count`);
  let accepted = 0;
  let rejectedIdentity = 0;
  for (let index = 0; index < 1000; index++) {
    const point = new Uint8Array(bytes.subarray(index * width, (index + 1) * width));
    const valid = new PublicKey(point).isValid();
    // Arkworks specifies these as 0*G through 999*G. Its first valid group
    // element is identity, which the Dock public-key policy rejects.
    assert.equal(valid, index !== 0, `${file}: unexpected result at vector ${index}`);
    if (valid) accepted++;
    else rejectedIdentity++;
  }
  results.push({ file, sha256: hash, vectors: 1000, accepted_nonidentity: accepted, rejected_identity: rejectedIdentity, mismatches: 0 });
}
console.log(JSON.stringify({ checked_at: new Date().toISOString(), node: process.version, source_crate: 'ark-bls12-381 0.4.0', results }, null, 2));
