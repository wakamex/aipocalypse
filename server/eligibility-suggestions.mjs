import { isIP } from 'node:net';
import { requireThat } from '../protocol/bbs.mjs';

export function xHandle(value) {
  requireThat(typeof value === 'string' && value.length <= 200, 'Enter an X handle or profile URL');
  let handle = value.trim();
  if (/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\//i.test(handle)) {
    const url = new URL(/^https?:\/\//i.test(handle) ? handle : 'https://' + handle);
    requireThat(!url.username && !url.password && !url.port && /^\/[a-z0-9_]{1,15}\/?$/i.test(url.pathname), 'Enter a profile URL, not a post link');
    handle = url.pathname.replace(/^\/|\/$/g, '');
  } else handle = handle.replace(/^@/, '');
  requireThat(/^[a-z0-9_]{1,15}$/i.test(handle) && !['home', 'explore', 'notifications', 'messages', 'settings', 'search', 'i', 'intent', 'compose'].includes(handle.toLowerCase()), 'Enter a valid X handle');
  return handle.toLowerCase();
}
export function canonicalIP(value) {
  requireThat(typeof value === 'string' && Boolean(isIP(value)), 'Client IP unavailable');
  if (isIP(value) === 4) return value;
  const compressed = new URL('http://[' + value + ']/').hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(compressed);
  if (!mapped) return compressed;
  return mapped.slice(1).flatMap(part => { const n = parseInt(part, 16); return [n >> 8, n & 255]; }).join('.');
}
export function suggestionIP(req, trustedProxy = false) {
  const peer = canonicalIP(req.socket.remoteAddress);
  if (!trustedProxy) return peer;
  requireThat(['127.0.0.1', '::1'].includes(peer), 'Expected local reverse proxy');
  // Only the dedicated suggestion location overwrites this header with $remote_addr.
  return canonicalIP(req.headers['x-real-ip']);
}
export function initializeSuggestions(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS eligibility_suggestions (
    handle TEXT NOT NULL, ip TEXT NOT NULL, first_suggested_at TEXT NOT NULL,
    last_suggested_at TEXT NOT NULL, submissions INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY(handle, ip));`);
}
export function saveSuggestion(db, value, ip, now = new Date().toISOString()) {
  const handle = xHandle(value), address = canonicalIP(ip);
  db.prepare(`INSERT INTO eligibility_suggestions(handle,ip,first_suggested_at,last_suggested_at) VALUES (?,?,?,?)
    ON CONFLICT(handle,ip) DO UPDATE SET last_suggested_at=excluded.last_suggested_at, submissions=submissions+1`).run(handle, address, now, now);
  return handle;
}
export function suggestionReport(db) {
  return db.prepare(`SELECT handle, COUNT(*) AS unique_ips, SUM(submissions) AS submissions,
    MIN(first_suggested_at) AS first_suggested_at, MAX(last_suggested_at) AS last_suggested_at
    FROM eligibility_suggestions GROUP BY handle ORDER BY unique_ips DESC, handle`).all();
}
