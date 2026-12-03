import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Barretenberg, BackendType, UltraHonkBackend } from '@aztec/bb.js';
import { checkParameterSize } from '../check-parameter-size.mjs';
import { provingParameters, parameterBytes, g1Path } from '../proving-parameters.mjs';
import { circuitHash } from '../verifier.mjs';

test('real backend confirms reviewed setup size; changed circuits fail the build guard', async () => {
  const api = await Barretenberg.new({ backend: BackendType.Wasm, threads: 1, skipSrsInit: true });
  try {
    const circuit = readFileSync('protocol/circuit/target/direct_post.json');
    const report = await checkParameterSize(api, circuit);
    assert.equal(report.numPoints, 32768);
    assert.equal(report.grumpkinPoints, 0);
    assert.equal(parameterBytes, 2100960);
    assert.equal(circuitHash(readFileSync('dist' + g1Path)), provingParameters.g1Sha256);
    await assert.rejects(checkParameterSize(api, Buffer.concat([circuit, Buffer.from(' ')])), /Circuit changed/);
  } finally { await api.destroy(); }
});

test('one point below the calculated size is rejected by the real verifier-key generator', async () => {
  const api = await Barretenberg.new({ backend: BackendType.Wasm, threads: 1, skipSrsInit: true });
  try {
    await api.srsInitSrs({ pointsBuf: readFileSync('dist' + g1Path).subarray(0, -64), numPoints: 32767, g2Point: readFileSync('dist/proving/g2') });
    const circuit = JSON.parse(readFileSync('protocol/circuit/target/direct_post.json'));
    await assert.rejects(new UltraHonkBackend(circuit.bytecode, api).getVerificationKey({ verifierTarget: 'noir-recursive' }), /32767 vs 32768/);
  } finally { await api.destroy(); }
});
