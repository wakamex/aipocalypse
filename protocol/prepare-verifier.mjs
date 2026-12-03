// Trusted build step. Never derive the server's verification key from client input.
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Barretenberg, BackendType, UltraHonkBackend } from '@aztec/bb.js';
import { bbVersion, circuitHash, verifierTarget } from './verifier.mjs';
import { checkParameterSize } from './check-parameter-size.mjs';
import { provingParameters, g1Path, verificationKeyPath, verificationKeyBytes } from './proving-parameters.mjs';

const circuit = readFileSync('protocol/circuit/target/direct_post.json');
const api = await Barretenberg.new({ backend: BackendType.Wasm, threads: 1, skipSrsInit: true });
try {
  await checkParameterSize(api, circuit);
  const output = process.env.STATIC_OUTPUT_DIR || 'dist';
  const g1 = readFileSync(output + g1Path), g2 = readFileSync(`${output}/proving/g2`);
  assert.equal(circuitHash(g1), provingParameters.g1Sha256);
  await api.srsInitSrs({ pointsBuf: g1, numPoints: provingParameters.numPoints, g2Point: g2 });
  const verificationKey = await new UltraHonkBackend(JSON.parse(circuit).bytecode, api).getVerificationKey({ verifierTarget });
  assert.equal(verificationKey.length, verificationKeyBytes);
  assert.equal(circuitHash(verificationKey), provingParameters.verificationKeySha256);
  writeFileSync(output + verificationKeyPath, verificationKey);
  const artifact = { format: 'aipocalypse-verifier-v1', circuitSha256: circuitHash(circuit), bbVersion, verifierTarget, g1: g1.subarray(0, 64).toString('hex'), g2: g2.toString('hex'), verificationKey: Buffer.from(verificationKey).toString('hex') };
  mkdirSync('verifier-data', { recursive: true });
  writeFileSync('verifier-data/artifact.json.tmp', JSON.stringify(artifact) + '\n');
  renameSync('verifier-data/artifact.json.tmp', 'verifier-data/artifact.json');
  console.log('Trusted verifier artifact generated for circuit ' + artifact.circuitSha256);
} finally { await api.destroy(); }
