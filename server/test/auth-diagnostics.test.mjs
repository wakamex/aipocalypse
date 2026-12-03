import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authDiagnostic } from '../auth-diagnostics.mjs';
test('enrollment and provider failures have distinct safe categories', () => {
  assert.equal(authDiagnostic(Error('Already enrolled this epoch. Recover the existing credential.'), 'enrollment').code, 'duplicate_enrollment');
  assert.equal(authDiagnostic(Error('No issuance for this account and epoch'), 'enrollment').code, 'recovery_missing');
  assert.equal(authDiagnostic(Error('X token exchange failed. Try verifying again.'), 'verification').code, 'x_token');
  assert.equal(authDiagnostic(Error('Could not check the authenticated X account.'), 'verification').code, 'x_account');
  assert.equal(authDiagnostic(Error('anything'), 'private_backup').code, 'private_backup');
  assert.equal(authDiagnostic(Error('This account is not currently eligible'), 'enrollment').code, 'ineligible');
  assert.equal(authDiagnostic(Error('Epoch changed; prepare a new request'), 'enrollment').code, 'epoch_changed');
});
test('untrusted errors, stages and identifiers never appear in diagnostics', () => {
  const secret = 'SECRET_ACCOUNT_TOKEN_IP_URL';
  for (const stage of [secret, 'enrollment', 'private_backup', '__proto__']) {
    const output = authDiagnostic({ message: secret, stack: secret, account: secret }, stage);
    assert(!JSON.stringify(output).includes(secret));
    assert.equal(output.event, 'auth_failure');
  }
});
