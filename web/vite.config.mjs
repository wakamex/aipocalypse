import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readRelease, releasePlugin } from '../prototype/bbs/release.mjs';
const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  plugins: [releasePlugin(await readRelease(process.env.BBS_RELEASE))],
  build: { outDir: resolve(process.env.STATIC_OUTPUT_DIR || 'dist'), rollupOptions: { input: [resolve(root, 'index.html'), resolve(root, 'how-it-works.html')] } },
  assetsInclude: ['**/*.wasm', '**/*.wasm.gz'],
  optimizeDeps: { exclude: ['@aztec/bb.js', '@noir-lang/noir_js'] },
  worker: { format: 'es' },
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))], deny: ['**/.env', '**/.env.*', '**/private/**', '**/test-output/**', '**/*.{crt,pem}'] } },
});
