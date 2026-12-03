// Operator-only CLI. No public reporting endpoint.
import { DatabaseSync } from 'node:sqlite';
import { suggestionReport } from './eligibility-suggestions.mjs';
if (!process.argv[2]) throw Error('Usage: node server/suggestion-report.mjs PATH_TO_DATABASE [--with-ips]');
const db = new DatabaseSync(process.argv[2], { readOnly: true, timeout: 5000 });
try {
  const report = suggestionReport(db);
  if (process.argv.includes('--with-ips')) for (const row of report) row.sources = db.prepare('SELECT ip,submissions,first_suggested_at,last_suggested_at FROM eligibility_suggestions WHERE handle=? ORDER BY first_suggested_at').all(row.handle);
  console.log(JSON.stringify(report, null, 2));
} finally { db.close(); }
