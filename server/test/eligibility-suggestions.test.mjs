import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { xHandle, canonicalIP, suggestionIP, initializeSuggestions, saveSuggestion, suggestionReport } from '../eligibility-suggestions.mjs';

test('handles and profile URLs normalize without accepting post links or other hosts', () => {
  for (const input of [' Test_Account ', '@TEST_Account', 'https://x.com/Test_Account', 'https://twitter.com/Test_Account/?s=21', 'x.com/Test_Account']) assert.equal(xHandle(input), 'test_account');
  for (const input of ['', 'https://x.com/a/status/1', 'https://x.com.evil.test/a', 'https://evil.test/a', 'javascript:alert(1)', 'https://x.com@evil.test/a', 'a'.repeat(16), '@a b', 'https://x.com/home']) assert.throws(() => xHandle(input));
});
test('IP normalization and explicitly trusted loopback proxy prevent spoofed dedup keys', () => {
  assert.equal(canonicalIP('::ffff:192.0.2.1'), '192.0.2.1');
  assert.equal(canonicalIP('2001:0db8:0:0:0:0:0:1'), '2001:db8::1');
  const request = { socket: { remoteAddress: '192.0.2.1' }, headers: { 'x-real-ip': '192.0.2.2', 'x-forwarded-for': '192.0.2.3' } };
  assert.equal(suggestionIP(request), '192.0.2.1');
  assert.throws(() => suggestionIP(request, true));
  request.socket.remoteAddress = '127.0.0.1';
  assert.equal(suggestionIP(request, true), '192.0.2.2');
  for (const value of [undefined, '192.0.2.1, 192.0.2.2', ['192.0.2.1'], 'bad']) { request.headers['x-real-ip'] = value; assert.throws(() => suggestionIP(request, true)); }
});
test('dedup counts unique IPs per handle and retains repeated submission totals', () => {
  const db = new DatabaseSync(':memory:');
  try {
    initializeSuggestions(db);
    saveSuggestion(db, '@Example', '192.0.2.1');
    saveSuggestion(db, 'https://x.com/example', '::ffff:192.0.2.1');
    saveSuggestion(db, 'EXAMPLE', '192.0.2.2');
    saveSuggestion(db, 'another', '192.0.2.1');
    const report = suggestionReport(db);
    assert.equal(report[0].handle, 'example'); assert.equal(report[0].unique_ips, 2); assert.equal(report[0].submissions, 3);
    assert.equal(report[1].unique_ips, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM eligibility_suggestions').get().n, 3);
  } finally { db.close(); }
});
