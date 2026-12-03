import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareRelease, readRelease, buildRelease } from '../release.mjs';
import { serve } from '../serve.mjs';
import { configuration, newIssuer } from '../../../protocol/bbs.mjs';
import { checkReleaseConfiguration, epochAt, sameConfiguration } from '../../../protocol/credential-policy.mjs';

test('explicit release pin survives restarts, refuses overwrite and rejects another database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bbs-release-')), dbPath = join(dir, 'state.sqlite'), releasePath = join(dir, 'release.json');
  await assert.rejects(() => serve({ dbPath, releasePath }), /ENOENT/);
  await prepareRelease(dbPath, releasePath);
  assert.equal(statSync(dbPath).mode & 0o077, 0);
  const pinned = await readRelease(releasePath);
  await assert.rejects(() => prepareRelease(dbPath, releasePath), /EEXIST/);
  const other = join(dir, 'other.sqlite');
  await prepareRelease(other, join(dir, 'other.json'));
  await assert.rejects(() => serve({ dbPath: other, releasePath }), /does not match/);
  const now = Date.now();
  checkReleaseConfiguration({ config: pinned, epoch: epochAt(now) }, pinned, now);
  assert.throws(() => checkReleaseConfiguration({ config: configuration(newIssuer()), epoch: epochAt(now) }, pinned, now), /frontend release/);
  assert.throws(() => checkReleaseConfiguration({ config: pinned, epoch: epochAt(now) + 1 }, pinned, now), /calendar/);
  assert(sameConfiguration(Object.fromEntries(Object.entries(pinned).reverse()), pinned));
  assert(!sameConfiguration({ ...pinned, extra: 1 }, pinned));
});

test('real Vite build embeds the explicit public key without an API or private database copy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bbs-build-')), releasePath = join(dir, 'release.json');
  await prepareRelease(join(dir, 'state.sqlite'), releasePath);
  const pinned = await readRelease(releasePath), outDir = join(dir, 'build');
  await buildRelease(releasePath, outDir);
  const files = readdirSync(outDir, { recursive: true }).filter(name => name.endsWith('.js'));
  const main = files.map(name => readFileSync(join(outDir, name), 'utf8')).find(text => text.includes(pinned.publicKey));
  assert(main, 'release public key must be a literal in the built browser code');
  assert(main.includes('does not match this frontend release'));
  assert(!main.includes('virtual:bbs-release'));
  assert(!readdirSync(outDir, { recursive: true }).some(name => /\.sqlite|release\.json|private\//.test(name)));
});
