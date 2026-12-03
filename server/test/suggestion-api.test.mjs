import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { prepareRelease } from '../../prototype/bbs/release.mjs';
import { suggestionReport } from '../eligibility-suggestions.mjs';

test('real API restricts suggestions to open test, records dedup privately and ignores spoofed headers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aip-suggestions-'));
  const dbPath = join(dir, 'writer.sqlite'), release = join(dir, 'release.json');
  await prepareRelease(dbPath, release);
  writeFileSync(join(dir, 'key'), 'ab'.repeat(32));
  writeFileSync(join(dir, 'backups.json'), JSON.stringify({ providers: [{ directory: join(dir, 'a') }, { directory: join(dir, 'b') }], keyFile: join(dir, 'key') }));
  for (const policy of ['open-test', 'curated']) {
    const listener = createServer(); await new Promise(r => listener.listen(0, '127.0.0.1', r));
    const port = listener.address().port; await new Promise(r => listener.close(r));
    const origin = `http://127.0.0.1:${port}`, frontend = 'http://localhost:5173';
    const child = spawn(process.execPath, [new URL('../server.mjs', import.meta.url).pathname], { cwd: dir, env: { ...process.env, AUTH_MODE: 'demo', ENROLLMENT_POLICY: policy, PORT: String(port), PUBLIC_ORIGIN: origin, X_CALLBACK: '', FRONTEND_ORIGINS: frontend, DB_PATH: dbPath, BBS_RELEASE: release, ISSUANCE_BACKUP_FILE: join(dir, 'backups.json'), PUBLIC_STORES_FILE: '', MANIFEST_KEY_FILE: '', PUBLIC_DATA_DIR: join(dir, 'public'), SUGGESTION_PROXY_IP: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; child.stdout.on('data', b => output += b); child.stderr.on('data', b => output += b);
    try {
      let ready = false;
      for (let i = 0; i < 100; i++) {
        assert.equal(child.exitCode, null, output);
        try { ready = (await fetch(origin + '/api/config')).ok; } catch {}
        if (ready) break;
        await new Promise(r => setTimeout(r, 50));
      }
      assert(ready, output);
      const submit = (account, headers = {}) => fetch(origin + '/api/eligibility-suggestions', { method: 'POST', headers: { Origin: frontend, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ account }) });
      if (policy === 'curated') { assert.equal((await submit('example')).status, 404); continue; }
      for (const account of ['@Example', 'https://x.com/EXAMPLE']) {
        const r = await submit(account, { 'X-Real-IP': '192.0.2.7', 'X-Forwarded-For': '192.0.2.8' });
        assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true, handle: 'example' });
      }
      assert.equal((await submit('bad', { Origin: 'https://unapproved.example' })).status, 400);
      assert.equal((await submit('bad', { Cookie: 'session=secret' })).status, 400);
      assert.equal((await submit('a'.repeat(600))).status, 400);
      assert.equal((await submit('https://x.com/a/status/123')).status, 400);
      assert.equal((await fetch(origin + '/api/eligibility-suggestions')).status, 404);
      const db = new DatabaseSync(dbPath, { readOnly: true });
      try {
        const report = suggestionReport(db);
        assert.equal(report.length, 1); assert.equal(report[0].unique_ips, 1); assert.equal(report[0].submissions, 2);
        assert.equal(db.prepare('SELECT ip FROM eligibility_suggestions').get().ip, '127.0.0.1');
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bbs_posts').get().n, 0);
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM issuance').get().n, 0);
      } finally { db.close(); }
    } finally {
      if (child.exitCode === null) { const exit = once(child, 'exit'); child.kill('SIGTERM'); await exit; }
    }
  }
});
