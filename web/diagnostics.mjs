// Opt-in export only: no request bodies, credentials, URLs, IDs or raw errors.
const key = 'aip-diagnostics-v1';
const events = new Set(['page.ready', 'page.failed', 'public.start', 'public.done', 'public.failed', 'api.start', 'api.done', 'api.failed', 'worker.start', 'worker.done', 'worker.failed', 'download.start', 'download.done', 'download.failed', 'engine.start', 'engine.done', 'runtime.start', 'runtime.done', 'witness.start', 'witness.done', 'proof.start', 'proof.done', 'submit.start', 'submit.done', 'submit.failed', 'submit.retry', 'pending.retry', 'auth.start']);
const numbers = new Set(['ms', 'bytes', 'httpStatus', 'attempt', 'threads', 'windowAgeMs', 'transferBytes', 'encodedBytes', 'decodedBytes', 'verifierMs', 'verifyMs', 'durabilityMs', 'publishMs', 'repairMs']);
const labels = { operation: ['identity', 'validate', 'reset', 'prepare', 'prove', 'context', 'posts'], resource: ['circuit.json', 'g1', 'g1-0', 'g1-1', 'g2', 'grumpkin', 'vk'], cache: ['local-cache', 'network', 'unknown'], reason: ['quota_changed', 'context_changed', 'rejected', 'network', 'timeout', 'other'] };
export function resourceMetrics(entry) {
  if (!entry) return { cache: 'unknown' };
  const { transferSize: transferBytes, encodedBodySize: encodedBytes, decodedBodySize: decodedBytes } = entry;
  return { transferBytes, encodedBytes, decodedBytes, cache: transferBytes === 0 && decodedBytes > 0 ? 'local-cache' : transferBytes > 0 ? 'network' : 'unknown' };
}
export function serverMetrics(header = '') {
  const result = {};
  for (const part of header.split(',')) {
    const match = part.trim().match(/^(verifier|verify|durability|publish|repair);dur=(\d+(?:\.\d+)?)$/);
    if (match) result[match[1] + 'Ms'] = Number(match[2]);
  }
  return result;
}
export function sanitize(event, fields = {}) {
  if (!events.has(event)) return null;
  const clean = { event };
  for (const [name, value] of Object.entries(fields)) {
    if (numbers.has(name) && Number.isFinite(value) && value >= 0) clean[name] = Math.round(value);
    if (Object.hasOwn(labels, name) && labels[name].includes(value)) clean[name] = value;
  }
  return clean;
}
export function createDiagnostics(storage, now = Date.now) {
  let start = now(), entries = [];
  try {
    const saved = JSON.parse(storage.getItem(key));
    if (Number.isFinite(saved?.start) && Array.isArray(saved.entries)) {
      start = saved.start;
      entries = saved.entries.slice(-500).flatMap(row => {
        const clean = sanitize(row.event, row);
        return clean && Number.isFinite(row.t) && row.t >= 0 ? [{ ...clean, t: row.t }] : [];
      });
    }
  } catch { /* Logging must never prevent posting. */ }
  const persist = () => { try { storage.setItem(key, JSON.stringify({ start, entries })); } catch {} };
  return {
    record(event, fields) { const clean = sanitize(event, fields); if (!clean) return; entries.push({ ...clean, t: Math.max(0, now() - start) }); entries = entries.slice(-500); persist(); },
    export() { return { format: 'aipocalypse-diagnostics-v1', timeUnit: 'milliseconds since this log started', events: structuredClone(entries) }; },
    clear() { start = now(); entries = []; persist(); },
  };
}
