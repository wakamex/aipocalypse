import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = readFileSync(new URL('../app.mjs', import.meta.url), 'utf8');
const controls = source.slice(source.indexOf('function controls() {'), source.indexOf('\nfunction tags() {'));

test('revocation reminder starts hidden and opens settings without submitting the composer', () => {
  const reminder = html.match(/<span id="x-revoke"[^>]*hidden[^>]*>(.*?)<\/span>/s)?.[1];
  assert(reminder);
  assert.match(reminder, /href="https:\/\/x.com\/settings\/applications" target="_blank" rel="noopener noreferrer"/);
  assert.match(reminder, /Select Aipocalypse, then revoke access/);
  assert.match(reminder, /Posting keeps working/);
});

test('controls show revocation reminder only for a current verified X credential', () => {
  for (const [eligible, authMode, expectedHidden] of [[false, 'x', true], [true, 'x', false], [true, 'demo', true], [false, undefined, true]]) {
    const nodes = new Map();
    const $ = id => {
      if (!nodes.has(id)) nodes.set(id, { replaceChildren() {} });
      return nodes.get(id);
    };
    runInNewContext(controls + '\ncontrols();', {
      $, member: () => eligible, initialized: true, busy: false, updatePostingPreview() {}, postingPreview: { id: 'preview' },
      state: eligible ? { credential: { epoch: 1 } } : {}, route: {},
      config: authMode ? { authMode } : undefined, EPOCH_MS: 7776000000, epochAt: () => 1, active: true,
    });
    assert.equal($('x-revoke').hidden, expectedHidden);
  }
});
