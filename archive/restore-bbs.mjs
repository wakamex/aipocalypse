import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IssuanceBackup } from '../server/issuance-backup.mjs';
import { CredentialStore } from '../server/credential-store.mjs';
import { readManifest, readPage } from './bbs-reader.mjs';
import { verifyPresentation, initialize } from '../protocol/bbs.mjs';

// Public history is independently verifiable. Issuance must first be restored
// from private backups; a public mirror is never an issuer-key source.
export async function restorePublicHistory(database, sources, config) {
  await initialize();
  const candidates = (await Promise.allSettled(sources.map(async source => ({ source, manifest: await readManifest(source, config) }))))
    .filter(result => result.status === 'fulfilled').map(result => result.value).sort((a, b) => b.manifest.generation - a.manifest.generation);
  if (!candidates.length) throw Error('No verified public manifest');
  const newest = candidates[0].manifest.generation;
  if (newest < (config.minimumGeneration || 0)) throw Error('Public archive is below the required generation');
  const latest = candidates.filter(c => c.manifest.generation === newest);
  const index = JSON.stringify(latest[0].manifest.threads);
  if (latest.some(c => JSON.stringify(c.manifest.threads) !== index)) throw Error('Conflicting public indexes');
  let rows;
  for (const { source, manifest } of latest) {
    try {
      const collected = new Map();
      for (const [rootId, thread] of Object.entries(manifest.threads)) {
        const ids = new Set();
        for (const ref of thread.pages) {
          const view = await readPage(source, ref, envelope => verifyPresentation(config.credentialConfig, envelope));
          if (view.thread?.post.id !== Number(rootId) || view.thread.post.board !== thread.board) throw Error('Thread index mismatch');
          for (const row of [view.thread.post, ...view.items]) {
            const prior = collected.get(row.id);
            if (prior && JSON.stringify(prior) !== JSON.stringify(row)) throw Error('Conflicting archived rows');
            collected.set(row.id, row); ids.add(row.id);
          }
        }
        if (JSON.stringify([...ids].sort((a, b) => a - b)) !== JSON.stringify(thread.posts)) throw Error('Incomplete thread archive');
      }
      rows = [...collected.values()].sort((a, b) => a.id - b.id);
      if (rows.length !== newest || rows.some((row, i) => row.id !== i + 1)) throw Error('Incomplete public archive');
      break;
    } catch (error) { if (source === latest.at(-1).source) throw error; }
  }
  const store = new CredentialStore(database);
  try {
    if (JSON.stringify(store.config) !== JSON.stringify(config.credentialConfig) || store.generation) throw Error('Restore requires the matching issuer database with empty public history');
    store.transaction(() => {
      for (const row of rows) store.db.prepare('INSERT INTO bbs_posts VALUES (?,?,?,?)').run(row.id, row.envelope.post.nonce, JSON.stringify(row.envelope), row.created);
    });
    return { posts: rows.length };
  } finally { store.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const [backupFile, releaseFile, destination, siteFile, fence] = process.argv.slice(2);
  if (!destination || !siteFile || fence !== '--old-writer-fenced') throw Error('Usage: node archive/restore-bbs.mjs backup.json release.json fresh.sqlite site.json --old-writer-fenced');
  const settings = JSON.parse(readFileSync(backupFile, 'utf8'));
  const pinned = JSON.parse(readFileSync(releaseFile, 'utf8')), site = JSON.parse(readFileSync(siteFile, 'utf8'));
  const backup = new IssuanceBackup({ ...settings, key: Buffer.from(readFileSync(settings.keyFile, 'utf8').trim(), 'hex'), scratch: settings.scratch || 'private/restore-scratch' });
  const issuance = await backup.restore(destination, pinned, { oldWriterFenced: true });
  const history = await restorePublicHistory(destination, site.dataSources, { ...site, credentialConfig: pinned });
  console.log(JSON.stringify({ issuances: issuance.issuances, ...history }));
}
