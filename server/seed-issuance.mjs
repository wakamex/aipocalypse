import { readFileSync, existsSync } from 'node:fs';
import { initialize } from '../protocol/bbs.mjs';
import { CredentialStore } from './credential-store.mjs';
import { IssuanceBackup } from './issuance-backup.mjs';
process.umask(0o077);
const [backupFile, database] = process.argv.slice(2);
if (!backupFile || !database) throw Error('Usage: node server/seed-issuance.mjs replacement-private-backups.json restored.sqlite');
if (!existsSync(database)) throw Error('Restored database must already exist');
await initialize();
const settings = JSON.parse(readFileSync(backupFile, 'utf8'));
const backup = new IssuanceBackup({ ...settings, key: Buffer.from(readFileSync(settings.keyFile, 'utf8').trim(), 'hex'), scratch: settings.scratch || 'private/seed-scratch' });
const store = new CredentialStore(database);
try {
  const rows = store.db.prepare('SELECT account,epoch FROM issuance ORDER BY epoch,account').all();
  for (const row of rows) await backup.persist(store, row.account, row.epoch);
  console.log(JSON.stringify({ issuancesBackedUpToBothProviders: rows.length }));
} finally { store.close(); }
