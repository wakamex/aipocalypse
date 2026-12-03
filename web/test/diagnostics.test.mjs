import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDiagnostics, sanitize, resourceMetrics, serverMetrics } from '../diagnostics.mjs';

test('transfer metrics distinguish observable local cache from network and unavailable data', () => {
  assert.equal(resourceMetrics().cache, 'unknown');
  assert.equal(resourceMetrics({ transferSize: 0, decodedBodySize: 0 }).cache, 'unknown');
  assert.equal(resourceMetrics({ transferSize: 0, decodedBodySize: 512, encodedBodySize: 256 }).cache, 'local-cache');
  assert.equal(resourceMetrics({ transferSize: 300, decodedBodySize: 512, encodedBodySize: 256 }).cache, 'network');
  assert.deepEqual(serverMetrics('verify;dur=12.5, publish;dur=45, private;desc="secret"'), { verifyMs: 12.5, publishMs: 45 });
});

test('diagnostics allow only fixed events, numeric measurements and enumerated labels', () => {
  assert.deepEqual(sanitize('download.done', { resource: 'g1', bytes: 2097152 }), { event: 'download.done', resource: 'g1', bytes: 2097152 });
  assert.deepEqual(sanitize('api.done', { ms: 12.7, httpStatus: 409, operation: 'posts', reason: 'quota_changed', text: 'private draft', secret: 'private key', url: 'https://x.com/?code=secret', resource: 'private account', bytes: Infinity }), { event: 'api.done', ms: 13, httpStatus: 409, operation: 'posts', reason: 'quota_changed' });
  assert.equal(sanitize('private draft'), null);
});
test('diagnostics survive reload, remain bounded, clear, and tolerate unavailable storage', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  let time = 1000;
  const log = createDiagnostics(storage, () => time);
  time += 40; log.record('submit.retry', { attempt: 2, secret: 'never stored' });
  assert(!JSON.stringify([...values]).includes('never stored'));
  const reloaded = createDiagnostics(storage, () => time);
  assert.deepEqual(reloaded.export().events, [{ event: 'submit.retry', attempt: 2, t: 40 }]);
  for (let i = 0; i < 600; i++) reloaded.record('page.ready');
  assert.equal(reloaded.export().events.length, 500);
  reloaded.clear(); assert.deepEqual(reloaded.export().events, []);
  const memory = createDiagnostics(undefined); memory.record('page.ready'); assert.equal(memory.export().events.length, 1);
});
