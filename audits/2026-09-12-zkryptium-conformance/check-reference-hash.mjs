// Benign API-contract check using a fixed public message and domain.
// node check-reference-hash.mjs DIGITALBAZAAR_ROOT
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root = resolve(process.argv[2]);
const load = path => import(pathToFileURL(join(root, path)).href);
const {bls12_381} = await load('node_modules/@noble/curves/bls12-381.js');
const {CIPHERSUITES} = await load('lib/bbs/ciphersuites.js');
const {shake256} = await load('node_modules/@noble/hashes/sha3.js');
const msg = new TextEncoder().encode('public conformance check');
const dst = new TextEncoder().encode('public-conformance-check-domain');
const declared = CIPHERSUITES.BLS12381_SHAKE256.hash_to_curve_g1(msg, dst);
const defaultHash = bls12_381.G1.hashToCurve(msg, {DST: dst});
const explicitXof = bls12_381.G1.hashToCurve(msg, {DST: dst, expand: 'xof', k: 128, hash: shake256});
const files = ['node_modules/.package-lock.json', 'lib/bbs/ciphersuites.js',
  'node_modules/@noble/curves/abstract/hash-to-curve.js',
  'node_modules/@noble/curves/bls12-381.js'];
const hashes = {};
for (const file of files) hashes[file] = createHash('sha256').update(await readFile(join(root, file))).digest('hex');
console.log(JSON.stringify({
  curvesVersion: JSON.parse(await readFile(join(root, 'node_modules/@noble/curves/package.json'))).version,
  hashesVersion: JSON.parse(await readFile(join(root, 'node_modules/@noble/hashes/package.json'))).version,
  defaultExpand: bls12_381.G1.defaults.expand,
  declaredShakeMatchesDefault: declared.equals(defaultHash),
  explicitXofMatchesDefault: explicitXof.equals(defaultHash), hashes
}, null, 2));
