import { createServer } from 'node:http';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { CredentialStore } from './credential-store.mjs';
import { IssuanceBackup } from './issuance-backup.mjs';
import { publishBBS } from './bbs-publication.mjs';
import { publishTo } from './publish-remote.mjs';
import { PublicSync } from './public-sync.mjs';
import { authorizationUrl, authenticatedXId, transaction } from './oauth.mjs';
import { authDiagnostic, authMessage } from './auth-diagnostics.mjs';
import { initializeSuggestions, saveSuggestion, suggestionIP } from './eligibility-suggestions.mjs';
import { enrollmentAttributes } from './credential-eligibility.mjs';
import { loadEmployerNames } from './employer-names.mjs';
import { initialize, epochAt, keys, validateRequest, validateVault, requireThat } from '../protocol/bbs.mjs';
import { sameConfiguration, EMPLOYER_DISCLOSURE_MINIMUM } from '../protocol/credential-policy.mjs';

process.umask(0o077);
const port = Number(process.env.PORT || 5174), mode = process.env.AUTH_MODE;
const origin = process.env.PUBLIC_ORIGIN || `http://localhost:${port}`, originUrl = new URL(origin);
const local = ['localhost', '127.0.0.1'].includes(originUrl.hostname);
requireThat(['demo', 'x'].includes(mode) && (mode !== 'demo' || local), 'AUTH_MODE must be x or local demo');
requireThat(originUrl.origin === origin && (originUrl.protocol === 'https:' || local), 'Invalid PUBLIC_ORIGIN');
const frontendOrigins = (process.env.FRONTEND_ORIGINS || 'http://localhost:5173').split(',');
for (const value of frontendOrigins) { const u = new URL(value); requireThat(u.origin === value && (u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname)), 'Invalid frontend origin'); }
const enrollmentPolicy = process.env.ENROLLMENT_POLICY || 'curated';
const oauth = { clientId: process.env.X_CLIENT_ID, clientSecret: process.env.X_CLIENT_SECRET, redirectUri: origin + '/auth/callback' };
requireThat(!process.env.X_CALLBACK || process.env.X_CALLBACK === oauth.redirectUri, 'X_CALLBACK must match PUBLIC_ORIGIN/auth/callback');
if (mode === 'x') requireThat(oauth.clientId && (enrollmentPolicy === 'open-test' || process.env.ELIGIBILITY_FILE), 'X credentials and eligibility are required');
// Employer names and keys are private: TAG_VOCABULARY_FILE holds the full vocabulary that curated keys refer to.
const names = process.env.TAG_VOCABULARY_FILE ? loadEmployerNames(process.env.TAG_VOCABULARY_FILE) : null;
// Demo accounts name their employers by public tag ID.
const eligibility = mode === 'demo' ? { 'demo-alice': 2, 'demo-bob': 8388608 } : process.env.ELIGIBILITY_FILE ? JSON.parse(readFileSync(process.env.ELIGIBILITY_FILE, 'utf8')) : {};
for (const id of Object.keys(eligibility)) {
  requireThat(mode !== 'x' || /^[0-9]+$/.test(id), 'Eligibility keys must be immutable X account IDs');
  enrollmentAttributes('curated', eligibility, id, names);
}
requireThat(['curated', 'open-test'].includes(enrollmentPolicy), 'Invalid enrollment policy');
await initialize();
const database = process.env.DB_PATH || 'private/bbs-nym-v1.sqlite';
requireThat(existsSync(database), 'Prepare the issuer database explicitly or restore it before starting');
const pinned = JSON.parse(readFileSync(process.env.BBS_RELEASE || 'private/bbs-nym-release.json', 'utf8'));
const store = new CredentialStore(database);
if (enrollmentPolicy === 'open-test') initializeSuggestions(store.db);
requireThat(sameConfiguration(store.config, pinned), 'Issuer database does not match the approved release');
requireThat(process.env.ISSUANCE_BACKUP_FILE, 'ISSUANCE_BACKUP_FILE is required before enrollment');
const backupConfig = JSON.parse(readFileSync(process.env.ISSUANCE_BACKUP_FILE, 'utf8'));
const backupKey = Buffer.from(readFileSync(backupConfig.keyFile, 'utf8').trim(), 'hex');
const backup = new IssuanceBackup({ ...backupConfig, key: backupKey, scratch: 'private/issuance-scratch', local: mode === 'demo' });
const publicStores = process.env.PUBLIC_STORES_FILE ? JSON.parse(readFileSync(process.env.PUBLIC_STORES_FILE, 'utf8')) : [];
for (const provider of backupConfig.providers) for (const publicProvider of publicStores) requireThat(provider.directory || provider.bucket !== publicProvider.bucket || provider.endpoint !== publicProvider.endpoint, 'Private issuance must use separate private buckets');
const signingKey = process.env.MANIFEST_KEY_FILE ? readFileSync(process.env.MANIFEST_KEY_FILE, 'utf8') : null;
requireThat(mode === 'demo' || signingKey, 'X mode requires a public-manifest signing key');
requireThat(!publicStores.length || (publicStores.length === 2 && signingKey), 'Two public stores and a signing key are required');
const publicDirectory = process.env.PUBLIC_DATA_DIR || 'public-data'; mkdirSync(publicDirectory, { recursive: true });
const sync = new PublicSync({ generation: () => store.generation, publish: async () => {
  const manifest = publishBBS(publicDirectory, store, { authMode: mode, enrollmentPolicy, signingKey });
  const results = await Promise.allSettled(publicStores.map(p => publishTo(publicDirectory, manifest, p)));
  requireThat(results.every(r => r.status === 'fulfilled'), 'Public replication unavailable');
} });
sync.schedule();
const transactions = new Map(), receipts = new Map();
// Disclosable employers, with the label each one reveals; other employer names stay private.
function disclosure() {
  const ids = store.disclosableEmployers(EMPLOYER_DISCLOSURE_MINIMUM);
  const shown = [...new Set([...ids, ...store.disclosedEmployers()])];
  return { disclosableEmployers: ids, employerLabels: shown.filter(id => names?.labels.has(id)).map(id => [id, names.labels.get(id)]) };
}
const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
const redirect = (res, location) => { res.writeHead(303, { Location: location }); res.end(); };
// Full-page auth navigations return to the forum with a fixed message instead of raw JSON.
// The attempt ID, when known, lets the browser end only the attempt that failed.
// Results travel in the fragment, which browsers never send, so the frontend host does not log them.
const authError = (res, frontend, code, attempt) => redirect(res, `${frontend}/#error=${encodeURIComponent(authMessage(code))}&code=${code}${attempt ? '&attempt=' + attempt : ''}`);
const MAX_PENDING = 1000;
const cookie = value => `aip_enroll=${value}; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=${value ? 600 : 0}${originUrl.protocol === 'https:' ? '; Secure' : ''}`;
function pending(req, state) {
  const actual = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('aip_enroll='))?.slice(11), tx = transactions.get(state);
  requireThat(tx && tx.expires > Date.now() && actual === state, 'Verification expired or state mismatch. Start again.'); return tx;
}
async function body(req, form = false, limit = 100000) {
  const isForm = form && req.headers['content-type']?.startsWith('application/x-www-form-urlencoded');
  requireThat(isForm || req.headers['content-type']?.startsWith('application/json'), 'JSON or authorization form required');
  const chunks = []; let count = 0;
  for await (const chunk of req) { count += chunk.length; requireThat(count <= limit, 'Request too large'); chunks.push(chunk); }
  const raw = Buffer.concat(chunks).toString('utf8');
  return isForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw);
}
async function complete(id, tx) {
  tx.stage = 'enrollment';
  let result;
  if (tx.input.action === 'recover') result = store.recover(id);
  else {
    const attributes = enrollmentAttributes(enrollmentPolicy, eligibility, id, names);
    requireThat(attributes, 'This account is not currently eligible');
    result = store.enroll(id, tx.input.request, tx.input.vault, attributes);
  }
  // Enrollment success is never delivered before both private backups complete.
  // Recovery reads an issuance that was already backed up when it was created.
  if (tx.input.action === 'enroll') { tx.stage = 'private_backup'; await backup.persist(store, id, result.response.epoch); }
  const ticket = randomBytes(32).toString('base64url');
  // The attempt ID lets the browser refuse a result that belongs to a different attempt.
  receipts.set(ticket, { result: { ...result, action: tx.input.action, attempt: tx.input.attempt }, frontend: tx.frontend, expires: Date.now() + 120000 });
  return tx.frontend + '/#ticket=' + ticket;
}
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Security-Policy', `default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`);
  if (frontendOrigins.includes(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin); res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  try {
    requireThat(req.headers.host === originUrl.host, 'Unexpected host');
    const url = new URL(req.url, origin), path = url.pathname;
    // Caching preflights keeps them from doubling requests against the proxy rate limits.
    if (req.method === 'OPTIONS') { requireThat(frontendOrigins.includes(req.headers.origin), 'Unapproved frontend'); res.writeHead(204, { 'Access-Control-Max-Age': '600' }); return res.end(); }
    if (req.method === 'POST') requireThat(frontendOrigins.includes(req.headers.origin) || path === '/auth/demo' && req.headers.origin === origin, 'Approved frontend required');
    if (path === '/api/config' && req.method === 'GET') return json(res, 200, { config: pinned, epoch: epochAt(), authMode: mode, enrollmentPolicy, ...disclosure() });
    if (path === '/api/storage-status' && req.method === 'GET') return json(res, 200, sync.status());
    if (path === '/api/eligibility-suggestions' && req.method === 'POST') {
      if (enrollmentPolicy !== 'open-test') return json(res, 404, { error: 'Suggestions are closed.' });
      requireThat(!req.headers.cookie && !req.headers.authorization, 'Suggestions must omit login credentials');
      requireThat(req.headers['content-type']?.split(';')[0] === 'application/json', 'JSON required');
      const input = await body(req, false, 512); keys(input, 'account');
      const handle = saveSuggestion(store.db, input.account, suggestionIP(req, process.env.SUGGESTION_PROXY_IP === '1'));
      return json(res, 200, { ok: true, handle });
    }
    if (path === '/auth/start' && req.method === 'POST') {
      for (const map of [transactions, receipts]) for (const [key, row] of map) if (row.expires < Date.now()) map.delete(key);
      if (transactions.size >= MAX_PENDING || receipts.size >= MAX_PENDING) return authError(res, req.headers.origin, 'busy');
      let input;
      try {
        input = JSON.parse((await body(req, true)).payload);
        requireThat(typeof input?.attempt === 'string' && /^[0-9a-f]{32}$/.test(input.attempt), 'Invalid verification attempt');
        if (input.action === 'enroll') { keys(input, 'action,attempt,request,vault'); validateRequest(pinned, input.request); validateVault(input.vault); }
        else { keys(input, 'action,attempt'); requireThat(input.action === 'recover', 'Invalid verification action'); }
      } catch { return authError(res, req.headers.origin, 'start'); }
      const tx = { ...transaction(null), input, frontend: req.headers.origin }; transactions.set(tx.state, tx);
      res.setHeader('Set-Cookie', cookie(tx.state));
      return redirect(res, mode === 'demo' ? '/auth/demo?state=' + tx.state : authorizationUrl(tx, oauth.clientId, oauth.redirectUri));
    }
    if (path === '/auth/demo' && mode === 'demo' && req.method === 'GET') {
      const tx = pending(req, url.searchParams.get('state'));
      res.setHeader('Referrer-Policy', 'strict-origin');
      res.setHeader('Content-Security-Policy', `default-src 'none'; form-action 'self' ${tx.frontend}; base-uri 'none'; frame-ancestors 'none'`);
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(`<!doctype html><title>Demo verification</title><h1>Local synthetic verification</h1><form method="post" action="/auth/demo"><input type="hidden" name="state" value="${tx.state}"><button name="account" value="demo-alice">Continue as demo Alice</button><button name="account" value="demo-bob">Continue as demo Bob</button><button name="account" value="demo-ineligible">Try an ineligible account</button></form>`);
    }
    if ((path === '/auth/demo' && mode === 'demo' && req.method === 'POST') || (path === '/auth/callback' && mode === 'x' && req.method === 'GET')) {
      const data = mode === 'demo' ? await body(req, true) : Object.fromEntries(url.searchParams);
      let tx;
      try { tx = pending(req, data.state); }
      // The cookie may belong to a newer attempt, so a mismatch leaves it in place.
      catch { const stale = transactions.get(data.state); return authError(res, stale?.frontend || frontendOrigins[0], 'expired', stale?.input.attempt); }
      transactions.delete(data.state); res.setHeader('Set-Cookie', cookie(''));
      try {
        requireThat(!data.error && (mode === 'demo' || data.code), 'Verification cancelled');
        tx.stage = 'verification';
        const id = mode === 'demo' ? data.account : await authenticatedXId(tx, data.code, oauth);
        return redirect(res, await complete(id, tx));
      } catch (error) {
        const diagnostic = authDiagnostic(error, tx.stage);
        console.warn(JSON.stringify({ event: diagnostic.event, code: diagnostic.code }));
        return authError(res, tx.frontend, diagnostic.code, tx.input.attempt);
      }
    }
    if (path === '/auth/result' && req.method === 'GET') {
      const ticket = url.searchParams.get('ticket'), receipt = receipts.get(ticket);
      if (!receipt || receipt.expires <= Date.now() || req.headers.origin !== receipt.frontend) return json(res, 410, { error: 'This verification result has expired. Start verification or recovery again.' });
      // Retrievable until expiry so a lost response can be retried in this tab.
      return json(res, 200, receipt.result);
    }
    if (path === '/api/posts' && req.method === 'POST') {
      requireThat(!req.headers.cookie && !req.headers.authorization, 'Posting must omit login credentials');
      const envelope = await body(req);
      // Slot 3 is the employer tag; refuse it until enough colleagues have enrolled.
      const employerTag = Array.isArray(envelope?.post?.tags) ? envelope.post.tags.find(t => Array.isArray(t) && t[0] === 3) : undefined;
      if (employerTag && !store.disclosableEmployers(EMPLOYER_DISCLOSURE_MINIMUM).includes(employerTag[1]))
        return json(res, 400, { error: 'Your employer tag is hidden until more people from your employer join. Post with your category instead.', rejectedAtCheck: true });
      const accepted = store.accept(envelope);
      json(res, 201, { id: accepted.id, post: store.post(accepted.id) }); sync.schedule(); return;
    }
    json(res, 404, { error: 'Not found' });
  } catch (error) { if (!res.headersSent) json(res, 400, { error: 'Request rejected. Your saved request is unchanged.', rejectedAtCheck: error.rejectedAtCheck === true }); else res.destroy(); }
});
server.requestTimeout = 30000; server.headersTimeout = 10000; server.maxConnections = 64;
server.listen(port, '127.0.0.1', () => console.log(`Aipocalypse API: ${origin} (${mode}; blind issuance, durable private backup, public BBS history)`));
async function stop() { sync.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); await sync.running?.catch(() => {}); store.close(); }
process.on('SIGTERM', () => void stop()); process.on('SIGINT', () => void stop());
