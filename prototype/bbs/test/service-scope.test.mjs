import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../../../protocol/bbs.mjs';
import { AIPOCALYPSE_SERVICE_ID } from '../../../protocol/service-identity.mjs';
import { attributesForEmployerId } from '../../../protocol/tag-vocabulary.mjs';

await p.initialize();
const otherForum = '941b07e6-0ee0-4a2b-9019-b8b94eeec2c6';
const attributes = attributesForEmployerId(2);
const epoch = p.epochAt();
const post = { epoch, board: 'agi', thread: '01'.repeat(16), text: 'Service scope', idMode: 'saved', idContext: '0', nonce: '02'.repeat(32), tags: [] };
function enroll(secret, config, holder, entropy) {
  const pending = p.newRequest(config, epoch, holder);
  const response = p.issue(secret, pending.request, attributes, config.serviceId, entropy);
  return { pending, response, credential: p.finish(config, pending, response) };
}
test('draft commitment proves the hidden input; issuance signature binds forum, issuer and epoch', () => {
  const secret = p.newIssuer(), config = p.configuration(secret), pending = p.newRequest(config, epoch);
  assert.equal(config.serviceId, AIPOCALYPSE_SERVICE_ID);
  p.validateRequest(config, pending.request);
  const otherKey = p.newIssuer(), rotated = p.configuration(otherKey);
  // The standard commitment transcript has no application header. Authorization
  // comes from authenticated issuance and the signature, not request uniqueness.
  p.validateRequest(rotated, pending.request);
  const issued = p.issue(secret, pending.request, attributes);
  p.finish(config, pending, issued);
  assert.throws(() => p.finish(rotated, pending, issued));
  assert.throws(() => p.finish({ ...config, serviceId: otherForum }, pending, issued));
  assert.throws(() => p.finish(config, { ...pending, request: { ...pending.request, epoch: epoch + 1 } }, issued));
  assert.throws(() => p.newRequest({ ...config, serviceId: 'https://example.invalid' }, epoch), /forum identifier/);
});
test('same-forum key rotation preserves saved, thread and rolled IDs after reissuance', () => {
  const oldKey = p.newIssuer(), oldConfig = p.configuration(oldKey), old = enroll(oldKey, oldConfig);
  const newKey = p.newIssuer(), newConfig = p.configuration(newKey), renewed = enroll(newKey, newConfig, old.pending.secret, old.response.issuerEntropy);
  assert.notEqual(oldConfig.publicKey, newConfig.publicKey);
  for (const scope of [post, { ...post, idMode: 'thread' }, { ...post, idMode: 'thread', idContext: '3' }]) {
    const before = p.present(oldConfig, old.credential, scope), after = p.present(newConfig, renewed.credential, scope);
    assert.equal(before.pseudonym, after.pseudonym);
    assert(p.verifyPresentation(oldConfig, before)); assert(p.verifyPresentation(newConfig, after));
    assert.equal(p.verifyPresentation(newConfig, before), false);
    assert.equal(p.verifyPresentation(oldConfig, after), false);
  }
  // No URL enters public cryptographic configuration: moving a host retains these bytes.
  assert.deepEqual(p.configuration(oldKey), oldConfig);
});
test('different forums isolate IDs and credentials even with the same issuer and holder secrets', async () => {
  const secret = p.newIssuer(), config = p.configuration(secret), original = enroll(secret, config);
  const otherConfig = p.configuration(secret, otherForum), other = enroll(secret, otherConfig, original.pending.secret, original.response.issuerEntropy);
  for (const scope of [post, { ...post, idMode: 'thread' }, { ...post, idMode: 'thread', idContext: '3' }]) {
    const left = p.present(config, original.credential, scope), right = p.present(otherConfig, other.credential, scope);
    assert.notEqual(left.pseudonym, right.pseudonym);
    assert(p.verifyPresentation(config, left)); assert(p.verifyPresentation(otherConfig, right));
    assert.equal(p.verifyPresentation({ ...config, serviceId: otherForum }, left), false);
    assert.equal(p.verifyPresentation(otherConfig, p.present(otherConfig, original.credential, scope)), false, 'credential authorization itself is forum-scoped');
  }
  const response = p.issue(secret, original.pending.request, attributes);
  assert.throws(() => p.finish(otherConfig, original.pending, response));
  const unlock = p.recoverySecret(), vault = await p.seal(config, unlock, original.pending);
  await assert.rejects(() => p.open(otherConfig, unlock, vault));
});
