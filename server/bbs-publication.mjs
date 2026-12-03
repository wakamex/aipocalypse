import { mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { signManifest } from '../archive/manifest-signature.mjs';
import { BOARDS } from '../protocol/boards.mjs';
import { discussionPage } from '../web/discussion.mjs';

export function publicReferences(manifest) {
  return [...new Map([...Object.values(manifest.boards).flat(), ...Object.values(manifest.threads).flatMap(t => t.pages)].map(ref => [ref.path, ref])).values()];
}
export function publishBBS(directory, store, { authMode, enrollmentPolicy, signingKey }) {
  mkdirSync(join(directory, 'objects'), { recursive: true });
  const posts = store.publicPosts();
  const object = value => {
    const bytes = JSON.stringify(value), sha256 = createHash('sha256').update(bytes).digest('hex');
    const path = `objects/${sha256}.json`, file = join(directory, path);
    if (!existsSync(file)) { writeFileSync(file + '.tmp', bytes); renameSync(file + '.tmp', file); }
    return { path, sha256 };
  };
  const page = view => ({ ...view, thread: view.thread ? { post: view.thread.post } : null, items: view.thread ? view.items : view.items.map(item => ({ post: item.post, replyCount: item.replies.length })) });
  let manifest = { version: 2, config: store.config, generation: store.generation, publishedAt: new Date().toISOString(), authMode, enrollmentPolicy, boards: {}, threads: {} };
  for (const board of [null, ...Object.keys(BOARDS)]) {
    const first = discussionPage(posts, null, 1, board), refs = [];
    for (let i = 1; i <= first.pages; i++) refs.push(object(page(discussionPage(posts, null, i, board))));
    manifest.boards[board || 'all'] = refs;
  }
  for (const root of posts.filter(p => p.threadId === null)) {
    const view = discussionPage(posts, root.id), refs = [];
    for (let i = 1; i <= view.pages; i++) refs.push(object(page(discussionPage(posts, root.id, i))));
    manifest.threads[root.id] = { board: root.board, posts: [root.id, ...posts.filter(p => p.threadId === root.id).map(p => p.id)], pages: refs };
  }
  if (signingKey) manifest = signManifest(manifest, signingKey);
  writeFileSync(join(directory, 'manifest.json.tmp'), JSON.stringify(manifest));
  renameSync(join(directory, 'manifest.json.tmp'), join(directory, 'manifest.json'));
  return manifest;
}
