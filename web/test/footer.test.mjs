import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('both pages identify the application, cryptography fork and explanation without placeholder links', () => {
  for (const name of ['index.html', 'how-it-works.html']) {
    const html = readFileSync(new URL('../' + name, import.meta.url), 'utf8');
    const footer = html.match(/<footer>(.*?)<\/footer>/s)?.[1];
    assert(footer);
    assert(footer.includes('href="https://github.com/wakamex/aipocalypse" rel="noreferrer">Source: Aipocalypse'));
    assert(footer.includes('href="https://github.com/wakamex/zkryptium" rel="noreferrer">Cryptography: ZKryptium'));
    assert(footer.includes('href="/how-it-works.html"'));
    assert(!footer.includes('REPO_URL'));
    if (name === 'index.html') assert(footer.includes('id="archive"'));
  }
});
