// Only fixed categories cross the diagnostic boundary. Never log raw errors or inputs.
const messages = {
  duplicate_enrollment: 'This X account already has a credential for this period. Restore it below with your recovery secret or backup file.',
  ineligible: 'This X account is not eligible to join.',
  epoch_changed: 'A new credential period has started. Verify again.',
  expired: 'Verification expired. Start again.',
  busy: 'Verification is busy. Try again in a few minutes.',
  start: 'Verification could not start. Reload the page and try again.',
  recovery_missing: 'No credential was found for this account. Start verification to create one.',
  x_token: 'X login could not be completed. Try verifying again.',
  x_account: 'Could not check your X account. Try verifying again.',
  private_backup: 'Private backup is unavailable. Retry the same enrollment.',
  cancelled: 'X verification was cancelled. Try again when ready.',
  enrollment: 'Credential enrollment failed. Retry the saved request or recover your existing credential.',
  verification: 'Verification failed. Try verifying again.',
};
export const authMessage = code => messages[code];
export function authDiagnostic(error, stage) {
  let code = Object.hasOwn(messages, stage) ? stage : 'verification';
  if (error?.message === 'Already enrolled this epoch. Recover the existing credential.') code = 'duplicate_enrollment';
  else if (error?.message === 'No issuance for this account and epoch') code = 'recovery_missing';
  else if (error?.message === 'This account is not currently eligible') code = 'ineligible';
  else if (error?.message === 'Epoch changed; prepare a new request') code = 'epoch_changed';
  else if (error?.message === 'Verification cancelled') code = 'cancelled';
  else if (['X token exchange failed. Try verifying again.', 'Unexpected X token response'].includes(error?.message)) code = 'x_token';
  else if (['Could not check the authenticated X account.', 'Unexpected X account response'].includes(error?.message)) code = 'x_account';
  return { event: 'auth_failure', code, message: messages[code] };
}
