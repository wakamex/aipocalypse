// Offline restore only. Fence the previous writer separately before starting any
// replacement. Configuration contains public dataSources and manifestPublicKey.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readRecovery, restorePublic } from './public-recovery.mjs';
import { BarretenbergSync, BackendType } from '@aztec/bb.js';
import { makeHash, tree } from '../protocol/shared.mjs';

const [configFile, destination] = process.argv.slice(2);
if (!configFile || !destination) throw Error('Usage: node archive/restore.mjs public-site.json fresh-database.sqlite');
const config = JSON.parse(readFileSync(configFile, 'utf8'));
assert(config.manifestPublicKey && config.dataSources.length === 2);
for (const source of config.dataSources) assert.equal(new URL(source).protocol, 'https:');
const attempts = await Promise.allSettled(config.dataSources.map(source => readRecovery(source, config.manifestPublicKey)));
const candidates = attempts.filter(result => result.status === 'fulfilled').map(result => result.value).sort((a, b) => a.manifest.generation - b.manifest.generation);
assert(candidates.length > 0, 'No authenticated public recovery copy available');
const selected = candidates.at(-1);
for (const older of candidates.slice(0, -1)) {
  if (older.manifest.generation === selected.manifest.generation) {
    for (const name of ['snapshot', 'posts', 'archive']) assert.equal(older.manifest[name].sha256, selected.manifest[name].sha256, 'Conflicting equal-generation copies');
  } else {
    const posts = new Map(selected.archive.posts.map(post => [post.id, post]));
    for (const post of older.archive.posts) assert.deepEqual(posts.get(post.id), post, 'Newer copy loses or changes earlier posts');
  }
}
const api = await BarretenbergSync.new({ backend: BackendType.Wasm, skipSrsInit: true });
try { assert.equal(tree(selected.snapshot.members, makeHash(api)).root, selected.snapshot.root, 'Membership root mismatch'); }
finally { api.destroy(); }
const result = restorePublic(selected, destination);
console.log(JSON.stringify({ ...result, sourcesAvailable: candidates.length, sourcesUnavailable: attempts.length - candidates.length, writerStarted: false, warning: candidates.length < 2 ? 'Only one provider was available; newer data may exist on the other provider' : null }));
