import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import * as p from '../../protocol/bbs.mjs';
import { CredentialStore } from '../../server/credential-store.mjs';
import { IssuanceBackup } from '../../server/issuance-backup.mjs';

const root = new URL('../../', import.meta.url);
const build = JSON.parse(readFileSync(new URL('protocol/zkryptium/pkg/build.json', root)));
for (const [path, expected] of Object.entries(build.files)) {
  const actual = createHash('sha256').update(readFileSync(new URL(`protocol/zkryptium/${path}`, root))).digest('hex');
  assert.equal(actual, expected);
}
assert.equal(execFileSync('git', ['-C', new URL('protocol/zkryptium/vendor', root).pathname, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), build.revision);
console.log(JSON.stringify({ check: 'recorded source, lockfile, JavaScript and WASM hashes match loaded files', result: 'pass', revision: build.revision, files: build.files }));

await p.initialize();
const store = new CredentialStore(':memory:');
const now = 200 * p.EPOCH_MS + 1000, epoch = p.epochAt(now), attrs = [1, 2, 4, 8, 0];
const pending = p.newRequest(store.config, epoch), unlock = p.recoverySecret();
const vault = await p.seal(store.config, unlock, { pending });
const issued = store.enroll('synthetic-review-account', pending.request, vault, attrs, now);
assert.deepEqual(store.enroll('synthetic-review-account', pending.request, vault, attrs, now), issued);
const credential = p.finish(store.config, pending, issued.response);
const next = p.newRequest(store.config, epoch + 1, credential.secret);
const nextVault = await p.seal(store.config, unlock, { pending: next });
const renewed = store.enroll('synthetic-review-account', next.request, nextVault, attrs, now + p.EPOCH_MS);
assert.equal(renewed.response.issuerEntropy, issued.response.issuerEntropy);
const recovered = await p.open(store.config, unlock, store.recover('synthetic-review-account').vault);
const nextCredential = p.finish(store.config, recovered.pending, renewed.response);
const post = { epoch, board: 'agi', thread: '01'.repeat(16), text: 'Synthetic positive review check', idMode: 'saved', idContext: '1', nonce: '02'.repeat(32), tags: [[3, 2]] };
const first = p.present(store.config, credential, post);
const again = p.present(store.config, credential, post);
const later = p.present(store.config, nextCredential, { ...post, epoch: epoch + 1, nonce: '03'.repeat(32) });
assert(p.verifyPresentation(store.config, first));
assert(p.verifyPresentation(store.config, again));
assert(p.verifyPresentation(store.config, later));
assert.equal(first.pseudonym, again.pseudonym);
assert.equal(first.pseudonym, later.pseudonym);
assert.notEqual(first.proof, again.proof);
const accepted = store.accept(first, now);
assert.deepEqual(store.accept(first, now + p.EPOCH_MS), accepted);
console.log(JSON.stringify({ check: 'real WASM issuance, exact retry, encrypted recovery, stable renewal pseudonym, randomized presentations and accepted retry after expiry', result: 'pass' }));

const scratch = mkdtempSync(join(tmpdir(), 'integrated-bbs-positive-'));
const providers = [{ directory: join(scratch, 'one') }, { directory: join(scratch, 'two') }];
const backup = new IssuanceBackup({ providers, key: randomBytes(32), scratch: join(scratch, 'scratch'), local: true });
await backup.persist(store, 'synthetic-review-account', epoch);
await backup.persist(store, 'synthetic-review-account', epoch + 1);
const destination = join(scratch, 'restored.sqlite');
assert.equal((await backup.restore(destination, store.config, { oldWriterFenced: true })).issuances, 2);
const restored = new CredentialStore(destination);
assert.deepEqual(restored.recover('synthetic-review-account'), renewed);
assert.deepEqual(restored.recover('synthetic-review-account', epoch), issued);
restored.close(); store.close();
console.log(JSON.stringify({ check: 'two directory provider positive backup and restoration preserves both account epochs exactly', result: 'pass', scratch, node: process.version }));
