import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { IssuanceBackup } from '../issuance-backup.mjs';
import { CredentialStore } from '../credential-store.mjs';
import * as p from '../../protocol/bbs.mjs';
await p.initialize();
test('acknowledged issuance recovers from independent encrypted records after local state is unavailable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'issuance-drill-'));
  const providers = [{ directory: join(dir, 'r2') }, { directory: join(dir, 'b2') }], key = randomBytes(32);
  const backup = new IssuanceBackup({ providers, key, scratch: join(dir, 'scratch'), local: true });
  let store = new CredentialStore(join(dir, 'original.sqlite'));
  const config = store.config, epoch = p.epochAt(), unlock = p.recoverySecret(), pending = p.newRequest(config, epoch);
  const vault = await p.seal(config, unlock, { pending }), issued = store.enroll('synthetic-account', pending.request, vault, [1, 2, 4, 8, 0]);
  await backup.persist(store, 'synthetic-account', epoch);
  for (const provider of providers) for (const file of readdirSync(provider.directory)) {
    const bytes = readFileSync(join(provider.directory, file));
    for (const value of ['synthetic-account', store.secret, unlock, pending.secret]) assert(!bytes.includes(Buffer.from(value)));
  }
  store.close(); renameSync(join(dir, 'original.sqlite'), join(dir, 'unavailable.sqlite'));
  const records = backup.records.bind(backup);
  backup.records = async provider => {
    const listed = await records(provider);
    return provider === providers[0] ? listed.map(item => ({ ...item, read: async () => { throw Error('Synthetic transport unavailable after listing'); } })) : listed;
  };
  await assert.rejects(() => backup.restore(join(dir, 'refused.sqlite'), config), /Fence/);
  await backup.restore(join(dir, 'restored.sqlite'), config, { oldWriterFenced: true });
  store = new CredentialStore(join(dir, 'restored.sqlite'));
  assert.deepEqual(store.recover('synthetic-account'), issued);
  assert.deepEqual(store.enroll('synthetic-account', pending.request, vault, [1, 2, 4, 8, 0]), issued);
  assert.throws(() => store.enroll('synthetic-account', p.newRequest(config, epoch).request, vault, [1, 2, 4, 8, 0]), /Already enrolled/);
  const recovered = await p.open(config, unlock, store.recover('synthetic-account').vault);
  assert.deepEqual(p.finish(config, recovered.pending, issued.response), p.finish(config, pending, issued.response));
  store.close();
});
test('partial remote failure blocks acknowledgement; an exact retry finishes both backups', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'issuance-failure-')), bad = join(dir, 'blocked'); writeFileSync(bad, 'not a directory');
  const providers = [{ directory: join(dir, 'a') }, { directory: bad }];
  const backup = new IssuanceBackup({ providers, key: randomBytes(32), scratch: join(dir, 'scratch'), local: true });
  const store = new CredentialStore(join(dir, 'state.sqlite')), epoch = p.epochAt(), pending = p.newRequest(store.config, epoch);
  const vault = await p.seal(store.config, p.recoverySecret(), { pending });
  const result = store.enroll('alice', pending.request, vault, [1, 2, 4, 8, 0]);
  await assert.rejects(() => backup.persist(store, 'alice', epoch), /backup unavailable/);
  renameSync(bad, join(dir, 'old-blocker')); mkdirSync(bad);
  assert.deepEqual(store.enroll('alice', pending.request, vault, [1, 2, 4, 8, 0]), result);
  await backup.persist(store, 'alice', epoch);
  await backup.restore(join(dir, 'restored.sqlite'), store.config, { oldWriterFenced: true });
  const restored = new CredentialStore(join(dir, 'restored.sqlite')); assert.deepEqual(restored.recover('alice'), result);
  restored.close(); store.close();
});
