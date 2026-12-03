import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeArtifact } from '../verifier.mjs';

const circuit = readFileSync(new URL('../circuit/target/direct_post.json', import.meta.url));
const artifact = JSON.parse(readFileSync(new URL('../../verifier-data/artifact.json', import.meta.url)));

test('trusted build artifact matches the circuit, backend version and ZK mode', () => {
  const decoded = decodeArtifact(artifact, circuit);
  assert.equal(decoded.g1.length, 64);
  assert.equal(decoded.g2.length, 128);
  assert(decoded.verificationKey.length > 0);
  assert.throws(() => decodeArtifact(artifact, Buffer.concat([circuit, Buffer.from(' ')])), /stale/);
  for (const field of ['format', 'circuitSha256', 'bbVersion', 'verifierTarget']) {
    assert.throws(() => decodeArtifact({ ...artifact, [field]: 'incorrect' }, circuit), /stale/);
  }
});

test('malformed verification parameters fail closed', () => {
  for (const field of ['g1', 'g2', 'verificationKey']) {
    for (const value of ['', 'xyz', '0', null]) assert.throws(() => decodeArtifact({ ...artifact, [field]: value }, circuit), /Invalid/);
  }
  assert.throws(() => decodeArtifact({ ...artifact, g1: artifact.g1 + '00' }, circuit), /Invalid/);
});
