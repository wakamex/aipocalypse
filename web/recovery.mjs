const encode = value => new TextEncoder().encode(value);
const b64 = value => btoa(Array.from(value, b => String.fromCharCode(b)).join(''));
const unb64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
async function key(password, salt) {
  if (password.length < 12) throw new Error('Choose a password of at least 12 characters.');
  const material = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encryptBackup(identity, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encode('aipocalypse-backup-v1') }, await key(password, salt), encode(JSON.stringify(identity)));
  if (ciphertext.byteLength > 96000) throw new Error('Browser backup exceeds 96 KB. Save unresolved requests and reduce saved drafts before exporting.');
  return { version: 1, salt: b64(salt), iv: b64(iv), ciphertext: b64(new Uint8Array(ciphertext)) };
}
export async function decryptBackup(backup, password) {
  if (backup.version !== 1 || typeof backup.ciphertext !== 'string' || backup.ciphertext.length > 128000 || typeof backup.salt !== 'string' || typeof backup.iv !== 'string') throw new Error('Invalid backup file');
  const salt = unb64(backup.salt), iv = unb64(backup.iv);
  if (salt.length !== 16 || iv.length !== 12) throw new Error('Invalid backup file');
  try {
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encode('aipocalypse-backup-v1') }, await key(password, salt), unb64(backup.ciphertext));
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch { throw new Error('Could not unlock backup. Check the password and file.'); }
}
