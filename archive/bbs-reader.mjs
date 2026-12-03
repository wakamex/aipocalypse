import { boundedJSON } from '../prototype/bbs/bounded-json.mjs';
import { sameConfiguration } from '../protocol/credential-policy.mjs';
import { postView } from '../protocol/post-view.mjs';
const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
export async function readManifest(source, config) {
  const response = await fetch(new URL('manifest.json', source), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error('Public manifest unavailable');
  const manifest = await boundedJSON(response);
  if (manifest.version !== 2 || !sameConfiguration(manifest.config, config.credentialConfig) || !Number.isSafeInteger(manifest.generation) || manifest.generation < 0) throw Error('Untrusted public configuration');
  if (config.manifestPublicKey) {
    const { signature, ...body } = manifest;
    if (signature?.publicKey !== config.manifestPublicKey) throw Error('Untrusted manifest signer');
    const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('spki', decode(config.manifestPublicKey), 'Ed25519', false, ['verify']);
    if (!await crypto.subtle.verify('Ed25519', key, decode(signature.value), new TextEncoder().encode(JSON.stringify(body)))) throw Error('Invalid manifest signature');
  } else if (config.authMode !== 'demo') throw Error('Production mirrors require a pinned signing key');
  if (!manifest.boards || !manifest.threads || !Number.isFinite(Date.parse(manifest.publishedAt))) throw Error('Invalid public index');
  return manifest;
}
export async function readPage(source, ref, verify) {
  if (!/^[0-9a-f]{64}$/.test(ref?.sha256) || ref.path !== `objects/${ref.sha256}.json`) throw Error('Invalid public object reference');
  const response = await fetch(new URL(ref.path, source), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error('Public page unavailable');
  // The existing bounded streaming parser checks decoded size. Retain raw bytes
  // for the content hash without trusting Content-Length or reserializing JSON.
  const chunks = []; let size = 0;
  const reader = response.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 2 * 1024 * 1024) { await reader.cancel(); throw Error('Public page too large'); } chunks.push(value); }
  const bytes = new Uint8Array(size); let at = 0; for (const c of chunks) { bytes.set(c, at); at += c.length; }
  if (await hash(bytes) !== ref.sha256) throw Error('Public page integrity mismatch');
  const view = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(view.items) || view.items.length > 20 || !Number.isSafeInteger(view.pages) || view.pages < 1) throw Error('Invalid history page');
  const rows = view.thread ? [view.thread.post, ...view.items] : view.items.map(item => item.post);
  for (const row of rows) {
    if (!Number.isSafeInteger(row.id) || row.id < 1 || !Number.isSafeInteger(row.created) || !await verify(row.envelope)) throw Error('Invalid archived proof');
    const projected = postView({ id: row.id, acceptedAt: row.created, envelope: row.envelope }, row.threadId);
    if (['text', 'board', 'disclosed', 'tripcode'].some(k => projected[k] !== row[k])) throw Error('Archive projection mismatch');
    if (view.thread && (row.board !== view.thread.post.board || row.envelope.post.thread !== view.thread.post.envelope.post.thread)) throw Error('Reply context mismatch');
    if (view.thread ? (row.id === view.thread.post.id ? row.threadId !== null : row.threadId !== view.thread.post.id || row.id <= view.thread.post.id) : row.threadId !== null) throw Error('Invalid thread projection');
  }
  return view;
}
export async function readDiscussion(config, route, verify) {
  const candidates = await Promise.allSettled(config.dataSources.map(async value => {
    const source = new URL(value, globalThis.location?.href).href;
    return { source, manifest: await readManifest(source, config) };
  }));
  const valid = candidates.filter(r => r.status === 'fulfilled').map(r => r.value).sort((a, b) => b.manifest.generation - a.manifest.generation);
  if (!valid.length) throw Error('Public data unavailable');
  const newest = valid[0].manifest.generation;
  const index = manifest => JSON.stringify([manifest.boards, manifest.threads]);
  if (valid.some(v => v.manifest.generation === newest && index(v.manifest) !== index(valid[0].manifest))) throw Error('Conflicting public indexes');
  const indexHash = await hash(new TextEncoder().encode(index(valid[0].manifest)));
  if (config.seenIndex?.generation === newest && config.seenIndex.hash !== indexHash) throw Error('Public index changed at an already seen generation');
  if (newest < (config.minimumGeneration || 0)) throw Error('Mirrors are older than this browser has already seen');
  for (const candidate of valid.filter(v => v.manifest.generation === newest)) {
    try {
      const { source, manifest } = candidate, thread = route.threadId && manifest.threads[route.threadId];
      if (route.threadId && (!thread || thread.board !== route.board)) throw Error('Thread not found on this board');
      const refs = thread ? thread.pages : manifest.boards[route.board || 'all'];
      let number = route.page;
      if (thread && route.postId && thread.posts.includes(route.postId)) number = Math.max(1, Math.ceil(thread.posts.indexOf(route.postId) / 20));
      number = Math.max(1, Math.min(number, refs.length));
      const view = await readPage(source, refs[number - 1], verify);
      if (thread ? view.thread?.post.id !== route.threadId || view.thread.post.board !== route.board : view.thread || route.board && view.items.some(item => item.post.board !== route.board)) throw Error('Page destination mismatch');
      return { ...candidate, view, page: number, indexHash, archiveUrl: new URL('manifest.json', source).href };
    } catch { /* A same-generation mirror may have the missing immutable page. */ }
  }
  throw Error('Latest public history page unavailable');
}
