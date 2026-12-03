import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createServer, request } from 'node:http';
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPostDiagnostics } from '../post-diagnostics.mjs';

test('diagnostics are bounded, short-lived, allowlisted and disabled by default', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aip-debug-')), file = join(dir, 'log.json');
  let time = Date.now();
  const until = new Date(time + 3600000).toISOString();
  const log = createPostDiagnostics({ file, until, now: () => time });
  const read = () => JSON.parse(readFileSync(file));
  const req = { method: 'POST', url: '/api/posts', headers: { authorization: 'secret-token' }, socket: { remoteAddress: 'private-ip' } };
  try {
    createPostDiagnostics().trace(req, new EventEmitter())('started');
    log.trace({ ...req, url: '/auth/callback?code=secret' }, new EventEmitter())('started');
    assert.equal(read().events.length, 0);
    const res = Object.assign(new EventEmitter(), { statusCode: 201, writableFinished: true });
    const trace = log.trace(req, res);
    trace('private-proof'); trace('body_received', { text: 'private-text' }); res.emit('finish'); res.emit('close');
    assert.deepEqual(read().events.map(row => row.event), ['started', 'body_received', 'response_finished']);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert(!/secret|private/.test(readFileSync(file, 'utf8')));
    for (let i = 0; i < 300; i++) trace('body_received');
    assert.equal(read().events.length, 256);
    time += 600001; trace('committed');
    assert.deepEqual(read().events.map(row => row.event), ['committed']);
    time += 3600000; log.close();
    assert.equal(read().enabled, false); assert.deepEqual(read().events, []);
    assert.throws(() => createPostDiagnostics({ file, until: 'invalid' }));
    const unavailable = createPostDiagnostics({ file: join(dir, 'absent', 'log'), until: new Date(Date.now() + 10000).toISOString() });
    unavailable.trace(req, res)('started'); unavailable.close();
  } finally { log.close(); rmSync(dir, { recursive: true }); }
});

test('real HTTP distinguishes preflight completion and interrupted upload', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aip-debug-http-')), file = join(dir, 'log.json');
  const log = createPostDiagnostics({ file, until: new Date(Date.now() + 60000).toISOString() });
  let received;
  const started = new Promise(resolve => { received = resolve; });
  const server = createServer((req, res) => {
    log.trace(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); }
    else { req.on('error', () => {}); received(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/posts`;
    assert.equal((await fetch(url, { method: 'OPTIONS' })).status, 204);
    const req = request(url, { method: 'POST', headers: { 'content-length': 1000 } });
    req.on('error', () => {}); req.write('partial private body'); await started; req.destroy();
    for (let i = 0; i < 100; i++) {
      if (JSON.parse(readFileSync(file)).events.some(row => row.event === 'connection_closed')) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const rows = JSON.parse(readFileSync(file)).events;
    assert(rows.some(row => row.kind === 'preflight' && row.event === 'response_finished' && row.status === 204));
    assert(rows.some(row => row.kind === 'post' && row.event === 'connection_closed'));
    assert(!rows.some(row => row.kind === 'post' && row.event === 'response_finished'));
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); log.close(); rmSync(dir, { recursive: true }); }
});
