import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetBrowserState, prepareBrowserState, TEST_DATA_VERSION } from '../reset-browser.mjs';
test('explicit reset clears credential and rollback checkpoints, leaving unrelated storage intact', () => {
  const data = new Map([['aipocalypse-browser-bbs-v1', 'credential'], ['aip-bbs-seen-generation', '20'], ['aip-bbs-seen-index', 'index'], ['unrelated', 'keep']]);
  resetBrowserState({ removeItem: key => data.delete(key) });
  assert.deepEqual([...data], [['unrelated', 'keep']]);
});
test('explicit test version retires old state once, preserving rollback checks thereafter', () => {
  const data = new Map([['aipocalypse-browser-bbs-v1', JSON.stringify({ pendingEnrollment: 'old' })], ['aip-bbs-seen-generation', '100']]);
  const storage = { getItem: key => data.get(key) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  const config = { version: 1, serviceId: 'forum', tagSchema: 'tags', publicKey: 'new' };
  assert.equal(prepareBrowserState(storage, config), true);
  assert.equal(storage.getItem('aipocalypse-test-data-version'), String(TEST_DATA_VERSION));
  assert.equal(storage.getItem('aip-bbs-seen-generation'), null);
  assert.match(storage.getItem(`aipocalypse-before-test-reset-${TEST_DATA_VERSION}`), /old/);
  storage.setItem('aip-bbs-seen-generation', '200');
  assert.equal(prepareBrowserState(storage, config), false);
  assert.equal(storage.getItem('aip-bbs-seen-generation'), '200');
});
test('a credential from the current issuer survives introducing the reset version', () => {
  const config = { version: 1, serviceId: 'forum', tagSchema: 'tags', publicKey: 'new' };
  const data = new Map([['aipocalypse-browser-bbs-v1', JSON.stringify({ config, credential: 'keep' })], ['aip-bbs-seen-generation', '10']]);
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  assert.equal(prepareBrowserState(storage, config), false);
  assert.match(storage.getItem('aipocalypse-browser-bbs-v1'), /keep/);
  assert.equal(storage.getItem('aip-bbs-seen-generation'), '10');
});
