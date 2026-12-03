import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const retentionMs = 10 * 60 * 1000;
const events = new Set(['started', 'body_received', 'verification_started', 'verification_finished', 'committed', 'existing_post', 'rejected', 'response_finished', 'connection_closed']);

// Operator-only, bounded diagnostic scratch file. Production places this in /run
// (tmpfs), never in the database, public buckets, or persistent service journal.
export function createPostDiagnostics({ file, until, now = Date.now } = {}) {
  if (!file || !until) return { trace: () => () => {}, close() {} };
  const deadline = Date.parse(until);
  if (!Number.isFinite(deadline) || deadline > now() + 24 * 60 * 60 * 1000) throw Error('POST_DEBUG_UNTIL must be an absolute time within 24 hours');
  let rows = [], failed = false, closed = false;
  function flush() {
    const time = now();
    rows = closed || time >= deadline ? [] : rows.filter(row => row.at > time - retentionMs).slice(-256);
    try { writeFileSync(file, JSON.stringify({ enabled: !closed && !failed && time < deadline, until, retentionMs, events: rows }), { mode: 0o600 }); }
    catch { failed = true; rows = []; } // Diagnostics must never block acceptance.
  }
  flush();
  const timer = setInterval(() => { flush(); if (now() >= deadline || failed) clearInterval(timer); }, 10000); timer.unref();
  return {
    trace(req, res) {
      if (closed || failed || now() >= deadline || !['POST', 'OPTIONS'].includes(req.method) || req.url !== '/api/posts') return () => {};
      const id = randomUUID(), started = now(), kind = req.method === 'POST' ? 'post' : 'preflight';
      const record = event => {
        if (closed || failed || now() >= deadline || !events.has(event)) return;
        rows.push({ at: now(), id, kind, event, ms: Math.max(0, now() - started), ...(event === 'response_finished' ? { status: res.statusCode } : {}) });
        flush();
      };
      record('started');
      res.once('finish', () => record('response_finished'));
      res.once('close', () => { if (!res.writableFinished) record('connection_closed'); });
      return record;
    },
    close() { clearInterval(timer); closed = true; flush(); },
  };
}
