import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { discussionPage, discussionRoute, discussionUrl, PAGE_SIZE } from '../web/discussion.mjs';
import { postDigest, hex } from '../protocol/shared.mjs';
import { Store } from '../server/public-store.mjs';
import { restorePublic } from '../archive/public-recovery.mjs';
import { BOARDS } from '../protocol/boards.mjs';

test('global tagline is in the shared header and document title', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const tagline = "aipocalypse - speak up before it's too late";
  assert(html.includes(`<title>${tagline}</title>`));
  assert(html.includes(`<header><span class="eyebrow">${tagline}</span>`));
});

test('board navigation uses the selected order and AGI tagline', () => {
  assert.deepEqual(Object.keys(BOARDS), ['agi', 'mnm', 'puc', 'off']);
  assert.equal(BOARDS.agi.tagline, 'Pushing the frontier');
});

test('threads bump on replies, replies stay chronological, and every history page is reachable', () => {
  const roots = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, threadId: null }));
  const replies = Array.from({ length: 45 }, (_, i) => ({ id: 46 + i, threadId: 1 }));
  const posts = [...replies, ...roots].reverse();
  assert.equal(discussionPage(posts).items[0].post.id, 1);
  assert.equal(discussionPage(posts).items[0].replies.length, 45);
  assert.equal(discussionPage(posts).pages, 3);
  const allRoots = [1, 2, 3].flatMap(page => discussionPage(posts, null, page).items.map(item => item.post.id));
  assert.equal(new Set(allRoots).size, 45);
  const allReplies = [1, 2, 3].flatMap(page => discussionPage(posts, 1, page).items.map(item => item.id));
  assert.deepEqual(allReplies, replies.map(p => p.id));
  assert.equal(discussionPage(posts, 1).items.length, PAGE_SIZE);
  assert.equal(discussionPage(posts, 1, 999).page, 3);
  assert.equal(discussionPage(posts, 1, -1).page, 1);
  assert.equal(discussionPage(posts, 999).thread, undefined);
  assert.equal(discussionPage([]).pages, 1);
  assert.deepEqual(discussionRoute(discussionUrl(12, 3, 'agi')), { threadId: 12, page: 3, board: 'agi' });
  assert.deepEqual(discussionRoute('#thread=oops&page=-2'), { threadId: null, page: 1, board: null });
});

test('clean routes omit first page, preserve legacy links, and locate anchored replies', () => {
  assert.equal(discussionUrl(), '/');
  assert.equal(discussionUrl(null, 1, 'agi'), '/agi/');
  assert.equal(discussionUrl(11, 1, 'agi'), '/agi/11');
  assert.equal(discussionUrl(11, 2, 'agi'), '/agi/11?page=2');
  assert.equal(discussionUrl(11, 1, 'agi', 42), '/agi/11#p42');
  assert.deepEqual(discussionRoute('/agi/11#p42'), { threadId: 11, page: 1, board: 'agi', postId: 42 });
  assert.deepEqual(discussionRoute('/#thread=11&page=2'), { threadId: 11, page: 2, board: null });
  for (const path of ['/bogus/', '/agi/nope', '/agi/9007199254740993', '/assets/missing.js']) assert(discussionRoute(path).invalid);
  const posts = [{ id: 1, board: 'agi' }, ...Array.from({ length: 45 }, (_, i) => ({ id: i + 2, threadId: 1, board: 'agi' }))];
  assert.equal(discussionPage(posts, 1, 1, 'agi', 42).page, 3);
  assert.equal(discussionPage(posts, 1, 3, 'agi', 1).page, 1);
  assert.equal(discussionPage(posts, 1, 2, 'agi', 999).page, 2);
});

test('reply destinations are included in the post digest without changing old thread proofs', async () => {
  assert.equal(hex(await postDigest('same')), hex(await postDigest('same', null)));
  const values = await Promise.all([null, 1, 2].map(id => postDigest('same', id)));
  assert.equal(new Set(values.map(hex)).size, 3);
});

