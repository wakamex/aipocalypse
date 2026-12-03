import { DatabaseSync } from 'node:sqlite';
import { configuration, newIssuer, issue, validateRequest, validateVault, epochAt, verifyCurrent, keys, unhex, requireThat } from '../protocol/bbs.mjs';
import { postView } from '../protocol/post-view.mjs';

export const MAX_ENVELOPE_BYTES = 40000;
export const ARCHIVE_PAGE_SIZE = 25;

// Private replacement database. Public export is an explicit projection, never a DB copy.
export class CredentialStore {
  constructor(path) {
    // Wait for locks from the first statement: another connection may be setting up WAL.
    this.db = new DatabaseSync(path, { timeout: 5000 });
    const hasTable = name => this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
    if (hasTable('issuer') && !hasTable('credential_protocol')) {
      this.db.close(); throw Error('Legacy raw-tag prototype database: use a fresh database; no automatic migration');
    }
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS issuer (id INTEGER PRIMARY KEY CHECK(id=1), secret TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS issuance (account TEXT NOT NULL, epoch INTEGER NOT NULL, request TEXT NOT NULL, vault TEXT NOT NULL, response TEXT NOT NULL, PRIMARY KEY(account,epoch));
      CREATE TABLE IF NOT EXISTS bbs_posts (id INTEGER PRIMARY KEY, nonce TEXT NOT NULL UNIQUE, envelope TEXT NOT NULL, acceptedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS credential_protocol (id INTEGER PRIMARY KEY CHECK(id=1), config TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS bbs_posts_thread ON bbs_posts(json_extract(envelope,'$.post.thread'), id);`);
    try {
      this.transaction(() => {
        if (!this.db.prepare('SELECT 1 FROM issuer WHERE id=1').get()) {
          const secret = newIssuer();
          this.db.prepare('INSERT INTO issuer VALUES (1,?)').run(secret);
          this.db.prepare('INSERT INTO credential_protocol VALUES (1,?)').run(JSON.stringify(configuration(secret)));
        }
        const secret = this.db.prepare('SELECT secret FROM issuer WHERE id=1').get().secret;
        requireThat(this.db.prepare('SELECT config FROM credential_protocol WHERE id=1').get()?.config === JSON.stringify(configuration(secret)), 'Prototype protocol or vocabulary changed: use a fresh database');
      });
    } catch (error) { this.db.close(); throw error; }
    this.secret = this.db.prepare('SELECT secret FROM issuer WHERE id=1').get().secret;
    this.config = configuration(this.secret);
  }
  transaction(operation) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value = operation(); this.db.exec('COMMIT'); return value; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  enroll(account, request, vault, attributes, now = Date.now()) {
    requireThat(typeof account === 'string' && account.length > 0 && account.length <= 100, 'Invalid account');
    requireThat(request.epoch === epochAt(now), 'Epoch changed; prepare a new request');
    validateVault(vault);
    // Validate even retries. Public input is never accepted as a possession assertion.
    validateRequest(this.config, request);
    const requestText = JSON.stringify({ epoch: request.epoch, commitment: request.commitment });
    const existing = this.db.prepare('SELECT request,vault,response FROM issuance WHERE account=? AND epoch=?').get(account, request.epoch);
    if (existing) {
      requireThat(existing.request === requestText, 'Already enrolled this epoch. Recover the existing credential.');
      return { response: JSON.parse(existing.response), vault: JSON.parse(existing.vault) };
    }
    return this.transaction(() => {
      const prior = this.db.prepare('SELECT request,vault,response FROM issuance WHERE account=? AND epoch=?').get(account, request.epoch);
      if (prior) {
        requireThat(prior.request === requestText, 'Already enrolled this epoch. Recover the existing credential.');
        // Never overwrite the first recovery vault on a retried or concurrent enrollment.
        return { response: JSON.parse(prior.response), vault: JSON.parse(prior.vault) };
      }
      // Keep the issuer contribution stable through renewal. Select it under the
      // issuance lock so concurrent requests cannot establish different values.
      const previous = this.db.prepare('SELECT response FROM issuance WHERE account=? ORDER BY epoch DESC LIMIT 1').get(account);
      const entropy = previous ? JSON.parse(previous.response).issuerEntropy : undefined;
      const response = issue(this.secret, request, attributes, this.config.serviceId, entropy);
      this.db.prepare('INSERT INTO issuance VALUES (?,?,?,?,?)').run(account, request.epoch, requestText, JSON.stringify(vault), JSON.stringify(response));
      return { response, vault };
    });
  }
  recover(account, epoch = null) {
    const row = epoch === null ? this.db.prepare('SELECT response,vault FROM issuance WHERE account=? ORDER BY epoch DESC LIMIT 1').get(account)
      : this.db.prepare('SELECT response,vault FROM issuance WHERE account=? AND epoch=?').get(account, epoch);
    requireThat(row, 'No issuance for this account and epoch');
    return { response: JSON.parse(row.response), vault: JSON.parse(row.vault) };
  }
  accept(envelope, now = Date.now()) {
    keys(envelope, 'post,pseudonym,proof');
    const wire = JSON.stringify(envelope);
    requireThat(Buffer.byteLength(wire) <= MAX_ENVELOPE_BYTES, 'Presentation too large');
    unhex(envelope.post?.nonce, 32);
    const existing = () => {
      const prior = this.db.prepare('SELECT * FROM bbs_posts WHERE nonce=?').get(envelope.post?.nonce);
      if (prior) {
        requireThat(prior.envelope === wire, 'Submission nonce already used');
        return { id: prior.id, acceptedAt: prior.acceptedAt, envelope: JSON.parse(prior.envelope) };
      }
    };
    const prior = existing();
    if (prior) return prior;
    // Invalid proofs never acquire the writer lock. Recheck after verification for races.
    if (!verifyCurrent(this.config, envelope, now)) throw Object.assign(Error('Invalid or expired presentation'), { rejectedAtCheck: true });
    return this.transaction(() => {
      const raced = existing();
      if (raced) return raced;
      const root = this.db.prepare("SELECT envelope FROM bbs_posts WHERE json_extract(envelope,'$.post.thread')=? ORDER BY id LIMIT 1").get(envelope.post.thread);
      requireThat(!root || JSON.parse(root.envelope).post.board === envelope.post.board, 'Thread board mismatch');
      const id = Number(this.db.prepare('INSERT INTO bbs_posts(nonce,envelope,acceptedAt) VALUES (?,?,?)').run(envelope.post.nonce, wire, now).lastInsertRowid);
      return { id, acceptedAt: now, envelope };
    });
  }
  archive(after = 0) {
    requireThat(Number.isSafeInteger(after) && after >= 0, 'Invalid archive cursor');
    const posts = [];
    // Bound both row count and each SQLite value before pulling it into JavaScript.
    for (const row of this.db.prepare('SELECT id,acceptedAt,length(CAST(envelope AS BLOB)) AS bytes, CASE WHEN length(CAST(envelope AS BLOB))<=? THEN envelope END AS envelope FROM bbs_posts WHERE id>? ORDER BY id LIMIT ?').iterate(MAX_ENVELOPE_BYTES, after, ARCHIVE_PAGE_SIZE)) {
      requireThat(row.bytes <= MAX_ENVELOPE_BYTES, 'Oversized archived presentation');
      posts.push({ id: row.id, acceptedAt: row.acceptedAt, envelope: JSON.parse(row.envelope) });
    }
    const last = posts.at(-1)?.id ?? after;
    const more = Boolean(this.db.prepare('SELECT 1 FROM bbs_posts WHERE id>? LIMIT 1').get(last));
    return { config: this.config, posts, next: more ? last : null };
  }
  get generation() { return this.db.prepare('SELECT COALESCE(MAX(id),0) AS n FROM bbs_posts').get().n; }
  publicPosts() {
    const roots = new Map();
    return this.db.prepare('SELECT * FROM bbs_posts ORDER BY id').all().map(row => {
      const envelope = JSON.parse(row.envelope), token = envelope.post.thread;
      const parent = roots.get(token) ?? null;
      if (parent === null) roots.set(token, row.id);
      return postView({ ...row, envelope }, parent);
    });
  }
  // Employer tag IDs held by at least `minimum` accounts in an epoch. Only the set leaves the
  // server, never the counts, so small employers' enrollment stays private.
  // Employers already shown on accepted posts, whose labels readers need in later periods too.
  disclosedEmployers() {
    return this.db.prepare("SELECT DISTINCT json_extract(t.value,'$[1]') id FROM bbs_posts, json_each(json_extract(envelope,'$.post.tags')) t WHERE json_extract(t.value,'$[0]')=3").all().map(row => row.id);
  }
  disclosableEmployers(minimum, epoch = epochAt()) {
    const counts = new Map();
    for (const row of this.db.prepare('SELECT response FROM issuance WHERE epoch=?').iterate(epoch)) {
      const employer = JSON.parse(row.response).attributes[1];
      counts.set(employer, (counts.get(employer) ?? 0) + 1);
    }
    return [...counts].filter(([, n]) => n >= minimum).map(([id]) => id).sort((a, b) => a - b);
  }
  post(id) {
    const row = this.db.prepare('SELECT * FROM bbs_posts WHERE id=?').get(id);
    if (!row) return undefined;
    const envelope = JSON.parse(row.envelope);
    const root = this.db.prepare("SELECT id FROM bbs_posts WHERE json_extract(envelope,'$.post.thread')=? ORDER BY id LIMIT 1").get(envelope.post.thread);
    return postView({ ...row, envelope }, root.id === row.id ? null : root.id);
  }
  close() { this.db.close(); }
}
