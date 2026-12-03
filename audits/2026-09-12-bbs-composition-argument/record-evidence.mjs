// Read-only source and dependency inventory. No cryptographic execution.
// Run from the repository root. BBS_SOURCE_CACHE optionally selects existing public sources.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const baselinePath = 'audits/2026-09-11-bbs-adversarial-framework/provenance/source-manifest.json';
const baselineBytes = readFileSync(baselinePath);
const baseline = JSON.parse(baselineBytes);
const tracked = git('ls-files', 'AGENTS.md', 'package.json', 'package-lock.json', 'protocol', 'prototype/bbs', 'server/credential-store.mjs').split('\n').filter(Boolean);
const files = Object.fromEntries(tracked.map(path => [path, sha256(readFileSync(path))]));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const walk = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const path = join(directory, entry.name);
  return entry.isDirectory() ? walk(path) : [path];
});
const dependencies = baseline.npm.map(pkg => {
  const directory = pkg.name === '@docknetwork/crypto-wasm' ? 'node_modules/crypto-wasm-new' : 'node_modules/@docknetwork/crypto-wasm-ts';
  const expected = new Set(pkg.files.map(file => join(directory, file.path)));
  const differences = pkg.files.filter(file => sha256(readFileSync(join(directory, file.path))) !== file.sha256).map(file => file.path);
  const extra = walk(directory).filter(path => !expected.has(path));
  const selected = lock.packages[directory];
  return { name: pkg.name, version: pkg.version, files_checked: pkg.files.length, differences, extra_files: extra, lock_matches: selected.version === pkg.version && selected.integrity === pkg.dist.integrity && selected.resolved === pkg.dist.tarball };
});

const publicSourcePaths = [
  'crypto/bbs_plus/src/proof.rs',
  'crypto/bbs_plus/src/signature.rs',
  'crypto/bbs_plus/src/setup.rs',
  'crypto/proof_system/src/prover.rs',
  'crypto/proof_system/src/verifier.rs',
  'crypto/proof_system/src/proof_spec.rs',
  'crypto/proof_system/src/sub_protocols/schnorr.rs',
  'crypto/proof_system/src/sub_protocols/bbs_plus.rs',
  'crypto/schnorr_pok/src/lib.rs',
  'crypto/utils/src/hashing_utils.rs',
  'crypto/utils/src/transcript.rs',
  'crypto-wasm/src/composite_proof_system/mod.rs',
  'crypto-wasm/src/utils.rs',
  'crypto-wasm/src/bbs_plus.rs',
  'crypto-wasm-ts/src/Pseudonym.ts',
  'crypto-wasm-ts/src/composite-proof/proof.ts',
  'crypto-wasm-ts/src/composite-proof/statement.ts',
];
const cache = process.env.BBS_SOURCE_CACHE;
const sources = cache ? Object.fromEntries(publicSourcePaths.map(path => [path, sha256(readFileSync(join(cache, path)))])) : null;
const result = {
  checked_at: new Date().toISOString(),
  head: git('rev-parse', 'HEAD'),
  node: process.version,
  tracked_source_diff: git('diff', '--name-only', 'HEAD', '--', ...tracked),
  baseline_manifest: baselinePath,
  baseline_manifest_sha256: sha256(baselineBytes),
  application_files: files,
  dependencies,
  candidate_source_files: sources,
};
console.log(JSON.stringify(result, null, 2));
if (result.tracked_source_diff || dependencies.some(pkg => pkg.differences.length || pkg.extra_files.length || !pkg.lock_matches)) process.exitCode = 1;
