import { randomInt } from 'node:crypto';
import { EMPLOYERS } from '../protocol/claims.mjs';
export function enrollmentClaims(policy, eligibility, id, pick = randomInt) {
  if (policy === 'open-test') {
    // Randomness is independent of the X identity. The resulting claims are
    // stored in the ordinary credential and enforced by the ordinary proof.
    const employer = EMPLOYERS[pick(EMPLOYERS.length)];
    return employer.bit | employer.parent | employer.domains;
  }
  if (policy !== 'curated') throw Error('Invalid enrollment policy');
  return Object.hasOwn(eligibility, id) ? eligibility[id] : null;
}
