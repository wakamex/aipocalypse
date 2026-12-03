import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Barretenberg, BackendType, UltraHonkVerifierBackend } from '@aztec/bb.js';

export const verifierTarget = 'noir-recursive';
export const bbVersion = JSON.parse(readFileSync(new URL('../node_modules/@aztec/bb.js/package.json', import.meta.url))).version;
export const circuitHash = circuit => createHash('sha256').update(circuit).digest('hex');

export function decodeArtifact(artifact, circuit) {
  if (artifact.format !== 'aipocalypse-verifier-v1' || artifact.circuitSha256 !== circuitHash(circuit) || artifact.bbVersion !== bbVersion || artifact.verifierTarget !== verifierTarget) {
    throw new Error('Missing or stale verifier artifact. Run npm run build and deploy the matching verifier-data directory.');
  }
  for (const [name, length] of [['g1', 128], ['g2', 256], ['verificationKey', null]]) {
    const value = artifact[name];
    if (typeof value !== 'string' || !/^(?:[0-9a-f]{2})+$/.test(value) || (length && value.length !== length)) throw new Error('Invalid verifier artifact: ' + name);
  }
  return Object.fromEntries(['g1', 'g2', 'verificationKey'].map(name => [name, Buffer.from(artifact[name], 'hex')]));
}

export function loadArtifact(circuit) {
  return decodeArtifact(JSON.parse(readFileSync(new URL('../verifier-data/artifact.json', import.meta.url))), circuit);
}

export async function createVerifier(artifact) {
  const api = await Barretenberg.new({ backend: BackendType.Wasm, threads: 1, skipSrsInit: true });
  try {
    await api.srsInitSrs({ pointsBuf: artifact.g1, numPoints: 1, g2Point: artifact.g2 });
    return { api, backend: new UltraHonkVerifierBackend(api), verificationKey: artifact.verificationKey };
  } catch (error) { await api.destroy(); throw error; }
}
