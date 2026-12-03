import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Store } from '../server/public-store.mjs';
import { verifyManifest } from './manifest-signature.mjs';
import { validBoard, postBoard } from '../protocol/boards.mjs';
import { CLAIM_MASK } from '../protocol/claims.mjs';

export async function readRecovery(source, publicKey) {
  const get = async path => {
    const response = await fetch(new URL(path, source), { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error(`Public recovery HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const manifest = JSON.parse(await get('manifest.json'));
  verifyManifest(manifest, publicKey);
  assert.equal(manifest.version, 1); assert(Number.isSafeInteger(manifest.generation) && manifest.generation >= 0);
  const data = { manifest };
  for (const name of ['snapshot', 'posts', 'archive']) {
    const ref = manifest[name];
    assert(/^[0-9a-f]{64}$/.test(ref?.sha256) && ref.path === `objects/${ref.sha256}.json`);
    const raw = await get(ref.path);
    assert.equal(createHash('sha256').update(raw).digest('hex'), ref.sha256);
    data[name] = JSON.parse(raw);
  }
  return data;
}

export function restorePublic(data, destination) {
  assert(!existsSync(destination), 'Restore requires a fresh database path');
  const members = data.snapshot.members, archive = data.archive.posts;
  for (const row of members) {
    assert.deepEqual(Object.keys(row).sort(), ['claims', 'commitment', 'expiresAt']);
    assert(/^[0-9a-f]{64}$/.test(row.commitment)); assert(Number.isInteger(row.claims) && row.claims >= 0 && row.claims <= CLAIM_MASK);
    assert(Number.isSafeInteger(row.expiresAt) && row.expiresAt > 0);
  }
  for (const row of archive) {
    assert.deepEqual(Object.keys(row).filter(key => !['threadId', 'board'].includes(key)).sort(), ['created', 'disclosed', 'id', 'inputs', 'nullifier', 'proof', 'root', 'text', 'tripcode']);
    assert(row.board == null || validBoard(row.board), 'Invalid board');
    assert(Number.isSafeInteger(row.id) && row.id > 0);
  }
  const roots = new Set(archive.filter(row => row.threadId == null).map(row => row.id));
  for (const row of archive) if (row.threadId != null) {
    assert(Number.isSafeInteger(row.threadId) && row.threadId < row.id && roots.has(row.threadId), 'Invalid reply destination');
    assert.equal(postBoard(row), postBoard(archive.find(p => p.id === row.threadId)), 'Reply board mismatch');
  }
  const publicPosts = archive.map(({ id, text, disclosed, tripcode, created, threadId, board }) => ({ id, text, disclosed, tripcode, created, ...(threadId !== undefined && { threadId }), ...(board !== undefined && { board }) })).sort((a, b) => b.id - a.id);
  assert.deepEqual(publicPosts, data.posts, 'Public views disagree');
  const store = new Store(destination);
  try {
    store.db.exec('BEGIN IMMEDIATE');
    for (const m of members) store.db.prepare('INSERT INTO members VALUES (?,?,?)').run(m.commitment, m.claims, m.expiresAt);
    for (const p of archive) store.db.prepare('INSERT INTO posts (id,text,disclosed,tripcode,nullifier,root,proof,inputs,created,threadId,board) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(p.id, p.text, p.disclosed, p.tripcode, p.nullifier, p.root, p.proof, p.inputs, p.created, p.threadId ?? null, p.board ?? null);
    store.db.prepare('UPDATE public_state SET generation=?').run(data.manifest.generation);
    store.db.exec('COMMIT');
    assert.equal(store.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    return { generation: store.generation, members: store.members().length, posts: store.posts().length };
  } catch (error) { if (store.db.isTransaction) store.db.exec('ROLLBACK'); throw error; }
  finally { store.close(); }
}
