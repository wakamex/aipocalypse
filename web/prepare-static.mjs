import { mkdirSync, writeFileSync } from 'node:fs';
const output = process.env.STATIC_OUTPUT_DIR || 'dist'; mkdirSync(output, { recursive: true });
const config = { apiOrigin: process.env.API_ORIGIN || 'http://localhost:5174', dataSources: (process.env.DATA_SOURCES || '/data/').split(',') };
if (process.env.MANIFEST_PUBLIC_KEY) config.manifestPublicKey = process.env.MANIFEST_PUBLIC_KEY;
const url = new URL(config.apiOrigin);
if (url.origin !== config.apiOrigin || !['http:', 'https:'].includes(url.protocol)) throw Error('Invalid API_ORIGIN');
writeFileSync(`${output}/site.json`, JSON.stringify(config));
const connect = [config.apiOrigin, ...config.dataSources.filter(s => /^https?:/.test(s)).map(s => new URL(s).origin)].join(' ');
writeFileSync(`${output}/_headers`, `/*\n  Referrer-Policy: strict-origin\n  X-Content-Type-Options: nosniff\n  X-Robots-Tag: noindex, nofollow\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; connect-src 'self' ${connect}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' ${config.apiOrigin} https://x.com/i/oauth2/authorize\n/site.json\n  Cache-Control: no-cache\n`);
