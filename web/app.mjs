import './style.css';
import pinned from 'virtual:bbs-release';
import { readDiscussion } from '../archive/bbs-reader.mjs';
import { boundedJSON } from '../prototype/bbs/bounded-json.mjs';
import { checkReleaseConfiguration, epochAt, EPOCH_MS, sameConfiguration } from '../protocol/credential-policy.mjs';
import { encryptBackup, decryptBackup } from './recovery.mjs';
import { discussionRoute, discussionUrl } from './discussion.mjs';
import { BOARDS } from '../protocol/boards.mjs';
import { addEmployerLabels, hasLabel, tagLabel } from '../protocol/tag-vocabulary.mjs';
import { postingIdClass } from './id-color.mjs';
import { resetBrowserState, prepareBrowserState } from './reset-browser.mjs';

const $ = id => document.getElementById(id), KEY = 'aipocalypse-browser-bbs-v1';
prepareBrowserState(localStorage, pinned);
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
const freshState = () => ({ drafts: {}, slots: {}, saved: [], selected: null, newThread: random(16) });
// Posting-ID contexts are published with every post, so they are random rather than counted: a counter would link one person's IDs.
const randomContext = () => crypto.getRandomValues(new Uint32Array(1))[0] % 999999999 + 1;
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || freshState();
// One tab per browser is active and the only writer of browser state; other tabs read
// and navigate, follow its writes, and can take over. This keeps tabs from racing.
// Each acquisition starts a new generation; an operation stops at its next fence once
// its generation is no longer current, so a tab that lost the role never acts on stale state.
let active = false, initialized = false, uiReady = false, activeGeneration = 0, opGeneration = 0;
function becomeActive() { active = true; opGeneration = ++activeGeneration; }
// fallback: at startup, a browser that cannot grant locks runs as a single active tab.
function holdActive(steal, fallback = false) {
  if (!navigator.locks) { becomeActive(); return Promise.resolve(true); }
  return new Promise(resolve => {
    let granted = false, held;
    navigator.locks.request('aip-bbs-active', steal ? { steal: true } : { ifAvailable: true }, lock => {
      granted = true; resolve(Boolean(lock));
      if (!lock) return;
      becomeActive(); held = activeGeneration;
      return new Promise(() => {});
    }).catch(() => {
      if (!granted) { if (fallback) becomeActive(); resolve(fallback); return; }
      // Losing a lock this tab already replaced with a newer one changes nothing.
      if (held !== activeGeneration) return;
      active = false; activeGeneration++;
      if (uiReady) { controls(); status('This site is now active in another tab.'); }
    });
  });
}
function fence() { if (!active || opGeneration !== activeGeneration) throw Error('This site is now active in another tab. Continue there, or use this tab again.'); }
// A tab returning from verification takes over, since it holds that attempt's result or error.
// Verification results arrive in the fragment, which is never sent to the frontend host.
const returning = new URLSearchParams(/^#(?:ticket|error)=/.test(location.hash) ? location.hash.slice(1) : '');
await holdActive(returning.has('ticket') || returning.has('error'), true);
let state = load();
// The member's own employer name arrives with verification and is kept with the credential.
addEmployerLabels(state.employerLabel ? [state.employerLabel] : []);
const save = () => { if (active) localStorage.setItem(KEY, JSON.stringify(state)); };
const discardAttempt = () => { delete state.ticket; delete state.recoveryCandidate; delete state.attempt; save(); };
let reopenRestore = false;
// This remains available when initialization fails on an old issuer/checkpoint.
$('reset-browser').onclick = () => {
  if (!active || !confirm('Clear this browser’s credential, drafts, saved IDs, pending requests and history checkpoint? Export a backup first if needed.')) return;
  resetBrowserState(localStorage);
  location.replace(location.pathname);
};
// Remove the bearer receipt from the address bar before fetching public history.
const params = returning;
if (params.has('ticket')) { state.ticket = params.get('ticket'); save(); }
// An error ends only the attempt it names; a newer attempt from another tab stays intact.
else if (params.has('error') && params.get('attempt') === state.attempt) discardAttempt();
if (params.get('code') === 'duplicate_enrollment') reopenRestore = true;
if (params.has('ticket') || params.has('error')) {
  const saved = new URL(state.returnTo || '/', location.origin);
  history.replaceState(null, '', saved.origin === location.origin && !discussionRoute(saved.href).invalid ? saved.pathname + saved.search + saved.hash : '/');
}
let route = discussionRoute(location.href), config, view, busy = false, callId = 0, elapsed;
let worker = new Worker(new URL('./prover.worker.mjs', import.meta.url), { type: 'module' });
const calls = new Map(), events = [];
function connectWorker() {
  worker.onmessage = ({ data }) => { const call = calls.get(data.id); calls.delete(data.id); if (call) { events.push({ operation: call.action, ms: data.ms || 0, failed: Boolean(data.error) }); if (events.length > 100) events.shift(); data.error ? call.reject(Error(data.error)) : call.resolve(data.result); } };
  worker.onerror = () => { for (const call of calls.values()) call.reject(Error('Credential worker failed. Reload to retry.')); calls.clear(); };
}
connectWorker();
function cryptoCall(action, ...args) { return new Promise((resolve, reject) => { const id = ++callId; calls.set(id, { resolve, reject, action }); worker.postMessage({ id, action, args }); }); }
const status = (text, error = false) => { $('status').textContent = text; $('status').className = error ? 'error' : ''; };
const draftKey = () => route.threadId === null ? `new:${route.board || $('post-board').value}` : `thread:${route.threadId}`;
const member = () => state.credential?.epoch === epochAt();
const token = () => route.threadId === null ? state.newThread : view?.thread?.post?.envelope.post.thread;
function idContext() { return state.selected === null ? { idMode: 'thread', idContext: state.slots[token()] || '0' } : { idMode: 'saved', idContext: String(state.selected) }; }
function capture() { state.drafts[draftKey()] = $('text').value; save(); }
let postingPreview = { key: null, id: null };
function previewKey() {
  return initialized && member() && token() && !route.invalid ? JSON.stringify([state.credential.signature, $('post-board').value, token(), idContext()]) : null;
}
function updatePostingPreview() {
  const key = previewKey();
  if (key !== postingPreview.key) {
    postingPreview = { key, id: null };
    if (key) {
      const post = { epoch: state.credential.epoch, board: $('post-board').value, thread: token(), ...idContext(), text: 'ID preview', nonce: '00'.repeat(32), tags: [] };
      void cryptoCall('preview', pinned, state.credential, post).then(id => {
        if (postingPreview.key !== key) return;
        postingPreview.id = id; controls();
      }).catch(() => {
        if (postingPreview.key !== key) return;
        $('posting-id-preview').textContent = 'Posting ID unavailable. Reload to retry.';
      });
    }
  }
  const name = state.saved.find(id => id.slot === state.selected)?.name;
  $('posting-id-preview').textContent = !key ? 'Verify to see your posting ID.' : postingPreview.id ? `Posting as ${postingPreview.id.slice(0, 12)}${name ? ` (${name})` : ''}` : 'Preparing posting ID…';
  $('posting-id-preview').className = key && postingPreview.id ? postingIdClass(postingPreview.id) : '';
  $('posting-id-scope').textContent = state.selected !== null ? 'Shared across threads and boards' : route.threadId === null ? 'New thread, new ID' : 'Same ID for replies in this thread';
}
function controls() {
  const eligible = member(), expired = Boolean(state.credential) && !eligible;
  updatePostingPreview();
  $('submit').disabled = !active || !initialized || busy || Boolean(state.pending) || route.invalid || (eligible && !postingPreview.id);
  $('passive').hidden = active;
  $('use-tab').disabled = busy;
  $('text').disabled = !active;
  $('post-board').disabled = busy || Boolean(route.board);
  $('submit').textContent = busy ? 'Working…' : eligible ? 'Submit' : config?.authMode === 'demo' ? 'Verify with demo account' : expired ? 'Renew with X' : 'Verify with X';
  for (const id of ['import', 'recover-server', 'reset-downloads', 'roll-id', 'new-trip', 'posting-id', 'secret-saved']) $(id).disabled = !active || !initialized || busy;
  // Reset stays available after a failed start, which is when it is needed.
  $('reset-browser').disabled = !active || busy;
  $('export').disabled = !active || !initialized || busy || !state.credential;
  // The secret is shown only once it protects an issued credential.
  $('keep-access').hidden = !state.credential;
  $('secret-row').hidden = !state.credential || !state.unlock;
  $('saved-secret').value = state.credential ? state.unlock || '' : '';
  $('save-secret').hidden = !eligible || !state.unlock || Boolean(state.secretSaved);
  $('save-secret-until').textContent = untilText();
  $('restore-title').textContent = state.credential ? 'Restore a different credential' : 'Restore a credential from another browser';
  $('recover-server').textContent = config?.authMode === 'demo' ? 'Recover with demo account' : 'Recover with X';
  $('resolve').disabled = $('discard-pending').disabled = !active || busy || !initialized;
  $('pending').hidden = !state.pending || busy;
  if (state.pending) { $('pending-text').textContent = state.pending.post.text; $('pending-context').textContent = `/${state.pending.post.board}/ · ${state.pending.pseudonym.slice(0, 12)} · ${state.pending.post.tags.map(([, t]) => tagLabel(t)).join(', ') || 'no tags'}`; }
  $('discard-pending').hidden = !state.rejected || !state.pending;
  $('unconfirmed').replaceChildren(); $('unconfirmed').hidden = !state.unconfirmed?.length;
  for (const [index, envelope] of (state.unconfirmed || []).entries()) {
    const text = document.createElement('p'); text.textContent = envelope.post.text;
    const button = document.createElement('button'); button.textContent = 'Check saved unresolved request'; button.disabled = !active || !initialized || busy || Boolean(state.pending);
    button.onclick = () => { state.pending = state.unconfirmed.splice(index, 1)[0]; state.pendingDraft = null; save(); void operation(retry); };
    $('unconfirmed').append(text, button);
  }
  $('identity-status').textContent = eligible ? `Verified until ${untilText()}` : expired ? 'Credential expired. Renew with X to keep your saved IDs.' : 'Verification required';
  $('signup-help').hidden = eligible;
  $('id-options').hidden = $('roll-id').hidden = $('posting-id-scope').hidden = !eligible;
  $('disclosures').hidden = $('disclosure-help').hidden = !eligible;
  $('x-revoke').hidden = !eligible || config?.authMode !== 'x';
  $('disclosures').disabled = busy || !active;
  $('disclosure-help').textContent = 'All posts with this ID share these disclosures.';
}
function untilText() { return new Date((epochAt() + 1) * EPOCH_MS).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
function tags() {
  const legend = document.createElement('legend'); legend.textContent = 'Optional tags';
  $('disclosures').replaceChildren(legend);
  (state.credential?.attributes || []).forEach((value, i) => {
    if (!value) return;
    const input = document.createElement('input'); input.type = 'checkbox'; input.value = String(value); input.dataset.slot = String(i + 2);
    // Category and employer are alternatives, and employer is never combined with domain tags.
    const clash = (a, b) => (a < 4 && b < 4) || (a === 3 && b >= 4) || (b === 3 && a >= 4);
    input.onchange = () => { if (input.checked) for (const other of $('disclosures').querySelectorAll('input')) if (other !== input && clash(i + 2, Number(other.dataset.slot))) other.checked = false; };
    const label = document.createElement('label'); label.append(input, ' ' + tagLabel(value)); $('disclosures').append(label);
    if (i === 1) { const note = document.createElement('span'); note.className = 'fine'; note.textContent = 'Your employer will know the author works there.'; $('disclosures').append(note); }
  });
}
function ids() {
  $('posting-id').replaceChildren(new Option('ID for this thread', '', false, state.selected === null), ...state.saved.map((id, n) => new Option(id.name || `Saved ID ${n + 1}`, String(id.slot), false, id.slot === state.selected)));
  controls();
}
async function operation(fn) {
  if (busy) return; busy = true; opGeneration = activeGeneration; controls(); $('progress').hidden = false; $('composer').setAttribute('aria-busy', 'true');
  const start = performance.now(); elapsed = setInterval(() => { $('elapsed').textContent = `${Math.floor((performance.now() - start) / 1000)} s elapsed. Your draft is saved.`; }, 1000);
  try { await fn(); } catch (error) { status(error.message, true); }
  finally { busy = false; clearInterval(elapsed); $('progress').hidden = true; $('composer').setAttribute('aria-busy', 'false'); controls(); }
}
async function api(path, data) {
  const response = await fetch(new URL(path, config.apiOrigin), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(30000),
    ...(data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) });
  let result;
  try { result = await boundedJSON(response); }
  catch (error) { if (response.ok) throw error; result = null; }
  if (!response.ok) throw Object.assign(Error(typeof result?.error === 'string' ? result.error : `The server is unavailable (HTTP ${response.status}). Try again shortly.`), { rejectedAtCheck: result?.rejectedAtCheck === true, status: response.status });
  return result;
}
async function checkConfig() {
  const fresh = await api('/api/config'); checkReleaseConfiguration(fresh, pinned);
  addEmployerLabels(fresh.employerLabels);
}
async function authorize(action) {
  capture();
  const unlock = action === 'recover' ? $('recovery-secret').value.trim().toLowerCase() : null;
  if (action === 'recover' && !/^[a-f0-9]{64}$/.test(unlock)) throw Error('Enter the 64-character recovery secret before verification.');
  await checkConfig(); fence();
  // Each attempt gets an ID that its result must echo, so a result from an
  // earlier attempt or another tab is refused instead of mixed into this state.
  delete state.ticket; delete state.recoveryCandidate; state.attempt = random(16);
  let input = { action, attempt: state.attempt };
  if (action === 'enroll') {
    if (!state.pendingEnrollment || state.pendingEnrollment.request.epoch !== epochAt()) {
      status('Preparing blind enrollment…');
      const pending = await cryptoCall('newRequest', pinned, epochAt(), state.credential?.secret);
      const secret = state.unlock || random(32), vault = await cryptoCall('seal', pinned, secret, { pending });
      fence();
      if (secret !== state.unlock) delete state.secretSaved;
      state.pendingEnrollment = pending; state.enrollmentVault = vault; state.unlock = secret;
    }
    input = { ...input, request: state.pendingEnrollment.request, vault: state.enrollmentVault };
  } else state.recoveryCandidate = unlock;
  state.authAction = action; state.returnTo = location.pathname + location.search + location.hash; save();
  // Never leave for X unless this attempt's secret and request are saved.
  fence();
  const form = document.createElement('form'); form.method = 'POST'; form.action = new URL('/auth/start', config.apiOrigin).href;
  const field = document.createElement('input'); field.type = 'hidden'; field.name = 'payload'; field.value = JSON.stringify(input); form.append(field); document.body.append(form); form.submit();
}
// Returns the status message on success. Only network and server failures keep the ticket for a reload retry.
async function finishAuth() {
  status('Completing verification in this browser…');
  let issued;
  try { issued = await api('/auth/result?ticket=' + encodeURIComponent(state.ticket)); }
  catch (error) {
    fence();
    // Timeouts and rate limits are transient; other client errors mean the result is gone.
    if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) { discardAttempt(); throw error; }
    throw Object.assign(error, { retry: true });
  }
  fence();
  if (issued.attempt !== state.attempt || issued.action !== state.authAction) {
    // Drop only this stale result; the newer attempt it lost to may still complete.
    delete state.ticket; save();
    throw Error('This verification was replaced by a newer attempt, possibly in another tab. Finish that attempt or start again.');
  }
  let pending = state.pendingEnrollment;
  if (state.authAction === 'recover') {
    try { pending = (await cryptoCall('open', pinned, state.recoveryCandidate, issued.vault)).pending; }
    catch {
      fence();
      discardAttempt(); reopenRestore = true;
      throw Error(`That recovery secret does not match this account's credential. Check it for typos, or restore an encrypted backup file instead. Without either, this account can verify again from ${untilText()}.`);
    }
  }
  let credential;
  try { credential = await cryptoCall('finish', pinned, pending, issued.response); }
  catch { fence(); discardAttempt(); throw Error('Verification could not be completed in this browser. Verify again.'); }
  fence();
  if (state.authAction === 'recover') { state.unlock = state.recoveryCandidate; state.secretSaved = true; }
  state.employerLabel = typeof issued.employerLabel === 'string' ? [credential.attributes[1], issued.employerLabel] : undefined; addEmployerLabels(state.employerLabel ? [state.employerLabel] : []);
  state.credential = credential; state.issuedPending = pending; state.response = issued.response; state.pendingEnrollment = pending; state.enrollmentVault = issued.vault;
  state.config = pinned; discardAttempt(); tags(); $('recovery-secret').value = ''; $('restore').open = false;
  if (!member()) return state.authAction === 'recover' ? 'Recovered a credential from an earlier period. It has expired, so renew it with X to post.' : 'That credential period just ended. Renew with X to post.';
  return state.authAction === 'recover' ? 'Credential recovered. Ready to post.' : 'Verified. Review your tags and posting ID, then submit.';
}
const storedGeneration = () => Number(localStorage.getItem('aip-bbs-seen-generation') || 0);
async function refresh() {
  const currentRoute = JSON.stringify(route);
  const data = await readDiscussion(config, route, envelope => cryptoCall('verify', pinned, envelope));
  if (currentRoute !== JSON.stringify(route)) return;
  // An employer's name is published once a post carries it; fetch names this browser has not seen yet.
  const shown = [data.view?.thread?.post, ...(data.view?.items || []).map(item => item.post ?? item)].filter(Boolean);
  const unnamed = shown.some(post => post.envelope?.post?.tags?.some(([slot, id]) => slot === 3 && !hasLabel(id)));
  if (unnamed) await checkConfig().catch(() => {});
  view = data.view; route.page = data.page; config.minimumGeneration = data.manifest.generation;
  // The stored floor only moves forward, whichever tab read the older mirror.
  if (active && config.minimumGeneration >= storedGeneration()) localStorage.setItem('aip-bbs-seen-generation', String(config.minimumGeneration));
  config.seenIndex = { generation: data.manifest.generation, hash: data.indexHash };
  if (active && config.minimumGeneration >= storedGeneration()) localStorage.setItem('aip-bbs-seen-index', JSON.stringify(config.seenIndex));
  config.authMode = data.manifest.authMode; config.enrollmentPolicy = data.manifest.enrollmentPolicy;
  $('suggestions').hidden = config.enrollmentPolicy !== 'open-test';
  $('archive').href = data.archiveUrl;
  render(); controls();
}
function render() {
  const board = route.board;
  $('board-title').textContent = board ? `/${board}/ - ${BOARDS[board].name}` : 'All boards';
  $('board-tagline').textContent = board ? BOARDS[board].tagline : 'People near the frontier. Room to speak anonymously.';
  $('posts-title').textContent = route.threadId ? `Thread #${route.threadId}` : 'Threads';
  $('all-threads').hidden = $('new-thread').hidden = !route.threadId;
  $('all-threads').href = $('new-thread').href = discussionUrl(null, 1, board);
  $('composer-label').textContent = route.threadId ? `Reply to thread #${route.threadId}` : 'Start a thread';
  if (board) $('post-board').value = board;
  $('post-board').disabled = Boolean(board);
  $('board-picker').hidden = Boolean(board);
  $('posts').replaceChildren();
  const show = (post, replyCount) => {
    const article = document.createElement('article'); article.id = `post-${post.id}`;
    const meta = document.createElement('div'); meta.className = 'meta';
    const link = document.createElement('a'); link.href = discussionUrl(post.threadId ?? post.id, 1, post.board, post.id); link.textContent = `#${post.id}`;
    const identity = document.createElement('span'); identity.className = 'post-id ' + postingIdClass(post.tripcode); identity.textContent = post.tripcode.slice(0, 12);
    const date = new Date(post.created), time = document.createElement('time'); time.dateTime = date.toISOString(); time.title = date.toLocaleString(); time.tabIndex = 0;
    const shortTime = date.toLocaleDateString() === new Date().toLocaleDateString() ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
    time.textContent = shortTime; time.setAttribute('aria-label', time.title);
    time.onclick = () => { time.textContent = time.textContent === shortTime ? time.title : shortTime; };
    time.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); time.click(); } };
    meta.append(link); if (!board) meta.append(`/${post.board}/`); meta.append(identity, time);
    for (const [, id] of post.envelope.post.tags) { const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = tagLabel(id); meta.append(tag); }
    const text = document.createElement('p'); text.textContent = post.text; article.append(meta, text);
    if (replyCount !== undefined) { const open = document.createElement('a'); open.href = discussionUrl(post.id, 1, post.board); open.textContent = `${replyCount} replies · Open thread`; article.append(open); }
    $('posts').append(article);
  };
  if (view?.thread) { show(view.thread.post); for (const post of view.items) show(post); }
  else for (const item of view?.items || []) show(item.post, item.replyCount);
  $('pagination').replaceChildren();
  $('pagination').hidden = (view?.pages || 1) <= 1;
  const pageLink = (label, page) => { const a = document.createElement('a'); a.textContent = label; a.href = discussionUrl(route.threadId, page, board); $('pagination').append(a); };
  if (route.page > 1) pageLink('Previous', route.page - 1);
  $('pagination').append(` Page ${route.page} of ${view?.pages || 1} `);
  if (route.page < view?.pages) pageLink('Next', route.page + 1);
  if (route.postId) document.getElementById(`post-${route.postId}`)?.scrollIntoView();
}
async function submit() {
  capture();
  if (state.pending) return retry();
  if (!member()) return authorize('enroll');
  if (!$('text').value.trim()) throw Error('Write a post first.');
  const expectedId = postingPreview.id, expectedKey = postingPreview.key;
  if (!expectedId || expectedKey !== previewKey()) throw Error('Wait for your posting ID preview.');
  await checkConfig(); fence();
  if (expectedKey !== previewKey()) throw Error('Posting identity changed. Review the preview and submit again.');
  const thread = token(); if (!thread) throw Error('Open an available thread before replying.');
  const post = { epoch: state.credential.epoch, board: $('post-board').value, thread, text: $('text').value, ...idContext(), nonce: random(32),
    tags: [...$('disclosures').querySelectorAll('input:checked')].map(input => [Number(input.dataset.slot), Number(input.value)]) };
  status('Creating anonymous posting proof…');
  const started = performance.now(), envelope = await cryptoCall('present', pinned, state.credential, post);
  fence();
  if (envelope.pseudonym !== expectedId) throw Error('Posting ID does not match the preview. Reload before posting.');
  state.pending = envelope; state.pendingDraft = draftKey(); state.rejected = false; save();
  $('timing').textContent = `Browser proof: ${((performance.now() - started) / 1000).toFixed(2)} s.`;
  await retry();
}
async function retry() {
  status('Sending the exact saved request…');
  let result;
  try { result = await api('/api/posts', state.pending); }
  catch (error) {
    fence();
    state.rejected = Boolean(error.rejectedAtCheck); save();
    if (error.status === 429) throw Error('Posting too fast, so this post was not published. Wait a minute, then check the pending post.');
    if (error.rejectedAtCheck) throw Error('The server rejected this post, so it was not published. Check it again, or keep it unresolved and continue.');
    throw Error('Acceptance is unconfirmed. The exact request is saved. Check pending post before submitting anything else.');
  }
  // The active tab keeps the saved request and can confirm it; retries are idempotent.
  fence();
  if (!Number.isSafeInteger(result.id) || JSON.stringify(result.post?.envelope) !== JSON.stringify(state.pending)) throw Error('Unrecognized acceptance response. The request remains saved.');
  const previous = state.pending, threadId = result.post.threadId;
  if (state.drafts[state.pendingDraft] === previous.post.text) delete state.drafts[state.pendingDraft];
  if ($('text').value === previous.post.text) $('text').value = '';
  if (previous.post.thread === state.newThread) state.newThread = random(16);
  state.pending = null; state.rejected = false; save();
  // Show the accepted envelope immediately; public publication remains asynchronous.
  if (threadId && view?.thread?.post.id === threadId) view.items.push(result.post);
  else if (!threadId && !route.threadId) view.items.unshift({ post: result.post, replyCount: 0 });
  render(); status('Posted.');
  setTimeout(() => { void refresh().catch(() => {}); }, 2000);
}
for (const [board, name] of [[null, 'All boards'], ...Object.entries(BOARDS).map(([key]) => [key, `/${key}/`])]) {
  const a = document.createElement('a'); a.href = discussionUrl(null, 1, board); a.textContent = name; $('boards').append(a);
  if (board) $('post-board').append(new Option(`/${board}/ - ${BOARDS[board].name}`, board));
}
$('post-board').value = route.board || 'off';
// Keep anything typed while the page was starting.
if (!$('text').value) $('text').value = state.drafts[draftKey()] || '';
$('text').oninput = capture;
$('post-board').onchange = () => { $('text').value = state.drafts[draftKey()] || ''; controls(); };
async function navigate() { route = discussionRoute(location.href); $('text').value = state.drafts[draftKey()] || ''; await operation(async () => { await refresh(); ids(); }); }
document.addEventListener('click', event => {
  const a = event.target.closest('a'); if (!a || !a.href || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || a.hasAttribute('download')) return;
  const url = new URL(a.href); if (url.origin !== location.origin || discussionRoute(url.href).invalid || busy) return;
  event.preventDefault(); capture(); history.pushState(null, '', url.pathname + url.search + url.hash); void navigate();
});
window.addEventListener('popstate', () => void navigate());
$('composer').onsubmit = event => { event.preventDefault(); if (active) void operation(submit); };
$('resolve').onclick = () => operation(retry);
$('discard-pending').onclick = () => { if (!state.pending || !state.rejected) return; (state.unconfirmed ||= []).push(state.pending); state.pending = null; state.rejected = false; save(); controls(); status('The original is saved below for checking later. Resubmitting its text can produce a duplicate.'); };
$('posting-id').onchange = () => { state.selected = $('posting-id').value ? Number($('posting-id').value) : null; save(); ids(); };
$('new-trip').onclick = () => { const slot = randomContext(); state.saved.push({ slot, name: $('posting-id-name').value.slice(0, 60) }); state.selected = slot; $('posting-id-name').value = ''; $('create-id').open = $('id-options').open = false; save(); ids(); };
$('roll-id').onclick = () => { if (!token()) return; state.slots[token()] = String(randomContext()); state.selected = null; save(); ids(); };
$('posting-id-name').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); $('new-trip').click(); } };
function download(value, name) { const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
$('export-debug').onclick = () => download({ format: 'aip-bbs-debug-v1', events }, 'aipocalypse-debug.json');
$('clear-debug').onclick = () => { events.length = 0; status('Debug log cleared.'); };
$('reset-downloads').onclick = () => { worker.terminate(); worker = new Worker(new URL('./prover.worker.mjs', import.meta.url), { type: 'module' }); connectWorker(); status('Credential worker reset. Browser HTTP caching is unchanged.'); };
$('export').onclick = () => operation(async () => { capture(); const { recoveryCandidate, ...kept } = state; const packet = await encryptBackup({ ...kept, config: pinned }, $('password').value); fence(); download(packet, 'aipocalypse-credential.json'); state.secretSaved = true; save(); status('Encrypted backup downloaded. Keep its password separately.'); });
$('import').onclick = () => operation(async () => {
  const file = $('backup-file').files[0]; if (!file || file.size > 131072) throw Error('Select a valid credential backup.');
  let recovered;
  try { recovered = await decryptBackup(JSON.parse(await file.text()), $('restore-password').value); }
  catch { fence(); throw Error('Could not open that backup. Check the file and its password.'); }
  fence();
  if (!sameConfiguration(recovered?.config, pinned)) throw Error('That backup belongs to a different version of this site.');
  const plain = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!Array.isArray(recovered.saved) || !plain(recovered.drafts) || !plain(recovered.slots)) throw Error('That backup is incomplete or damaged.');
  let credential;
  try { credential = await cryptoCall('finish', pinned, recovered.issuedPending, recovered.response); }
  catch { fence(); throw Error('That backup is incomplete or damaged.'); }
  fence();
  const { ticket, attempt, recoveryCandidate, authAction, ...kept } = recovered;
  state = { ...kept, newThread: kept.newThread || random(16), credential, secretSaved: true }; addEmployerLabels(state.employerLabel ? [state.employerLabel] : []); save(); tags(); ids(); mask(); $('restore').open = false;
  $('text').value = state.drafts[draftKey()] || ''; status('Credential restored.');
});
$('recover-server').onclick = () => operation(() => authorize('recover'));
$('suggestion-form').onsubmit = async event => {
  event.preventDefault();
  if ($('suggestion-submit').disabled) return;
  $('suggestion-submit').disabled = true; $('suggestion-status').textContent = 'Saving…';
  try {
    const result = await api('/api/eligibility-suggestions', { account: $('suggestion-account').value });
    $('suggestion-status').textContent = `@${result.handle} saved for review. Thank you.`;
    $('suggestion-account').value = '';
  } catch (error) { $('suggestion-status').textContent = error.status === 429 ? error.message : 'Could not save. Check the handle or profile link and try again.'; }
  finally { $('suggestion-submit').disabled = false; }
};
$('restore').open = !state.credential;
function mask() { $('saved-secret').type = 'password'; $('show-secret').textContent = 'Show'; }
function openRestore() { $('recovery').open = $('restore').open = true; $('recovery-secret').focus({ preventScroll: true }); $('status').scrollIntoView({ block: 'start' }); }
$('show-secret').onclick = () => { if ($('saved-secret').type === 'text') mask(); else { $('saved-secret').type = 'text'; $('show-secret').textContent = 'Hide'; } };
$('recovery').ontoggle = () => { if (!$('recovery').open) mask(); };
// Copying is not proof of saving, so the callout stays until dismissed or a backup is downloaded.
async function copySecret(button) {
  button.dataset.label ||= button.textContent;
  try { await navigator.clipboard.writeText(state.unlock); button.textContent = 'Copied'; }
  catch { button.textContent = 'Copy failed. Use Show.'; }
  clearTimeout(button.reset); button.reset = setTimeout(() => { button.textContent = button.dataset.label; }, 2000);
}
$('copy-secret').onclick = () => copySecret($('copy-secret'));
$('callout-copy').onclick = () => copySecret($('callout-copy'));
$('open-backup').onclick = () => { $('recovery').open = true; $('keep-access').scrollIntoView({ block: 'start' }); };
$('secret-saved').onclick = () => { state.secretSaved = true; save(); controls(); };
$('open-restore').onclick = openRestore;
// Inactive tabs follow the active tab's writes. A null key means storage was cleared.
function adopt() {
  const before = state.credential?.signature;
  state = load(); mask();
  if (config) {
    const seen = JSON.parse(localStorage.getItem('aip-bbs-seen-index') || 'null');
    if (storedGeneration() > config.minimumGeneration) { config.minimumGeneration = storedGeneration(); config.seenIndex = seen; }
  }
  if (state.credential?.signature !== before) tags();
  $('text').value = state.drafts[draftKey()] || ''; ids();
}
const readyText = () => member() ? 'Ready to post.' : state.credential ? 'Credential expired. Renew with X to post.' : 'Verify with X to post.';
window.addEventListener('storage', event => {
  if (!active && (event.key === KEY || event.key === null)) adopt();
});
async function takeOver() {
  opGeneration = activeGeneration; adopt();
  // After a failed start there is no API configuration to redeem a result with.
  if (!initialized) return;
  if (!state.ticket) { if (!$('status').classList.contains('error')) status(readyText()); return; }
  try { status(await finishAuth()); }
  catch (error) { status(error.retry ? error.message + ' Reload to retry, or verify again.' : error.message, true); }
  if (reopenRestore) { reopenRestore = false; openRestore(); }
}
$('use-tab').onclick = () => operation(async () => { await holdActive(true); await takeOver(); });
// A tab shown again claims the active role when no other tab holds it, such as after
// the active tab closed. Pages restored from the back-forward cache missed storage events.
// Runs as an operation so it cannot overlap "Use this tab" or navigation.
function claimIfFree() {
  if (active || !initialized || busy) return;
  void operation(async () => { adopt(); if (await holdActive(false)) await takeOver(); });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) claimIfFree(); });
