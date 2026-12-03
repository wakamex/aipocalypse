import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postingIdClass } from '../id-color.mjs';

test('ID colors are stable and depend only on the visible ID', () => {
  assert.equal(postingIdClass('a70d6292511a'), postingIdClass('a70d6292511a' + 'ff'.repeat(42)));
  assert.equal(postingIdClass(''), '');
  assert.equal(postingIdClass(undefined), '');
  assert.equal(new Set(Array.from({ length: 8 }, (_, i) => postingIdClass(i.toString(16).padStart(12, '0')))).size, 8);
});

test('every ID color has at least 4.5:1 contrast on page and composer backgrounds', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const colors = [...css.matchAll(/\.id-color-\d+ \{ color: (#[0-9a-f]{6}); \}/g)].map(m => m[1]);
  assert.equal(colors.length, 8);
  const luminance = hex => hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const color of colors) for (const background of ['#f3f1e9', '#faf9f4', '#e8eddf']) {
    const contrast = (luminance(background) + 0.05) / (luminance(color) + 0.05);
    assert(contrast >= 4.5, `${color} on ${background}: ${contrast}`);
  }
});
