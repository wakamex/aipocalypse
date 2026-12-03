import { AIPOCALYPSE_SERVICE_ID } from './service-identity.mjs';

export const EPOCH_MS = 90 * 86400000;
// A post may show its author's employer only once this many people from that employer hold a
// credential in the current period. Below it, an employer tag would point to too few people.
export const EMPLOYER_DISCLOSURE_MINIMUM = 20;
export const epochAt = (now = Date.now()) => Math.floor(now / EPOCH_MS);
const fields = ['version', 'serviceId', 'tagSchema', 'publicKey'];
export function sameConfiguration(actual, expected) {
  return actual && typeof actual === 'object' && !Array.isArray(actual)
    && Object.keys(actual).length === fields.length
    && fields.every(key => Object.hasOwn(actual, key) && actual[key] === expected[key]);
}
export function checkReleaseConfiguration(fresh, pinned, now = Date.now()) {
  if (fresh?.config?.serviceId !== AIPOCALYPSE_SERVICE_ID) throw Error('Unexpected forum identifier');
  if (!sameConfiguration(fresh.config, pinned)) throw Error('Issuer configuration does not match this frontend release');
  if (fresh.epoch !== epochAt(now)) throw Error('Issuer epoch does not match the common calendar. Check your device clock.');
}
