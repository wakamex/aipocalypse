import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Noir } from '@noir-lang/noir_js';
import { Barretenberg, BarretenbergSync, BackendType, UltraHonkBackend, UltraHonkVerifierBackend } from '@aztec/bb.js';
import { makeHash, tree, hex, scalarBytes, packed, bytes, claimBytes } from '../shared.mjs';
import { g1Path } from '../proving-parameters.mjs';
import { EMPLOYERS } from '../claims.mjs';

test('real circuit and verifier bind the highest employer bit and reject unearned tags', async () => {
  const sync = await BarretenbergSync.new({ backend: BackendType.Wasm, skipSrsInit: true });
  const api = await Barretenberg.new({ backend: BackendType.Wasm, threads: 1, skipSrsInit: true });
  try {
    const employer = EMPLOYERS.find(e => e.bit === 1073741824);
    const claims = employer.bit | employer.parent | employer.domains;
    assert(claims > 2 ** 30);
    assert.deepEqual([...claimBytes(claims)], [4, 1, 0, 64]);
    const hash = makeHash(sync), commitment = hex(hash([6], scalarBytes('123')));
    const snapshot = tree([{ commitment, claims }], hash);
    const circuit = JSON.parse(readFileSync('protocol/circuit/target/direct_post.json'));
    const noir = new Noir(circuit);
    const input = { root_packed: packed(bytes(snapshot.root)), scope_packed: ['1','0'], post_hash_packed: ['2','0'], disclosed: employer.bit | 4, show_tripcode: false, scalar: '123', claims, index: 0, siblings: snapshot.path(0), trip_secret: Array(32).fill(0) };
    const { witness } = await noir.execute(input);
    await assert.rejects(noir.execute({ ...input, disclosed: 2 }));
    await assert.rejects(noir.execute({ ...input, claims: claims & 255 }));
    await api.srsInitSrs({ pointsBuf: readFileSync('dist' + g1Path), numPoints: 32768, g2Point: readFileSync('dist/proving/g2') });
    const backend = new UltraHonkBackend(circuit.bytecode, api);
    const proof = await backend.generateProof(witness, { verifierTarget: 'noir-recursive' });
    const verificationKey = await backend.getVerificationKey({ verifierTarget: 'noir-recursive' });
    assert(await new UltraHonkVerifierBackend(api).verifyProof({ ...proof, verificationKey }, { verifierTarget: 'noir-recursive' }));
    assert.equal(BigInt(proof.publicInputs[6]), BigInt(input.disclosed));
  } finally { sync.destroy(); await api.destroy(); }
});
