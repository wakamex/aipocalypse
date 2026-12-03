import { validBoard, postBoard } from '../protocol/boards.mjs';
export const PAGE_SIZE = 20;
export function discussionPage(posts, threadId = null, page = 1, board = null, postId = null) {
  const threads = new Map(posts.filter(p => p.threadId == null).map(post => [post.id, { post, replies: [], latest: post.id }]));
  for (const post of posts) if (post.threadId != null) {
    const thread = threads.get(post.threadId);
    if (thread) { thread.replies.push(post); thread.latest = Math.max(thread.latest, post.id); }
  }
  const thread = threads.get(threadId);
  const items = threadId === null ? [...threads.values()].filter(t => board === null || postBoard(t.post) === board).sort((a, b) => b.latest - a.latest)
    : thread ? thread.replies.sort((a, b) => a.id - b.id) : [];
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  if (thread && postId !== null) {
    const index = items.findIndex(p => p.id === postId);
    if (postId === thread.post.id) page = 1;
    else if (index >= 0) page = Math.floor(index / PAGE_SIZE) + 1;
  }
  page = Math.min(pages, Math.max(1, Number.isSafeInteger(page) ? page : 1));
  return { thread, items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: items.length, page, pages };
}
export function discussionUrl(threadId = null, page = 1, board = null, postId = null) {
  if (threadId !== null && !validBoard(board)) throw Error('A thread URL needs its board');
  const path = board === null ? '/' : `/${board}/${threadId ?? ''}`;
  return path + (page > 1 ? `?page=${page}` : '') + (postId !== null ? `#p${postId}` : '');
}
export function discussionRoute(input) {
  const url = new URL(input, 'https://aipocalypse.invalid/');
  const legacy = url.pathname === '/' && /^#(?:thread|board|page)=/.test(url.hash);
  const params = legacy ? new URLSearchParams(url.hash.slice(1)) : url.searchParams;
  const match = url.pathname.match(/^\/([^/]+)(?:\/([1-9][0-9]*))?\/?$/);
  if (!legacy && url.pathname !== '/' && (!match || !validBoard(match[1]) || (match[2] && !Number.isSafeInteger(Number(match[2]))))) return { threadId: null, page: 1, board: null, invalid: true };
  const id = Number(legacy ? params.get('thread') : match?.[2]), page = Number(params.get('page'));
  const board = legacy ? params.get('board') : match?.[1];
  const postId = /^#p[1-9][0-9]*$/.test(url.hash) ? Number(url.hash.slice(2)) : null;
  return { threadId: Number.isSafeInteger(id) && id > 0 ? id : null, page: Number.isSafeInteger(page) && page > 0 ? page : 1, board: validBoard(board) ? board : null,
    ...(Number.isSafeInteger(postId) && { postId }) };
}
