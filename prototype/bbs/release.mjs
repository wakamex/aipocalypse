import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { initialize, validateConfiguration } from '../../protocol/bbs.mjs';
import { AIPOCALYPSE_SERVICE_ID } from '../../protocol/service-identity.mjs';
import { CredentialStore } from '../../server/credential-store.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const defaultDatabase = resolve(root, 'private/bbs-nym-v1.sqlite');
export const defaultRelease = resolve(root, 'private/bbs-nym-release.json');
export async function readRelease(path = defaultRelease) {
  await initialize();
  const config = JSON.parse(readFileSync(path, 'utf8'));
  validateConfiguration(config);
  if (config.serviceId !== AIPOCALYPSE_SERVICE_ID) throw Error('Unexpected release forum');
  return Object.freeze(config);
}
export async function prepareRelease(dbPath, output) {
  process.umask(0o077);
  await initialize();
  mkdirSync(dirname(resolve(dbPath)), { recursive: true, mode: 0o700 });
  const store = new CredentialStore(dbPath);
  try {
    // Explicit operator action only. Never replace an existing pin or export private state.
    writeFileSync(output, JSON.stringify(store.config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  } finally { store.close(); }
}
export function releasePlugin(config) {
  const source = `export default Object.freeze(${JSON.stringify(config)});`;
  return { name: 'pinned-bbs-release', resolveId(id) { if (id === 'virtual:bbs-release') return '\0bbs-release'; }, load(id) { if (id === '\0bbs-release') return source; } };
}
export async function buildRelease(releasePath = defaultRelease, outDir = resolve(root, 'dist-bbs')) {
  const config = await readRelease(releasePath);
  return build({ root, configFile: false, publicDir: false, plugins: [releasePlugin(config)], worker: { format: 'es' }, build: { outDir, emptyOutDir: false, rollupOptions: { input: resolve(root, 'prototype/bbs/index.html') } } });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, path] = process.argv.slice(2);
  if (command === 'prepare') await prepareRelease(process.env.BBS_DB || defaultDatabase, path || defaultRelease);
  else if (command === 'build') await buildRelease(path || defaultRelease);
  else throw Error('Usage: node prototype/bbs/release.mjs prepare|build [public-config.json]');
}
