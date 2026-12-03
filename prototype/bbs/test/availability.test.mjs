import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as p from '../../../protocol/bbs.mjs';
import { CredentialStore, ARCHIVE_PAGE_SIZE, MAX_ENVELOPE_BYTES } from '../../../server/credential-store.mjs';
import { attributesForEmployerId } from '../../../protocol/tag-vocabulary.mjs';
import { boundedJSON, MAX_RESPONSE_BYTES } from '../bounded-json.mjs';

await p.initialize();
const now = 200 * p.EPOCH_MS + 1000;
async function fixture() {
  const path = join(mkdtempSync(join(tmpdir(), 'bbs-availability-')), 'state.sqlite');
  const store = new CredentialStore(path), pending = p.newRequest(store.config, p.epochAt(now));
  const vault = await p.seal(store.config, p.recoverySecret(), pending);
  const issued = store.enroll('alice', pending.request, vault, attributesForEmployerId(2), now);
  const credential = p.finish(store.config, pending, issued.response);
  const envelope = p.present(store.config, credential, { epoch: p.epochAt(now), board: 'agi', thread: '01'.repeat(16), text: 'Bounded history', idMode: 'thread', idContext: '0', nonce: '02'.repeat(32), tags: [] });
  return { store, path, envelope };
}
test('invalid proofs never enter a write transaction; a competing acceptance is rechecked', async () => {
  const { store, path, envelope } = await fixture();
  const other = new CredentialStore(path);
  try {
    const transaction = store.transaction.bind(store);
    store.transaction = () => { throw Error('Unexpected write transaction'); };
    assert.throws(() => store.accept({ ...envelope, proof: '00' }, now), /Invalid or expired/);
    let competing;
    store.transaction = operation => {
      competing = other.accept(envelope, now);
      return transaction(operation);
    };
    assert.deepEqual(store.accept(envelope, now), competing);
    assert.equal(store.archive().posts.length, 1);
    store.transaction = () => { throw Error('Retry acquired write lock'); };
    assert.deepEqual(store.accept(envelope, now + p.EPOCH_MS), competing);
    assert.throws(() => store.accept({ ...envelope, proof: '00' }, now), /nonce already used/);
  } finally { other.close(); store.close(); }
});
test('archive uses bounded keyset pages and refuses oversized stored rows', async () => {
  const { store, envelope } = await fixture();
  try {
    // Populate storage directly to isolate pagination from repeated proof generation.
    const insert = store.db.prepare('INSERT INTO bbs_posts(nonce,envelope,acceptedAt) VALUES (?,?,?)');
    for (let i = 0; i < 61; i++) insert.run(String(i), JSON.stringify(envelope), now);
    const ids = []; let cursor = 0;
    do {
      const page = store.archive(cursor);
      assert(page.posts.length <= ARCHIVE_PAGE_SIZE);
      assert(Buffer.byteLength(JSON.stringify(page)) < MAX_RESPONSE_BYTES);
      ids.push(...page.posts.map(row => row.id)); cursor = page.next;
    } while (cursor !== null);
    assert.deepEqual(ids, Array.from({ length: 61 }, (_, i) => i + 1));
    assert.deepEqual(store.archive(61).posts, []);
    for (const value of [-1, 0.5, NaN, Infinity, '0', Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => store.archive(value), /cursor/);
    insert.run('oversized', JSON.stringify('x'.repeat(MAX_ENVELOPE_BYTES)), now);
    assert.throws(() => store.archive(61), /Oversized archived/);
    assert.throws(() => store.accept({ ...envelope, proof: '00'.repeat(MAX_ENVELOPE_BYTES) }, now), /too large/);
  } finally { store.close(); }
});
test('browser JSON reader bounds announced and chunked bodies and cancels oversized streams', async () => {
  assert.deepEqual(await boundedJSON(new Response('{"ok":true}')), { ok: true });
  await assert.rejects(() => boundedJSON(new Response('{}', { headers: { 'content-length': String(MAX_RESPONSE_BYTES + 1) } })), /too large/);
  let cancelled = false;
  const body = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(65536)); }, cancel() { cancelled = true; } });
  await assert.rejects(() => boundedJSON(new Response(body)), /too large/);
  assert(cancelled);
});
