import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLAIMS, EMPLOYERS } from '../../../protocol/claims.mjs';
import { TAG_VOCABULARY, addEmployerLabels, attributesForEmployerId, validAttributes, validTag, tagLabel } from '../../../protocol/tag-vocabulary.mjs';
import * as p from '../../../protocol/bbs.mjs';
import { CredentialStore } from '../../../server/credential-store.mjs';

await p.initialize();
const attrs = attributesForEmployerId(2);
test('vocabulary v2 keeps every v1 ID, retires one v1 employer, and adds new employers on unused IDs', () => {
  assert.equal(TAG_VOCABULARY.length, 39);
  assert.equal(new Set(TAG_VOCABULARY.map(tag => tag.id)).size, 39);
  const retired = 1024, byId = new Map(TAG_VOCABULARY.map(t => [t.id, t.label]));
  for (const claim of CLAIMS) assert.equal(byId.get(claim.bit), claim.label === 'Employer' ? undefined : claim.label);
  const legacy = new Set(CLAIMS.map(c => c.bit));
  for (const tag of TAG_VOCABULARY.filter(t => !legacy.has(t.id))) assert(tag.kind === 'employer' && tag.id > 2 ** 30 && Number.isSafeInteger(tag.id), tag.label);
  for (const employer of EMPLOYERS.filter(e => e.bit !== retired)) {
    const values = attributesForEmployerId(employer.bit);
    assert(validAttributes(values)); assert.equal(values[0], employer.parent); assert.equal(values[1], employer.bit);
    assert.equal(values.slice(2).reduce((mask, id) => mask | id, 0), employer.domains);
  }
  // Employer names are private until the server publishes a disclosable employer's label.
  assert.equal(tagLabel(2), 'Employer'); addEmployerLabels([[2, 'Example Lab'], [4, 'Not an employer']]);
  assert.equal(tagLabel(2), 'Example Lab'); assert.equal(tagLabel(4), 'AI safety');
  assert.deepEqual(attrs, [1, 2, 4, 8, 0]);
});
test('issuer, holder completion and verifier reject non-catalog tag values', () => {
  const secret = p.newIssuer(), config = p.configuration(secret), pending = p.newRequest(config, p.epochAt());
  const issued = p.issue(secret, pending.request, attrs), credential = p.finish(config, pending, issued);
  const post = { epoch: issued.epoch, board: 'agi', thread: '01'.repeat(16), text: 'Fixed IDs', idMode: 'thread', idContext: '0', nonce: '02'.repeat(32), tags: [[3, 2]] };
  const valid = p.present(config, credential, post);
  assert(p.verifyCurrent(config, valid));
  for (const value of ['Example', 'Example\u200b', 'Example\u200c', '\u202eExample', 'Example\0', 'Ｅxample', 'Exampl\u0301e', '2', 999, 2.5, 0, -0, null, {}, []]) {
    const attributes = [...attrs]; attributes[1] = value;
    assert.throws(() => p.issue(secret, pending.request, attributes));
    assert.throws(() => p.finish(config, pending, { ...issued, attributes }));
    assert.equal(p.verifyPresentation(config, { ...valid, post: { ...post, tags: [[3, value]] } }), false);
  }
  assert.equal(validTag(4, 8), false, 'domain IDs cannot change signed slot');
  for (const attributes of [[256, 2, 4, 8, 0], [1, 2, 8, 4, 0], [1, 2, 4, 8, 16], [1, 2, 0, 8, 0]]) {
    assert.equal(validAttributes(attributes), false);
    assert.throws(() => p.finish(config, pending, { ...issued, attributes }));
  }
  assert.equal(p.verifyPresentation({ ...config, tagSchema: '00'.repeat(32) }, valid), false);
  assert.throws(() => p.finish({ ...config, tagSchema: '00'.repeat(32) }, pending, issued));
});
test('raw-tag databases and changed protocol metadata fail closed', () => {
  const directory = mkdtempSync(join(tmpdir(), 'bbs-tag-schema-'));
  const legacyPath = join(directory, 'legacy.sqlite'), legacy = new DatabaseSync(legacyPath);
  legacy.exec('CREATE TABLE issuer(id INTEGER PRIMARY KEY, secret TEXT)'); legacy.close();
  assert.throws(() => new CredentialStore(legacyPath), /Legacy raw-tag/);
  const path = join(directory, 'current.sqlite'), store = new CredentialStore(path);
  store.db.prepare('UPDATE credential_protocol SET config=?').run('{}'); store.close();
  assert.throws(() => new CredentialStore(path), /vocabulary changed/);
});
