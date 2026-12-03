import vocabulary from './tag-vocabulary-v2.public.json' with { type: 'json' };

// Versioned snapshot of the existing public corpus. IDs reuse its stable claim bits.
// The issuer supplies IDs only; labels and allowed combinations belong to the client release.
// Employer names and keys are private operator input. TAG_SCHEMA is the SHA-256 of the full
// vocabulary, so the private copy can be checked against this public release.
const freeze = tag => Object.freeze({ ...tag, ...(tag.domains ? { domains: Object.freeze([...tag.domains]) } : {}) });
export const TAG_SCHEMA = vocabulary.schema;
export const TAG_VOCABULARY = Object.freeze(vocabulary.tags.map(freeze));
const byId = new Map(TAG_VOCABULARY.map(tag => [tag.id, tag]));
const labels = new Map(TAG_VOCABULARY.filter(tag => tag.label).map(tag => [tag.id, tag.label]));
export const DOMAIN_IDS = Object.freeze(TAG_VOCABULARY.filter(tag => tag.kind === 'domain').map(tag => tag.id));
export const ATTRIBUTE_COUNT = 2 + DOMAIN_IDS.length;
// The serialization TAG_SCHEMA hashes, for checking a private full vocabulary.
export const vocabularyBytes = full => JSON.stringify({ version: full.version, tags: full.tags.map(freeze) });
export const publicTag = ({ label, key, ...tag }) => tag.kind === 'employer' ? tag : { ...tag, label };
export const hasLabel = id => labels.has(id);
export function tagLabel(id) { return labels.get(id) || (byId.get(id)?.kind === 'employer' ? 'Employer' : 'Unknown tag'); }
// The server publishes an employer's label once a post shows it, and sends members their own.
export function addEmployerLabels(entries) {
  for (const entry of Array.isArray(entries) ? entries : []) {
    const [id, label] = Array.isArray(entry) ? entry : [];
    if (byId.get(id)?.kind === 'employer' && typeof label === 'string' && label.trim()) labels.set(id, label.trim().slice(0, 80));
  }
}
export function attributesForEmployerId(id) {
  const employer = byId.get(id);
  if (employer?.kind !== 'employer') throw Error('Unknown employer ID');
  return [employer.parent, employer.id, ...DOMAIN_IDS.map(domain => employer.domains.includes(domain) ? domain : 0)];
}
export function validAttributes(values) {
  if (!Array.isArray(values) || values.length !== ATTRIBUTE_COUNT || values.some(v => !Number.isSafeInteger(v) || Object.is(v, -0))) return false;
  return byId.get(values[1])?.kind === 'employer' && attributesForEmployerId(values[1]).every((id, index) => id === values[index]);
}
export function validTag(slot, id) {
  if (!Number.isSafeInteger(id) || Object.is(id, -0)) return false;
  const tag = byId.get(id);
  if (slot === 2) return tag?.kind === 'category';
  if (slot === 3) return tag?.kind === 'employer';
  return slot >= 4 && slot < ATTRIBUTE_COUNT + 2 && DOMAIN_IDS[slot - 4] === id;
}
