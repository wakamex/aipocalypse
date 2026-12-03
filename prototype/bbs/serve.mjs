import { createServer } from 'vite';
import { createServer as createPortProbe } from 'node:net';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAPI } from './api.mjs';
import { readRelease, defaultRelease, releasePlugin } from './release.mjs';
import { sameConfiguration } from '../../protocol/credential-policy.mjs';

export async function serve({ dbPath, port = 0, now, releasePath = defaultRelease } = {}) {
  process.umask(0o077);
  const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  dbPath ||= resolve(root, 'private/bbs-nym-v1.sqlite');
  dbPath = resolve(dbPath);
  if (dbPath.startsWith(root + '/') && !dbPath.startsWith(resolve(root, 'private') + '/')) throw Error('A database inside the workspace must be under private/');
  const pinned = await readRelease(releasePath);
  mkdirSync(dirname(dbPath), { recursive: true });
  const api = await createAPI(dbPath, { now });
  if (!sameConfiguration(api.store.config, pinned)) { api.store.close(); throw Error('Database issuer does not match frontend release'); }
  // Vite treats port 0 as its default; reserve an ephemeral port for isolated tests.
  if (!port) {
    const probe = createPortProbe(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
    port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  }
  const server = await createServer({ root, publicDir: false, configFile: false, logLevel: 'error', server: { host: '127.0.0.1', port, strictPort: true, fs: { strict: true, deny: ['**/.git/**', '**/.env*', '**/private/**', '**/*.sqlite*', '**/*.pem', '**/*.key'] } }, plugins: [releasePlugin(pinned), { name: 'synthetic-bbs-api', configureServer(vite) {
    vite.middlewares.use((req, res, next) => {
      if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
      api.handler(req, res, next);
    });
  } }] });
  await server.listen();
  const address = server.httpServer.address();
  return { url: `http://127.0.0.1:${address.port}/prototype/bbs/`, close: async () => { await server.close(); api.store.close(); } };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await serve({ port: Number(process.env.BBS_PORT || 5180), dbPath: process.env.BBS_DB, releasePath: process.env.BBS_RELEASE });
  console.log(`Local synthetic BBS prototype: ${app.url}`);
  const stop = async () => { await app.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