test('old databases migrate without losing posts; replies survive public recovery', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aip-discussion-'));
  const path = join(dir, 'old.sqlite');
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY, text TEXT NOT NULL, disclosed INTEGER NOT NULL, tripcode TEXT, nullifier TEXT UNIQUE NOT NULL, root TEXT NOT NULL, proof TEXT NOT NULL, inputs TEXT NOT NULL, created INTEGER NOT NULL);
    INSERT INTO posts VALUES (1,'old',0,NULL,'old','root','proof','[]',123)`);
  db.close();
  const store = new Store(path);
  try {
    assert.equal(store.post(1).threadId, undefined);
    assert.equal(store.post(1).text, 'old');
    assert.equal(store.generation, 2);
    const reply = { text: 'reply', disclosed: 0, tripcode: null, nullifier: 'reply', root: 'root', proof: 'proof', publicInputs: [], threadId: 1 };
    const id = store.addPost(reply);
    assert.equal(id, 2);
    assert.throws(() => store.addPost({ ...reply, threadId: 2, nullifier: 'nested' }), /Thread/);
    assert.throws(() => store.addPost({ ...reply, threadId: 999, nullifier: 'missing' }), /Thread/);
    const data = { manifest: { generation: store.generation }, snapshot: { members: [] }, posts: JSON.parse(JSON.stringify(store.posts())), archive: { posts: JSON.parse(JSON.stringify(store.archive())) } };
    const destination = join(dir, 'restored.sqlite');
    restorePublic(data, destination);
    const restored = new Store(destination);
    try { assert.deepEqual(restored.posts(), store.posts()); assert.deepEqual(restored.archive(), store.archive()); }
    finally { restored.close(); }
    const old = { ...data, posts: data.posts.filter(p => p.id === 1).map(({ threadId, ...p }) => p), archive: { posts: data.archive.posts.filter(p => p.id === 1).map(({ threadId, ...p }) => p) } };
    const legacyPath = join(dir, 'legacy-restored.sqlite');
    restorePublic(old, legacyPath);
    const legacyRestored = new Store(legacyPath);
    try { assert.deepEqual(JSON.parse(JSON.stringify(legacyRestored.archive())), old.archive.posts); }
    finally { legacyRestored.close(); }
    data.archive.posts[1].threadId = 999;
    assert.throws(() => restorePublic(data, join(dir, 'invalid.sqlite')), /Invalid reply/);
  } finally { store.close(); rmSync(dir, { recursive: true }); }
});

test('board filtering, board-bound hashes and same-board replies', async () => {
  const posts = [{ id: 1 }, { id: 2, board: 'agi' }, { id: 3, board: 'puc' }, { id: 4, board: 'agi', threadId: 2 }];
  assert.equal(discussionPage(posts).total, 3);
  assert.equal(discussionPage(posts, null, 1, 'off').items[0].post.id, 1);
  assert.equal(discussionPage(posts, null, 1, 'agi').items[0].post.id, 2);
  assert.equal(discussionPage(posts, null, 1, 'mnm').total, 0);
  assert.deepEqual(discussionRoute(discussionUrl(null, 2, 'agi')), { threadId: null, page: 2, board: 'agi' });
  const hashes = await Promise.all([null, 'off', 'agi', 'puc', 'mnm'].map(board => postDigest('same', null, board)));
  assert.equal(new Set(hashes.map(hex)).size, 5);
  const store = new Store(':memory:');
  try {
    const post = { text: 'board test', disclosed: 0, tripcode: null, nullifier: 'root', root: 'r', proof: '', publicInputs: [], board: 'agi' };
    const threadId = store.addPost(post);
    assert.throws(() => store.addPost({ ...post, nullifier: 'bad', threadId, board: 'off' }), /board/);
    const id = store.addPost({ ...post, nullifier: 'reply', threadId });
    assert.equal(store.post(id).board, 'agi');
    const dir = mkdtempSync(join(tmpdir(), 'aip-board-recovery-'));
    try {
      const data = JSON.parse(JSON.stringify({ manifest: { generation: store.generation }, snapshot: { members: [] }, posts: store.posts(), archive: { posts: store.archive() } }));
      const path = join(dir, 'restored.sqlite'); restorePublic(data, path);
      const restored = new Store(path);
      try { assert.deepEqual(restored.archive(), store.archive()); } finally { restored.close(); }
      data.archive.posts[1].board = 'off';
      assert.throws(() => restorePublic(data, join(dir, 'bad.sqlite')), /board mismatch/);
    } finally { rmSync(dir, { recursive: true }); }
  } finally { store.close(); }
});
