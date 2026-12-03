export const DEPTH = 10;
export const CAPACITY = 2 ** DEPTH;
export const L = (1n << 252n) + 27742317777372353535851937790883648493n;
export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
export const hex = bytes => Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
export const bytes = value => {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) throw new Error('Invalid digest');
  return Uint8Array.from(value.match(/../g), x => parseInt(x, 16));
};
export const le = value => BigInt('0x' + hex(Uint8Array.from(value).reverse()));
export const scalarBytes = value => bytes(BigInt(value).toString(16).padStart(64, '0')).reverse();
export function claimBytes(claims) {
  if (!Number.isInteger(claims) || claims < 0 || claims > 0x7fffffff) throw Error('Invalid claims');
  return Uint8Array.from([claims & 255, (claims >>> 8) & 255, (claims >>> 16) & 255, claims >>> 24]);
}
export const packed = value => [le(value.slice(0, 16)).toString(), le(value.slice(16)).toString()];
export const sha = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof value === 'string' ? new TextEncoder().encode(value) : value));
// Preserve old thread-opening proofs; replies bind their destination explicitly.
export const postDigest = (text, threadId = null, board = null) => sha(JSON.stringify(board !== null
  ? { version: 3, board, threadId, text } : threadId === null
  ? { version: 1, board: 'general', text }
  : { version: 2, board: 'general', threadId, text }));
export const postScope = nonce => sha(`aipocalypse:browser-prototype:v2:post:${nonce}`);

export function makeHash(api) {
  return (...parts) => {
    const input = Uint8Array.from(parts.flatMap(p => Array.from(p)));
    const values = [BigInt(input.length)];
    for (let i = 0; i < input.length; i += 16) values.push(le(input.slice(i, i + 16)));
    return Uint8Array.from(api.poseidon2Hash({ inputs: values.map(v => bytes(v.toString(16).padStart(64, '0'))) }).hash).reverse();
  };
}

export function tree(members, hash) {
  if (members.length > CAPACITY) throw new Error('Prototype membership tree is full');
  let empty = hash([0]);
  const leaves = Array.from({ length: CAPACITY }, (_, i) => members[i]
    ? hash([1], bytes(members[i].commitment), claimBytes(members[i].claims)) : empty);
  const levels = [leaves];
  for (let depth = 0; depth < DEPTH; depth++) {
    const level = levels[depth], next = [], nextEmpty = hash([2], empty, empty);
    // Reuse identical empty branches within this build; populated branches and
    // returned paths are unchanged. Nothing persists between snapshots.
    for (let i = 0; i < level.length; i += 2) next.push(level[i] === empty && level[i + 1] === empty ? nextEmpty : hash([2], level[i], level[i + 1]));
    levels.push(next); empty = nextEmpty;
  }
  return {
    root: hex(levels[DEPTH][0]),
    path: index => levels.slice(0, DEPTH).map((level, depth) => Array.from(level[(index >> depth) ^ 1])),
  };
}

export function newSecret() {
  // Rejection sampling rather than modulo reduction.
  for (;;) {
    const value = le(crypto.getRandomValues(new Uint8Array(32)));
    if (value > 0n && value < L) return value.toString();
  }
}

export function validateIdentity(identity, hash) {
  if (!identity || identity.version !== 1 || !/^[0-9]{1,78}$/.test(identity.secret)) throw new Error('Invalid recovery identity');
  const secret = BigInt(identity.secret);
  if (secret <= 0n || secret >= L || hex(hash([6], scalarBytes(secret))) !== identity.commitment) throw new Error('Invalid recovery identity');
  return identity;
}