window.addEventListener('pageshow', event => { if (event.persisted) claimIfFree(); });
uiReady = true; ids();
await operation(async () => {
  status('Loading credential engine and public history…'); await cryptoCall('prepare');
  if (state.config && !sameConfiguration(state.config, pinned)) throw Error('This browser credential belongs to another issuer release');
  const response = await fetch('/site.json', { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache', signal: AbortSignal.timeout(10000) });
  config = { ...await boundedJSON(response), credentialConfig: pinned, authMode: location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'demo' : 'x', minimumGeneration: Number(localStorage.getItem('aip-bbs-seen-generation') || 0), seenIndex: JSON.parse(localStorage.getItem('aip-bbs-seen-index') || 'null') };
  let authError, authResult;
  if (state.ticket && active) {
    try { authResult = await finishAuth(); }
    catch (error) { authError = error.retry ? error.message + ' Reload to retry, or verify again.' : error.message; }
  }
  // Employer-tag availability comes from the API; if it is unreachable, employer tags stay hidden.
  try { await checkConfig(); } catch {}
  tags(); await refresh(); initialized = true;
  $('mode').textContent = config.authMode === 'demo' ? 'Local demo · Synthetic accounts, real proofs' : config.enrollmentPolicy === 'open-test' ? 'Open test · Any X account · Random employer tags' : 'X verification · Curated eligibility';
  if (authError) status(authError, true);
  else if (authResult) status(authResult);
  else if (active || params.has('error')) status(params.get('error') || readyText(), params.has('error'));
  else status('Reading only. Another tab is active.');
  // Posts are rendered now, so the restore section stays where it is scrolled to.
  if (reopenRestore) { reopenRestore = false; openRestore(); }
});
