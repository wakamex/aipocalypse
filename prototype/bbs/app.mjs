import { tagLabel } from '../../protocol/tag-vocabulary.mjs';
import pinned from 'virtual:bbs-release';
import { checkReleaseConfiguration, sameConfiguration } from '../../protocol/credential-policy.mjs';
import { boundedJSON } from './bounded-json.mjs';
const $ = id => document.getElementById(id);
const STORAGE = 'aipocalypse-bbs-nym-local-v1';
const random = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
let state = JSON.parse(localStorage.getItem(STORAGE) || 'null') || { thread: random(16), board: 'agi', idMode: 'thread', idContext: '0', text: '' };
$('unlock').value = state.recoverySecret || '';
const save = () => localStorage.setItem(STORAGE, JSON.stringify(state));
const worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
const calls = new Map(); let sequence = 0;
const ready = new Promise((resolve, reject) => {
  worker.onerror = error => { reject(error); for (const promise of calls.values()) promise.reject(Error('Credential worker failed')); calls.clear(); };
  worker.onmessage = ({ data }) => {
    if (data.ready) return resolve();
    const call = calls.get(data.id); calls.delete(data.id);
    if (call) data.error ? call.reject(Error(data.error)) : call.resolve(data.result);
  };
});
async function cryptoCall(method, ...args) {
  await ready;
  return new Promise((resolve, reject) => { const id = ++sequence; calls.set(id, { resolve, reject }); worker.postMessage({ id, method, args }); });
}
async function request(path, data) {
  const res = await fetch(path, { signal: AbortSignal.timeout(30000), credentials: 'omit', cache: 'no-store', ...(data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) });
  const result = await boundedJSON(res); if (!res.ok) throw Object.assign(Error(result.error || 'Request failed'), { rejectedAtCheck: result.rejectedAtCheck === true }); return result;
}
let config, epoch, busy = false;
function render() {
  $('thread').textContent = state.thread;
  $('board').value = state.board; $('id-mode').value = state.idMode; $('id-slot').value = state.idContext; $('text').value = state.text;
  $('enroll').disabled = $('recover').disabled = busy || !config;
  $('post').disabled = busy || !config || !state.credential || Boolean(state.pendingPost);
  $('retry').hidden = !state.pendingPost; $('retry').disabled = busy || !config;
  $('discard').hidden = !state.pendingRejected; $('discard').disabled = busy;
  $('export').disabled = busy || !state.credential;
  for (const id of ['refresh', 'next-page', 'archive']) $(id).disabled = busy || !config;
  $('tags').hidden = !state.credential;
  $('unconfirmed').replaceChildren();
  for (const envelope of state.unconfirmedPosts || []) {
    const item = document.createElement('div'), label = document.createElement('p'), check = document.createElement('button');
    label.textContent = `Publication remains unconfirmed: ${envelope.post.text}`;
    check.textContent = 'Check original request'; check.disabled = busy || !config;
    check.onclick = () => run(async () => {
      try { await request('/api/post', envelope); }
      catch (error) { throw Error(`${error.message}. An earlier request may still be accepted; the original remains saved.`); }
      state.unconfirmedPosts = state.unconfirmedPosts.filter(saved => saved.post.nonce !== envelope.post.nonce); save();
      $('status').textContent = 'Original request was accepted. Your current draft is unchanged.'; await refresh();
    });
    item.append(label, check); $('unconfirmed').append(item);
  }
}
function tags() {
  $('tags').replaceChildren();
  (state.credential?.attributes || []).forEach((value, index) => {
    if (!value) return;
    const input = document.createElement('input'); input.type = 'checkbox'; input.dataset.slot = String(index + 2); input.value = value;
    input.onchange = () => {
      if (input.checked && [2, 3].includes(index + 2)) for (const other of $('tags').querySelectorAll('input')) if (other !== input && ['2', '3'].includes(other.dataset.slot)) other.checked = false;
    };
    const label = document.createElement('label'); label.append(input, document.createTextNode(tagLabel(value))); $('tags').append(label);
  });
}
async function run(operation) {
  if (busy) return;
  busy = true; render();
  try { await operation(); } catch (error) { $('status').textContent = error.message; }
  finally { busy = false; render(); }
}
async function checkConfig() {
  config = undefined;
  const fresh = await request('/api/config');
  checkReleaseConfiguration(fresh, pinned);
  if (state.config && !sameConfiguration(state.config, pinned)) throw Error('Issuer configuration changed. Review it before using this browser credential.');
  config = pinned; epoch = fresh.epoch;
}
async function enroll() {
  await checkConfig();
  if (!state.pendingEnrollment || state.pendingEnrollment.request.epoch !== epoch) {
    $('status').textContent = 'Preparing blind issuance request...';
    const secret = $('unlock').value || random(32); $('unlock').value = secret;
    const pending = await cryptoCall('newRequest', config, epoch, state.credential?.secret);
    // Save the exact request and encrypted vault before making any network request.
    const vault = await cryptoCall('seal', config, secret, { pending });
    state.pendingEnrollment = pending; state.enrollmentVault = vault; state.recoverySecret = secret; state.config = config;
    save();
  }
  $('status').textContent = 'Verifying synthetic eligibility and issuing credential...';
  const issued = await request('/api/demo/enroll', { account: $('account').value, request: state.pendingEnrollment.request, vault: state.enrollmentVault });
  state.credential = await cryptoCall('finish', config, state.pendingEnrollment, issued.response);
  state.response = issued.response; state.issuedPending = state.pendingEnrollment; state.config = config; save(); tags();
  $('status').textContent = 'Verified. Credential validated locally. Save your recovery secret.';
}
async function recover() {
  await checkConfig(); $('status').textContent = 'Recovering encrypted issuance...';
  const issued = await request('/api/demo/recover', { account: $('account').value, epoch: null });
  const recovered = await cryptoCall('open', config, $('unlock').value, issued.vault);
  const credential = await cryptoCall('finish', config, recovered.pending, issued.response);
  state.pendingEnrollment = recovered.pending; state.enrollmentVault = issued.vault; state.response = issued.response; state.credential = credential; state.config = config;
  state.issuedPending = recovered.pending;
  state.recoverySecret = $('unlock').value;
  save(); tags(); $('status').textContent = 'Recovered the original holder credential. Thread IDs derive from the same secret.';
}
function capture() {
  state.board = $('board').value; state.idMode = $('id-mode').value; state.idContext = $('id-slot').value; state.text = $('text').value; save();
}
async function post() {
  capture(); await checkConfig();
  if (state.credential.epoch !== epoch) throw Error('Credential expired at the common epoch boundary. Verify / renew first.');
  const chosen = [...$('tags').querySelectorAll('input:checked')].map(input => [Number(input.dataset.slot), Number(input.value)]);
  const post = { epoch, board: state.board, thread: state.thread, text: state.text, idMode: state.idMode, idContext: state.idContext, nonce: random(32), tags: chosen };
  $('status').textContent = 'Creating anonymous posting proof...';
  state.pendingPost = await cryptoCall('present', config, state.credential, post); state.pendingRejected = false; save();
  await retry();
}
async function retry() {
  $('status').textContent = 'Sending exact saved request...';
  try { await request('/api/post', state.pendingPost); }
  catch (error) {
    if (error.rejectedAtCheck) { state.pendingRejected = true; save(); error.message += '. An earlier request may still be accepted. The original request is saved.'; }
    throw error;
  }
  state.pendingPost = null; state.pendingRejected = false; state.text = ''; save();
  $('status').textContent = 'Posted anonymously.'; await refresh();
}
let archiveCursor = 0, nextArchiveCursor = null, currentArchive = null;
async function refresh(after = 0) {
  const archive = await request(`/api/archive?after=${after}`);
  if (!sameConfiguration(archive.config, config)) throw Error('Archive issuer key mismatch');
  if (!Array.isArray(archive.posts) || archive.posts.length > 25 || (archive.next !== null && (!Number.isSafeInteger(archive.next) || archive.next <= after))) throw Error('Invalid archive page');
  let previous = after;
  for (const row of archive.posts) {
    if (!Number.isSafeInteger(row.id) || row.id <= previous) throw Error('Invalid archive order');
    previous = row.id;
  }
  if (archive.next !== null && archive.next !== previous) throw Error('Invalid archive cursor');
  $('posts').replaceChildren(); let valid = 0;
  for (const row of archive.posts) {
    if (!await cryptoCall('verify', config, row.envelope)) throw Error('Invalid archived proof');
    valid++;
    const { post, pseudonym } = row.envelope;
    const article = document.createElement('article'); article.dataset.id = String(row.id); article.dataset.postingId = pseudonym;
    const info = document.createElement('div'); info.textContent = `${post.board} / ${pseudonym.slice(0, 12)} / ${post.tags.map(([, value]) => tagLabel(value)).join(', ')}`;
    const text = document.createElement('p'); text.textContent = post.text;
    const reply = document.createElement('button'); reply.textContent = 'Reply'; reply.onclick = () => { state.thread = post.thread; state.board = post.board; state.idMode = 'thread'; state.idContext = '0'; save(); render(); };
    article.append(info, text, reply); $('posts').append(article);
  }
  $('archive-status').textContent = `${valid} archived proofs verified using the public key. Publication time and completeness are not proven.`;
  archiveCursor = after; nextArchiveCursor = archive.next; currentArchive = archive;
  $('next-page').hidden = archive.next === null;
}
function download(name, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('enroll').onclick = () => run(enroll); $('recover').onclick = () => run(recover);
$('post').onclick = () => run(post); $('retry').onclick = () => run(retry);
$('discard').onclick = () => {
  if (!state.pendingRejected || !state.pendingPost) return;
  state.text ||= state.pendingPost.post.text;
  (state.unconfirmedPosts ||= []).push(state.pendingPost);
  state.pendingPost = null; state.pendingRejected = false; save(); render();
  $('status').textContent = 'Copied to draft; the original remains saved for checking. Resubmitting may publish a duplicate.';
};
$('refresh').onclick = () => run(() => refresh());
$('next-page').onclick = () => run(() => nextArchiveCursor === null ? undefined : refresh(nextArchiveCursor));
$('archive').onclick = () => run(async () => {
  if (!currentArchive) await refresh();
  download(`aipocalypse-bbs-archive-after-${archiveCursor}.json`, currentArchive);
});
$('export').onclick = () => run(async () => {
  capture(); const vault = await cryptoCall('seal', config, $('unlock').value, state);
  download('aipocalypse-bbs-recovery.json', { config, vault }); $('status').textContent = 'Encrypted recovery packet exported. Keep its secret separately.';
});
$('import').onchange = () => run(async () => {
  const file = $('import').files[0]; if (!file || file.size > 131072) throw Error('Invalid recovery file size');
  const packet = JSON.parse(await file.text());
  if (!sameConfiguration(packet.config, config)) throw Error('Recovery issuer key mismatch');
  const recovered = await cryptoCall('open', packet.config, $('unlock').value, packet.vault);
  const credential = await cryptoCall('finish', config, recovered.issuedPending, recovered.response);
  state = { ...recovered, credential }; save(); tags(); $('status').textContent = 'Encrypted packet restored with original credential and ID selections.';
});
$('new-thread').onclick = () => { state.thread = random(16); state.idMode = 'thread'; state.idContext = '0'; save(); render(); };
$('new-id').onclick = () => { capture(); state.idContext = String(Number(state.idContext) + 1); save(); render(); };
$('clear').onclick = () => { localStorage.removeItem(STORAGE); location.reload(); };
for (const id of ['board', 'id-mode', 'id-slot', 'text']) $(id).addEventListener('input', capture);
await run(async () => { await ready; await checkConfig(); tags(); await refresh(); $('status').textContent = 'Ready. Synthetic login only; no X account is contacted.'; });
