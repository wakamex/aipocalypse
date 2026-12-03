// Exercise Resource Timing against real browser HTTP caches, without request mocking.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { chromium, firefox } from 'playwright';
let transfers = 0;
const server = createServer((req, res) => {
  if (req.url === '/file') { transfers++; res.writeHead(200, { 'Cache-Control': 'max-age=3600', 'Content-Length': 4096 }); return res.end(Buffer.alloc(4096, 1)); }
  if (req.url === '/metrics.mjs') { res.setHeader('Content-Type', 'text/javascript'); return res.end(readFileSync(new URL('../web/diagnostics.mjs', import.meta.url))); }
  if (req.url === '/worker.mjs') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end(`import {resourceMetrics} from '/metrics.mjs'; onmessage=async()=>{const rows=[]; for(const cache of ['default','default','reload']){const url=location.origin+'/file', previous=performance.getEntriesByName(url).length; await (await fetch('/file',{cache})).arrayBuffer(); rows.push(resourceMetrics(performance.getEntriesByName(url).slice(previous).at(-1)));} postMessage(rows);};`);
  }
  res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Cache test</title>');
});
server.listen(0, '127.0.0.1'); await once(server, 'listening');
try {
  for (const type of [chromium, firefox]) {
    const browser = await type.launch({ headless: true });
    try {
      const before = transfers, page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      const result = await page.evaluate(() => new Promise((resolve, reject) => {
        const worker = new Worker('/worker.mjs', { type: 'module' });
        worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
        worker.onerror = () => reject(new Error('Cache test worker failed'));
        worker.postMessage({});
      }));
      assert.deepEqual(result.map(row => row.cache), ['network', 'local-cache', 'network']);
      assert.equal(transfers - before, 2);
      console.log(JSON.stringify({ browser: type.name(), result, actualNetworkRequests: transfers - before }));
    } finally { await browser.close(); }
  }
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
