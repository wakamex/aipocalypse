import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../../../protocol/bbs.mjs';
import { sameConfiguration } from '../../../protocol/credential-policy.mjs';

await p.initialize();
const config = p.configuration(p.newIssuer());
const reordered = Object.fromEntries(Object.entries(config).reverse());
const secret = p.recoverySecret(), data = { pending: { secret: 'synthetic holder data' } };
test('versioned recovery authenticates equivalent configurations independently of property order', async () => {
  assert(sameConfiguration(reordered, config));
  for (const original of [config, reordered]) {
    const vault = await p.seal(original, secret, data);
    assert.equal(vault.version, 1);
    assert.deepEqual(await p.open(config, secret, vault), data);
    assert.deepEqual(await p.open(reordered, secret, vault), data);
    await assert.rejects(() => p.open(p.configuration(p.newIssuer()), secret, vault));
    await assert.rejects(() => p.open(config, p.recoverySecret(), vault));
    await assert.rejects(() => p.open(config, secret, { ...vault, version: 3 }), /Unsupported/);
    const { version, ...withoutVersion } = vault;
    await assert.rejects(() => p.open(config, secret, withoutVersion), /Unexpected fields/);
  }
});
