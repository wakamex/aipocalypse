import { DatabaseSync } from 'node:sqlite';
import { CAPACITY } from '../protocol/shared.mjs';
import { validBoard, postBoard } from '../protocol/boards.mjs';

export const CREDENTIAL_MS = 90 * 24 * 60 * 60 * 1000;
// Keep original posts byte-for-byte compatible in public archives. Only replies
// add a destination, so recovery can compare history across the schema upgrade.
const publicRow = row => { if (row?.threadId === null) delete row.threadId; if (row?.board === null) delete row.board; return row; };

// All application rows are public. OAuth identities never enter this store.
export class Store {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
    if (this.db.prepare("PRAGMA table_info(members)").all().some(row => row.name === 'x_id')) {
      this.db.close(); throw Error('Legacy private database: restore public data into a fresh database before startup');
    }
    this.db.exec(`CREATE TABLE IF NOT EXISTS members (commitment TEXT PRIMARY KEY, claims INTEGER NOT NULL, expiresAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY, text TEXT NOT NULL, disclosed INTEGER NOT NULL,
      tripcode TEXT, nullifier TEXT UNIQUE NOT NULL, root TEXT NOT NULL, proof TEXT NOT NULL, inputs TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS public_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), generation INTEGER NOT NULL);
      INSERT OR IGNORE INTO public_state VALUES (1,0)`);
    if (!this.db.prepare('PRAGMA table_info(posts)').all().some(row => row.name === 'threadId')) {
      this.db.exec(`BEGIN IMMEDIATE;
        ALTER TABLE posts ADD COLUMN threadId INTEGER REFERENCES posts(id);
        UPDATE public_state SET generation=generation+1 WHERE EXISTS (SELECT 1 FROM posts);
        COMMIT`);
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS posts_thread ON posts(threadId, id)');
    if (!this.db.prepare('PRAGMA table_info(posts)').all().some(row => row.name === 'board')) {
      this.db.exec('BEGIN IMMEDIATE; ALTER TABLE posts ADD COLUMN board TEXT; UPDATE public_state SET generation=generation+1 WHERE EXISTS (SELECT 1 FROM posts); COMMIT');
    }
  }
  get generation() { return this.db.prepare('SELECT generation FROM public_state').get().generation; }
  change(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('UPDATE public_state SET generation=generation+1; COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  expire(now = Date.now()) {
    if (!this.db.prepare('SELECT 1 FROM members WHERE expiresAt<=?').get(now)) return false;
    this.change(() => this.db.prepare('DELETE FROM members WHERE expiresAt<=?').run(now)); return true;
  }
  members() { return this.db.prepare('SELECT commitment,claims,expiresAt FROM members ORDER BY rowid').all(); }
  enroll(commitment, claims, now = Date.now()) {
    this.expire(now);
    // Repeated callbacks cannot extend an active credential's lifetime.
    if (this.db.prepare('SELECT 1 FROM members WHERE commitment=?').get(commitment)) return;
    if (this.members().length >= CAPACITY) throw Error('Prototype membership tree is full');
    this.change(() => this.db.prepare('INSERT INTO members VALUES (?,?,?)').run(commitment, claims, now + CREDENTIAL_MS));
  }
  spent(nullifier) { return Boolean(this.db.prepare('SELECT id FROM posts WHERE nullifier=?').get(nullifier)); }
  addPost(post) {
    const threadId = post.threadId ?? null;
    const board = post.board ?? null;
    if (board !== null && !validBoard(board)) throw Error('Invalid board');
    if (threadId !== null && this.post(threadId) && postBoard(this.post(threadId)) !== postBoard(post)) throw Error('Reply board does not match thread');
    if (threadId !== null && (!Number.isSafeInteger(threadId) || threadId < 1 || !this.db.prepare('SELECT 1 FROM posts WHERE id=? AND threadId IS NULL').get(threadId))) throw Error('Thread does not exist');
    return this.change(() => Number(this.db.prepare('INSERT INTO posts (text,disclosed,tripcode,nullifier,root,proof,inputs,created,threadId,board) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(post.text, post.disclosed, post.tripcode, post.nullifier, post.root, post.proof, JSON.stringify(post.publicInputs), Date.now(), threadId, board).lastInsertRowid));
  }
  posts() { return this.db.prepare('SELECT id,text,disclosed,tripcode,created,threadId,board FROM posts ORDER BY id DESC').all().map(publicRow); }
  post(id) { return publicRow(this.db.prepare('SELECT id,text,disclosed,tripcode,created,threadId,board FROM posts WHERE id=?').get(id)); }
  archive() { return this.db.prepare('SELECT * FROM posts ORDER BY id').all().map(publicRow); }
  close() { this.db.close(); }
}
