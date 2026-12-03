import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { s3 } from './s3.mjs';
import { CredentialStore } from './credential-store.mjs';
import { configuration, initialize, keys, requireThat, validateRequest, validateVault } from '../protocol/bbs.mjs';
import { sameConfiguration } from '../protocol/credential-policy.mjs';

const AAD = Buffer.from('aipocalypse-private-issuance-v1');
const MAX_RECORD = 131072;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export function encryptRecord(record, key) {
  requireThat(key.length === 32, 'Backup key must contain 32 bytes');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(record)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}
export function decryptRecord(bytes, key) {
  requireThat(bytes.length >= 28 && bytes.length <= MAX_RECORD, 'Invalid backup record size');
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAAD(AAD); cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'));
}
// Directory providers are only for isolated local drills. Production uses the
// existing R2/B2 transport and separately credentialed private buckets.
export class IssuanceBackup {
  constructor({ providers, key, scratch, local = false }) {
    requireThat(providers.length === 2 && key.length === 32, 'Two private backup providers and a 32-byte key are required');
    const identities = providers.map(p => p.directory ? resolve(p.directory) : new URL(p.endpoint).origin);
    requireThat(new Set(identities).size === 2, 'Backup providers must be distinct');
    for (const p of providers) {
      if (p.directory) requireThat(local, 'Directory backups are restricted to local demo mode');
      else requireThat(typeof p.prefix === 'string' && /^[a-zA-Z0-9_-]+\/$/.test(p.prefix), 'A dedicated backup prefix is required');
    }
    this.providers = providers; this.key = key; this.scratch = scratch;
    mkdirSync(scratch, { recursive: true, mode: 0o700 });
  }
  async persist(store, account, epoch) {
    const issuance = store.db.prepare('SELECT account,epoch,request,vault,response FROM issuance WHERE account=? AND epoch=?').get(account, epoch);
    requireThat(issuance, 'Missing issuance record');
    const bytes = encryptRecord({ format: 1, config: store.config, secret: store.secret, issuance }, this.key);
    requireThat(bytes.length <= MAX_RECORD, 'Oversized issuance record');
    const name = `${digest(bytes)}.bin`, dir = mkdtempSync(join(this.scratch, 'issuance-')), file = join(dir, name);
    writeFileSync(file, bytes, { mode: 0o600 });
    try {
      const results = await Promise.allSettled(this.providers.map(async provider => {
        if (provider.directory) {
          mkdirSync(provider.directory, { recursive: true, mode: 0o700 });
          // fsync is supplied by the directory test transport below; remote put
          // completion is the production durability boundary.
          writeFileSync(join(provider.directory, name), bytes, { mode: 0o600, flush: true });
        } else await s3(provider, 'put-object', ['--key', provider.prefix + name, '--body', file, '--content-type', 'application/octet-stream']);
      }));
      requireThat(results.every(r => r.status === 'fulfilled'), 'Private issuance backup unavailable. Retry the same enrollment.');
    } finally { rmSync(dir, { recursive: true }); }
  }
  async records(provider) {
    if (provider.directory) return readdirSync(provider.directory).filter(name => /^[a-f0-9]{64}\.bin$/.test(name)).map(name => ({ name, read: async () => readFileSync(join(provider.directory, name)) }));
    const records = []; let token;
    do {
      const result = await s3(provider, 'list-objects-v2', ['--prefix', provider.prefix, '--max-keys', '1000', ...(token ? ['--continuation-token', token] : [])]);
      for (const item of result.Contents || []) {
        const name = item.Key.slice(provider.prefix.length);
        if (!/^[a-f0-9]{64}\.bin$/.test(name)) continue;
        requireThat(item.Size <= MAX_RECORD, 'Oversized remote issuance record');
        records.push({ name, read: async () => {
          const dir = mkdtempSync(join(this.scratch, 'restore-')), file = join(dir, 'record');
          try { await s3(provider, 'get-object', ['--key', item.Key, '--range', `bytes=0-${MAX_RECORD}`, file]); return readFileSync(file); }
          finally { rmSync(dir, { recursive: true }); }
        } });
      }
      token = result.IsTruncated ? result.NextContinuationToken : null;
      requireThat(!result.IsTruncated || token, 'Missing continuation token');
    } while (token);
    return records;
  }
  async restore(destination, pinned, { oldWriterFenced = false } = {}) {
    requireThat(oldWriterFenced, 'Fence the old writer before restoring enrollment');
    requireThat(!existsSync(destination), 'Restore requires a fresh database');
    await initialize();
    // At least one complete provider listing is necessary. Every acknowledged
    // record was put to both providers before the caller received success.
    const listings = await Promise.allSettled(this.providers.map(p => this.records(p)));
    requireThat(listings.some(r => r.status === 'fulfilled'), 'No complete private backup listing available');
    const recovered = new Map(); let issuer, readableProviders = 0;
    for (const listing of listings.filter(r => r.status === 'fulfilled')) {
      let complete = true;
      for (const item of listing.value) {
      let bytes;
      try { bytes = await item.read(); }
      catch { complete = false; break; }
      requireThat(digest(bytes) + '.bin' === item.name, 'Backup object hash mismatch');
      const record = decryptRecord(bytes, this.key);
      keys(record, 'format,config,secret,issuance');
      requireThat(record.format === 1 && sameConfiguration(record.config, pinned) && sameConfiguration(configuration(record.secret), pinned), 'Backup issuer mismatch');
      issuer = record.secret;
      const row = record.issuance; keys(row, 'account,epoch,request,vault,response');
      requireThat(typeof row.account === 'string' && Number.isSafeInteger(row.epoch) && row.epoch >= 0, 'Invalid recovered account or epoch');
      const request = JSON.parse(row.request), response = JSON.parse(row.response);
      validateRequest(pinned, request); validateVault(JSON.parse(row.vault));
      requireThat(request.epoch === row.epoch && response.epoch === row.epoch, 'Recovered epoch mismatch');
      const index = JSON.stringify([row.account, row.epoch]), prior = recovered.get(index);
      requireThat(!prior || JSON.stringify(prior) === JSON.stringify(row), 'Conflicting issuance records; keep enrollment closed');
      recovered.set(index, row);
      }
      if (complete) readableProviders++;
    }
    requireThat(readableProviders > 0, 'No completely readable private backup provider');
    requireThat(issuer, 'No matching issuance records');
    const store = new CredentialStore(destination);
    try {
      store.transaction(() => {
        store.db.prepare('UPDATE issuer SET secret=? WHERE id=1').run(issuer);
        store.db.prepare('UPDATE credential_protocol SET config=? WHERE id=1').run(JSON.stringify(pinned));
        for (const row of recovered.values()) store.db.prepare('INSERT INTO issuance VALUES (?,?,?,?,?)').run(row.account, row.epoch, row.request, row.vault, row.response);
      });
      return { issuances: recovered.size, config: pinned };
    } finally { store.close(); }
  }
}
