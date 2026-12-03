// Local static-host simulator. It has no database, OAuth secrets, or API proxy.
import { createServer } from 'node:http';
import { readFileSync, createReadStream, statSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { discussionRoute } from './discussion.mjs';
const port = Number(process.env.SITE_PORT || 5173);
const dist = resolve(process.env.SITE_DIR || 'dist'), data = resolve(process.env.PUBLIC_DATA_DIR || 'public-data');
const config = JSON.parse(readFileSync(resolve(dist, 'site.json')));
const connect = [config.apiOrigin, ...config.dataSources.filter(x => /^https?:/.test(x)).map(x => new URL(x).origin)].join(' ');
const server = createServer((req, res) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Referrer-Policy', 'strict-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; connect-src 'self' data: ${connect}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' ${config.apiOrigin} https://x.com/i/oauth2/authorize`);
  try {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const base = path.startsWith('/data/') ? data : dist;
    const relative = path.startsWith('/data/') ? path.slice(6) : !discussionRoute(path).invalid ? 'index.html' : path.slice(1);
    const file = resolve(base, relative);
    if (!file.startsWith(base + '/') || relative.endsWith('.tmp')) throw new Error('Invalid path');
    const stat = statSync(file); if (!stat.isFile()) throw new Error('Not a file');
    const types = { '.json': 'application/json', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Content-Length': stat.size,
      'Cache-Control': path.includes('/objects/') || path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.listen(port, '127.0.0.1', () => console.log(`Static site: http://localhost:${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
