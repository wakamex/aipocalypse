import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as protocol from '../../protocol/bbs.mjs';
import { CredentialStore } from '../../server/credential-store.mjs';

await protocol.initialize();

const now = 200 * protocol.EPOCH_MS + 1000;
const epoch = protocol.epochAt(now);
const directory = mkdtempSync(join(tmpdir(), 'aip-bbs-audit-'));
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
const results = [];
const record = (name, result) => results.push({ name, result });
const post = (text, nonce, tags = [], idContext = '0') => ({
  epoch,
  board: 'agi',
  thread: '11'.repeat(16),
  text,
  idMode: 'saved',
  idContext,
  nonce,
  tags,
});

{
  const store = new CredentialStore(join(directory, 'primary.sqlite'));
  const pending = protocol.newRequest(epoch);
  const unlock = protocol.recoverySecret();
  const vault = await protocol.seal(store.config, unlock, { pending });
  const attributes = ['class-a', 'Shared Lab', 'research', ''];
  const first = store.enroll('account-a', pending.request, vault, attributes, now);
  assert.deepEqual(store.enroll('account-a', pending.request, vault, attributes, now), first);
  assert.throws(
    () => store.enroll('account-a', protocol.newRequest(epoch).request, vault, attributes, now),
    /Already enrolled/,
  );
  assert.throws(() => protocol.validateRequest({ ...pending.request, proof: '00' }));
  record('account/epoch duplicate boundary', 'exact retry returned the first response; a different request and an invalid possession proof were rejected');
  store.close();
}

{
  const store = new CredentialStore(join(directory, 'privacy.sqlite'));
  const issued = [];
  for (const [account, uniqueTag] of [['account-a', 'Research\u200b'], ['account-b', 'Research\u200c']]) {
    const pending = protocol.newRequest(epoch);
    const vault = await protocol.seal(store.config, protocol.recoverySecret(), { pending });
    const response = store.enroll(account, pending.request, vault, ['class-a', uniqueTag, 'research', ''], now).response;
    issued.push({ account, uniqueTag, pending, credential: protocol.finish(store.config, pending, response) });
  }

  for (const [index, item] of issued.entries()) {
    const envelope = protocol.present(store.config, item.credential, post(`hidden-${index}`, String(index + 1).padStart(64, '0')));
    store.accept(envelope, now);
  }
  const hiddenArchive = JSON.stringify(store.archive());
  for (const item of issued) {
    assert(!hiddenArchive.includes(item.account));
    assert(!hiddenArchive.includes(item.pending.request.commitment));
    assert(!hiddenArchive.includes(item.uniqueTag));
  }
  record('tree-free public transcript', 'account, issuance commitment, and undisclosed unique tags were absent from the public archive');

  const tagged = issued[0];
  const taggedEnvelope = protocol.present(
    store.config,
    tagged.credential,
    post('tagged', '03'.repeat(32), [[3, tagged.uniqueTag]]),
  );
  store.accept(taggedEnvelope, now);
  const matchingAccounts = store.db.prepare('SELECT account,response FROM issuance').all()
    .filter(row => JSON.parse(row.response).attributes.includes(taggedEnvelope.post.tags[0][1]))
    .map(row => row.account);
  assert.deepEqual(matchingAccounts, ['account-a']);
  assert.equal(issued[0].uniqueTag.replace(/\p{Cf}/gu, ''), issued[1].uniqueTag.replace(/\p{Cf}/gu, ''));
  assert.notEqual(issued[0].uniqueTag, issued[1].uniqueTag);
  record('issuer-assigned tag watermark', 'two tags with the same visible letters had distinct raw strings, and the disclosed raw value uniquely matched one account in retained issuance records');

  const repeat = protocol.present(store.config, tagged.credential, post('repeat', '04'.repeat(32)));
  const rerandomized = protocol.present(store.config, tagged.credential, post('repeat', '04'.repeat(32)));
  assert.notEqual(repeat.proof, rerandomized.proof);
  assert.equal(repeat.pseudonym, rerandomized.pseudonym);
  assert.notEqual(repeat.pseudonym, protocol.present(store.config, tagged.credential, post('other ID', '05'.repeat(32), [], '1')).pseudonym);
  record('presentation randomization and intentional IDs', 'proof bytes changed; the selected saved ID stayed stable; another slot produced a different ID');
  store.close();
}

{
  const issuerA = protocol.newIssuer();
  const issuerB = protocol.newIssuer();
  const configA = protocol.configuration(issuerA);
  const configB = protocol.configuration(issuerB);
  const holder = protocol.newRequest(epoch);
  const attributes = ['class-a', 'Shared Lab', 'research', ''];
  const credentialA = protocol.finish(configA, holder, protocol.issue(issuerA, holder.request, attributes));
  const credentialB = protocol.finish(configB, holder, protocol.issue(issuerB, holder.request, attributes));
  const envelopeA = protocol.present(configA, credentialA, post('issuer A', '06'.repeat(32)));
  const envelopeB = protocol.present(configB, credentialB, post('issuer B', '07'.repeat(32)));
  assert.equal(envelopeA.pseudonym, envelopeB.pseudonym);
  assert.equal(protocol.verifyPresentation(configA, envelopeB), false);
  record('issuance and posting-ID issuer scope', 'the same blind request was accepted under two issuer keys, and its saved-ID pseudonym was identical under both keys, although presentation proofs remained key-bound');
}

{
  const baseline = join(directory, 'baseline.sqlite');
  const primary = join(directory, 'after.sqlite');
  const stale = join(directory, 'stale.sqlite');
  const initial = new CredentialStore(baseline);
  const config = initial.config;
  initial.close();
  copyFileSync(baseline, primary);
  copyFileSync(baseline, stale);

  const firstStore = new CredentialStore(primary);
  const secondStore = new CredentialStore(stale);
  const firstPending = protocol.newRequest(epoch);
  const secondPending = protocol.newRequest(epoch);
  const attributes = ['class-a', 'Shared Lab', 'research', ''];
  const firstVault = await protocol.seal(config, protocol.recoverySecret(), { pending: firstPending });
  const secondVault = await protocol.seal(config, protocol.recoverySecret(), { pending: secondPending });
  const firstResponse = firstStore.enroll('account-a', firstPending.request, firstVault, attributes, now).response;
  const secondResponse = secondStore.enroll('account-a', secondPending.request, secondVault, attributes, now).response;
  const firstCredential = protocol.finish(config, firstPending, firstResponse);
  const secondCredential = protocol.finish(config, secondPending, secondResponse);
  assert(protocol.verifyCurrent(config, protocol.present(config, firstCredential, post('first', '08'.repeat(32))), now));
  assert(protocol.verifyCurrent(config, protocol.present(config, secondCredential, post('second', '09'.repeat(32))), now));
  assert.notEqual(firstPending.secret, secondPending.secret);
  record('stale private-state rollback', 'two independent credentials for one account/epoch verified after issuance continued from two copies of the same pre-issuance database');
  firstStore.close();
  secondStore.close();
}

console.log(JSON.stringify({ passed: results.length, results }, null, 2));
