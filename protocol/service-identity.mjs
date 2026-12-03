// Permanent public forum identity. Keep across hosts, domains and signing-key rotations.
// A separate forum must choose its own identity, not copy this one.
export const AIPOCALYPSE_SERVICE_ID = '545282d8-4726-4c09-b547-16b580f34a95';
// Separate from the credential format so ordinary protocol upgrades need not roll IDs.
export const POSTING_ID_DERIVATION = 'aipocalypse-posting-id-v1';
