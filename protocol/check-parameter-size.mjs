import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { provingParameters } from './proving-parameters.mjs';
import { bbVersion, circuitHash, verifierTarget } from './verifier.mjs';

export async function checkParameterSize(api, circuitBytes) {
  assert.equal(bbVersion, provingParameters.bbVersion, 'Backend changed: review setup sizing before building');
  assert.equal(verifierTarget, 'noir-recursive', 'Proving settings changed: review setup sizing');
  assert.equal(circuitHash(circuitBytes), provingParameters.circuitSha256, 'Circuit changed: review setup sizing and update proving-parameters.mjs');
  const stats = await api.circuitStats({
    circuit: { name: 'direct_post', bytecode: gunzipSync(Buffer.from(JSON.parse(circuitBytes).bytecode, 'base64')), verificationKey: new Uint8Array() },
    includeGatesPerOpcode: false,
    settings: { ipaAccumulation: false, oracleHashType: 'poseidon2', disableZk: false, optimizedSolidityVerifier: false },
  });
  assert.equal(stats.numGates, provingParameters.numGates, 'Circuit gate count changed');
  assert.equal(stats.numGatesDyadic, provingParameters.numPoints, 'Setup must match the reviewed circuit domain');
  // UltraZK's SmallSubgroupIPA requires at least 512 BN254 points in this version.
  assert(provingParameters.numPoints >= 512);
  return { bbVersion, verifierTarget, circuitSha256: circuitHash(circuitBytes), ...stats, numPoints: provingParameters.numPoints, grumpkinPoints: 0 };
}
