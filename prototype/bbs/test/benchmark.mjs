import { performance } from 'node:perf_hooks';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import * as p from '../../../protocol/bbs.mjs';
import { attributesForEmployerId } from '../../../protocol/tag-vocabulary.mjs';

const start = performance.now(); await p.initialize();
const initializationMs = performance.now() - start;
const secret = p.newIssuer(), config = p.configuration(secret), epoch = p.epochAt();
const attributes = attributesForEmployerId(2);
const post = { epoch, board: 'agi', thread: '01'.repeat(16), text: 'Synthetic timing sample', idMode: 'thread', idContext: '0', nonce: '02'.repeat(32), tags: [[3, attributes[1]]] };
const samples = { request: [], issuance: [], completion: [], presentation: [], verification: [] };
let pending, response, credential, envelope;
for (let iteration = 0; iteration < 13; iteration++) {
  const measure = (name, action) => {
    const start = performance.now(), result = action();
    if (iteration) samples[name].push(performance.now() - start);
    return result;
  };
  pending = measure('request', () => p.newRequest(config, epoch));
  response = measure('issuance', () => p.issue(secret, pending.request, attributes));
  credential = measure('completion', () => p.finish(config, pending, response));
  envelope = measure('presentation', () => p.present(config, credential, post));
  assert(measure('verification', () => p.verifyCurrent(config, envelope)));
}
const wasm = readFileSync(new URL('../../../protocol/zkryptium/pkg/aipocalypse_bbs_bg.wasm', import.meta.url));
const output = {
  runtime: process.version, initializationMs,
  method: 'One warmup and twelve complete real-WASM flows; one disclosed employer tag; Node on the development host; no network or storage timing.',
  medianMs: Object.fromEntries(Object.entries(samples).map(([name, values]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return [name, (sorted[5] + sorted[6]) / 2];
  })),
  bytes: { wasm: wasm.length, gzipWasm: gzipSync(wasm).length, commitment: pending.request.commitment.length / 2,
    signature: response.signature.length / 2, proof: envelope.proof.length / 2, pseudonym: envelope.pseudonym.length / 2,
    postEnvelopeJSON: Buffer.byteLength(JSON.stringify(envelope)) },
  samples,
};
mkdirSync('test-output', { recursive: true });
writeFileSync('test-output/bbs-benchmark.json', JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ ...output, samples: undefined }, null, 2));
