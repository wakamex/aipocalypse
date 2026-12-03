import { TAG_VOCABULARY } from './tag-vocabulary.mjs';

// Legacy claim masks from before tag vocabulary v2. Their bits are the v2 tag IDs below 2^31.
// Employer names are private, so legacy employers carry neutral IDs.
const legacy = TAG_VOCABULARY.filter(tag => tag.id < 2 ** 31);
// Bit 1024 is a v1 employer that v2 retired; legacy masks still carry it.
const retired = { id: 1024, parent: 1, domains: [4, 8] };
export const EMPLOYERS = [...legacy.filter(tag => tag.kind === 'employer'), retired].sort((a, b) => a.id - b.id).map(tag => ({
  id: 'employer-' + tag.id, bit: tag.id, parent: tag.parent, domains: tag.domains.reduce((mask, id) => mask | id, 0), label: 'Employer', group: 'organization',
}));
export const CLAIMS = [
  ...legacy.filter(tag => tag.kind === 'category').map(tag => ({ bit: tag.id, label: tag.label, group: 'organization' })),
  ...EMPLOYERS,
  ...legacy.filter(tag => tag.kind === 'domain').map(tag => ({ bit: tag.id, label: tag.label, group: 'domain' })),
];
export const CLAIM_MASK = CLAIMS.reduce((mask, claim) => mask | claim.bit, 0);
export const ORGANIZATION_MASK = CLAIMS.filter(c => c.group === 'organization').reduce((mask, c) => mask | c.bit, 0);
export function claimLabels(mask) {
  const hiddenParents = new Set(EMPLOYERS.filter(e => mask & e.bit).map(e => e.parent));
  return CLAIMS.filter(c => (mask & c.bit) && !hiddenParents.has(c.bit)).map(c => c.label);
}
