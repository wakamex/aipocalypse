import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enrollmentClaims } from '../enrollment-policy.mjs';
import { claimLabels, CLAIMS, CLAIM_MASK, EMPLOYERS } from '../../protocol/claims.mjs';

test('curated enrollment requires explicit membership, including zero-claim members', () => {
  assert.equal(enrollmentClaims('curated', { '123': 0 }, '123'), 0);
  assert.equal(enrollmentClaims('curated', {}, '123'), null);
  assert.equal(enrollmentClaims('curated', {}, 'toString'), null);
  assert.throws(() => enrollmentClaims('typo', {}, '123'));
});

test('open enrollment covers every provisional employer with only its associated category and domains', () => {
  assert.equal(EMPLOYERS.length, 24);
  const allowed = new Set(EMPLOYERS.map(e => e.bit | e.parent | e.domains));
  for (let i = 0; i < EMPLOYERS.length; i++) {
    const employer = EMPLOYERS[i];
    const mask = enrollmentClaims('open-test', {}, 'any', size => { assert.equal(size, EMPLOYERS.length); return i; });
    assert.equal(mask, employer.bit | employer.parent | employer.domains);
    const domainLabels = CLAIMS.filter(c => c.group === 'domain' && (employer.domains & c.bit)).map(c => c.label);
    assert.deepEqual(claimLabels(mask).sort(), [employer.label, ...domainLabels].sort());
  }
  for (let i = 0; i < 100; i++) assert(allowed.has(enrollmentClaims('open-test', {}, String(i))));
  assert.equal(new Set(CLAIMS.map(c => c.bit)).size, CLAIMS.length);
  assert.equal(CLAIM_MASK, 0x7fffffff);
  assert.equal(CLAIMS.reduce((mask, c) => mask | c.bit, 0), CLAIM_MASK);
  // Employer names are private, so legacy masks show a neutral employer label.
  assert.deepEqual(claimLabels(49), ['Employer', 'AI governance']);
  assert.deepEqual(claimLabels(3), ['Employer']);
  assert.deepEqual(claimLabels(1), ['Frontier labs']);
  assert.deepEqual(claimLabels(0), []);
});
