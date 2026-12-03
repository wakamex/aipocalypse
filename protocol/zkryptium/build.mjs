import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const revision = '03b15310f25ffb60caa0d98e877e1683a970bf1a';
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, encoding: 'utf8' }).trim();
const vendor = join(root, 'vendor');
if (run('git', ['rev-parse', 'HEAD'], vendor) !== revision || run('git', ['status', '--porcelain', '--untracked-files=no'], vendor)) {
  throw Error('ZKryptium must match the clean, pinned submodule revision');
}
// Disk-backed scratch also works on hosts with a small /tmp.
const tmp = join(root, 'target', 'tmp'); mkdirSync(tmp, { recursive: true });
execFileSync('wasm-pack', ['build', '.', '--target', 'web', '--out-name', 'aipocalypse_bbs', '--release', '--no-pack', '--', '--locked'],
  { cwd: root, stdio: 'inherit', env: { ...process.env, TMPDIR: tmp } });
const hash = path => createHash('sha256').update(readFileSync(join(root, path))).digest('hex');
const files = ['Cargo.toml', 'Cargo.lock', 'src/lib.rs', 'pkg/aipocalypse_bbs.js', 'pkg/aipocalypse_bbs_bg.wasm'];
writeFileSync(join(root, 'pkg', 'build.json'), JSON.stringify({ revision, rust: run('rustc', ['--version']),
  wasmPack: run('wasm-pack', ['--version']), files: Object.fromEntries(files.map(path => [path, hash(path)])) }, null, 2) + '\n');
