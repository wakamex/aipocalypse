// Match positive fixture output bytes to quoted hex values in pinned IETF text.
// This checks output provenance, not completeness or correctness of draft inputs.
// node check-inline-vectors.mjs ZKRYPTIUM_ROOT BLIND02_TEXT NYM03_TEXT
import {readFile, readdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [root, blindText, nymText] = process.argv.slice(2).map(resolvePath => resolve(resolvePath));
const records = [];
const sources = [];
for (const [family, textPath, kinds] of [
  ['fixture_data_blind', blindText, ['signature', 'proof']],
  ['fixture_data_nym', nymText, ['nymCommit', 'nymSignature', 'nymProof']]
]) {
  const raw = await readFile(textPath, 'utf8');
  const cleaned = raw.split('\n').filter(line => !/^(Kalos|Looker|Internet-Draft)/.test(line.trim())).join('\n');
  const values = new Set([...cleaned.matchAll(/["']([0-9a-fA-F\s]+)["']/g)].map(match => match[1].replace(/\s/g, '').toLowerCase()));
  sources.push({family, sha256: createHash('sha256').update(raw).digest('hex'), quotedHexValues: values.size});
  for (const suite of ['bls12-381-sha-256', 'bls12-381-shake-256']) {
    for (const kind of kinds) {
      const dir = join(root, 'fixture_data', family, suite, kind);
      for (const file of (await readdir(dir)).sort()) {
        if (!file.endsWith('.json')) continue;
        const f = JSON.parse(await readFile(join(dir, file), 'utf8'));
        if (f.result?.valid !== true) continue;
        const field = kind === 'nymCommit' ? 'commitmentWithProof' : kind.toLowerCase().includes('signature') ? 'signature' : 'proof';
        const value = f[field];
        if (typeof value !== 'string') throw new Error(`Missing ${field} in ${file}`);
        records.push({family, suite, kind, file, field, matched: values.has(value.toLowerCase())});
      }
    }
  }
}
console.log(JSON.stringify({sources, summary: {checked: records.length, matched: records.filter(r => r.matched).length}, records}, null, 2));
