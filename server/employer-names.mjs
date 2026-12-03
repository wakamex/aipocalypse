import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { TAG_SCHEMA, TAG_VOCABULARY, publicTag, vocabularyBytes } from '../protocol/tag-vocabulary.mjs';

// Employer names and keys stay out of the public release. The operator supplies the full
// vocabulary privately; it must hash to the public schema and match the public tag structure.
export function employerNames(full) {
  const digest = createHash('sha256').update(vocabularyBytes(full)).digest('hex');
  if (digest !== TAG_SCHEMA) throw Error('Private tag vocabulary does not match the release schema');
  if (JSON.stringify(full.tags.map(publicTag)) !== JSON.stringify(TAG_VOCABULARY.map(publicTag))) throw Error('Private tag vocabulary does not match the public tags');
  const employers = full.tags.filter(tag => tag.kind === 'employer');
  return { ids: new Map(employers.map(tag => [tag.key, tag.id])), labels: new Map(employers.map(tag => [tag.id, tag.label])) };
}
export const loadEmployerNames = path => employerNames(JSON.parse(readFileSync(path, 'utf8')));
