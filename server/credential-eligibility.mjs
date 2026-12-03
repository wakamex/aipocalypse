import { randomInt } from 'node:crypto';
import { TAG_VOCABULARY, attributesForEmployerId } from '../protocol/tag-vocabulary.mjs';
const employers = TAG_VOCABULARY.filter(t => t.kind === 'employer');
// Curated eligibility names employers by private key, so it needs the operator's employer names.
export function enrollmentAttributes(policy, eligibility, id, names) {
  if (policy === 'open-test') return attributesForEmployerId(employers[randomInt(employers.length)].id);
  if (policy !== 'curated') throw Error('Invalid eligibility policy');
  if (!Object.hasOwn(eligibility, id)) return null;
  const value = eligibility[id];
  if (typeof value === 'string') {
    const employer = names?.ids.get(value);
    if (!employer) throw Error('Unknown employer key');
    return attributesForEmployerId(employer);
  }
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid eligibility claims');
  const selected = employers.filter(t => (value & t.id) !== 0);
  if (selected.length !== 1) throw Error('Eligibility requires exactly one catalog employer');
  return attributesForEmployerId(selected[0].id);
}
