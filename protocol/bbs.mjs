// Tree-free BBS with the draft's integrated pseudonym proof.
import init, * as W from './zkryptium/pkg/aipocalypse_bbs.js';
import { ATTRIBUTE_COUNT, TAG_SCHEMA, validAttributes, validTag } from './tag-vocabulary.mjs';
import { AIPOCALYPSE_SERVICE_ID, POSTING_ID_DERIVATION } from './service-identity.mjs';
import { epochAt } from './credential-policy.mjs';
export { EPOCH_MS, epochAt } from './credential-policy.mjs';

export const VERSION = 'aipocalypse-bbs-nym-v1';
const utf8 = value => new TextEncoder().encode(value);
export const hex = value => Array.from(value, b => b.toString(16).padStart(2, '0')).join('');
export function requireThat(ok, message = 'Invalid credential request') { if (!ok) throw Error(message); }
export function unhex(value, length) {
  requireThat(typeof value === 'string' && value.length <= 131072 && /^(?:[0-9a-f]{2})+$/.test(value) && (!length || value.length === length * 2), 'Invalid hex encoding');
  return Uint8Array.from(value.match(/../g), b => parseInt(b, 16));
}
export function keys(value, expected) {
  requireThat(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === expected.split(',').sort().join(','), 'Unexpected fields');
}
let initialized;
const tagSchema = TAG_SCHEMA;
export function initialize() {
  return initialized ||= (async () => {
    const url = new URL('./zkryptium/pkg/aipocalypse_bbs_bg.wasm', import.meta.url);
    const module_or_path = url.protocol === 'file:' ? await (await import('node:fs/promises')).readFile(url) : url;
    await init({ module_or_path });
    requireThat(ATTRIBUTE_COUNT === 5, 'The Rust profile requires five tag fields');
  })();
}
const call = (name, ...args) => {
  try { return W[name](...args); } catch (error) { throw Error(String(error)); }
};
export function newIssuer() { return call('new_issuer'); }
export function configuration(secret, serviceId = AIPOCALYPSE_SERVICE_ID) {
  unhex(secret, 32);
  const config = { version: VERSION, serviceId, tagSchema, publicKey: call('public_key', secret) };
  validateConfiguration(config); return config;
}
export function validateConfiguration(config) {
  keys(config, 'version,serviceId,tagSchema,publicKey');
  requireThat(config.version === VERSION && config.tagSchema === tagSchema, 'Unsupported credential version or tag vocabulary');
  requireThat(typeof config.serviceId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(config.serviceId), 'Invalid forum identifier');
  unhex(config.publicKey, 96); call('validate_key', config.publicKey);
}
const header = config => JSON.stringify([VERSION, config.serviceId, config.tagSchema, config.publicKey]);
const known = (epoch, attributes) => JSON.stringify([epoch, ...attributes].map(String));
export function newRequest(config, epoch, holderSecret) {
  validateConfiguration(config);
  requireThat(Number.isSafeInteger(epoch) && epoch >= 0, 'Invalid epoch');
  if (holderSecret !== undefined) unhex(holderSecret, 32);
  const { secret, blinding, commitment } = JSON.parse(call('new_request', holderSecret));
  return { secret, blinding, request: { epoch, commitment } };
}
export function validateRequest(config, wire) {
  validateConfiguration(config);
  keys(wire, 'epoch,commitment'); requireThat(Number.isSafeInteger(wire.epoch) && wire.epoch >= 0, 'Invalid epoch');
  unhex(wire.commitment, 144); call('validate_request', wire.commitment);
}
export function issue(secret, wire, attributes, serviceId = AIPOCALYPSE_SERVICE_ID, issuerEntropy) {
  requireThat(validAttributes(attributes), 'Invalid issuer tag IDs or combination');
  const config = configuration(secret, serviceId); validateRequest(config, wire);
  if (issuerEntropy !== undefined) unhex(issuerEntropy, 32);
  return { epoch: wire.epoch, attributes, ...JSON.parse(call('issue', secret, wire.commitment, issuerEntropy, header(config), known(wire.epoch, attributes))) };
}
export function finish(config, pending, response) {
  keys(pending, 'secret,blinding,request'); validateRequest(config, pending.request);
  keys(response, 'epoch,attributes,signature,issuerEntropy');
  requireThat(response.epoch === pending.request.epoch && validAttributes(response.attributes), 'Unexpected issuance tag IDs or combination');
  for (const value of [pending.secret, pending.blinding, response.issuerEntropy]) unhex(value, 32);
  unhex(response.signature, 80);
  const nymSecret = call('finish', config.publicKey, response.signature, pending.secret, pending.blinding, response.issuerEntropy, header(config), known(response.epoch, response.attributes));
  return { signature: response.signature, secret: pending.secret, blinding: pending.blinding, nymSecret, epoch: response.epoch, attributes: response.attributes };
}
export function validatePost(post) {
  keys(post, 'epoch,board,thread,text,idMode,idContext,nonce,tags');
  requireThat(Number.isSafeInteger(post.epoch) && post.epoch >= 0 && ['agi', 'mnm', 'puc', 'off'].includes(post.board), 'Invalid epoch or board');
  unhex(post.thread, 16); unhex(post.nonce, 32);
  requireThat(typeof post.text === 'string' && post.text.trim().length > 0 && post.text.length <= 4000, 'Invalid post text');
  requireThat(['thread', 'saved'].includes(post.idMode) && typeof post.idContext === 'string' && /^[0-9]{1,9}$/.test(post.idContext), 'Invalid posting ID context');
  requireThat(Array.isArray(post.tags) && post.tags.length <= ATTRIBUTE_COUNT, 'Invalid tags');
  let last = 1;
  for (const tag of post.tags) {
    requireThat(Array.isArray(tag) && tag.length === 2 && Number.isInteger(tag[0]) && tag[0] > last && validTag(tag[0], tag[1]), 'Invalid tag ID or slot');
    last = tag[0];
  }
  requireThat(!(post.tags.some(([i]) => i === 2) && post.tags.some(([i]) => i === 3)), 'Employer replaces employer class');
  // A domain tag inside one employer can narrow to a single person, so the two are never combined.
  requireThat(!(post.tags.some(([i]) => i === 3) && post.tags.some(([i]) => i >= 4)), 'Employer replaces domain tags');
}
function scope(config, post) {
  const parts = post.idMode === 'saved' ? ['saved', post.idContext] : ['thread', post.board, post.thread, post.idContext];
  return JSON.stringify([POSTING_ID_DERIVATION, config.serviceId, ...parts]);
}
const presentationHeader = (config, post) => JSON.stringify([VERSION, config.serviceId, config.tagSchema, config.publicKey,
  post.epoch, post.board, post.thread, post.text, post.idMode, post.idContext, post.nonce, post.tags]);
// Public tag slots retain their vocabulary IDs; Rust signer indexes start at zero.
const indexes = post => JSON.stringify([0, ...post.tags.map(([i]) => i - 1)]);
export function present(config, credential, post) {
  validatePost(post); validateConfiguration(config);
  keys(credential, 'signature,secret,blinding,nymSecret,epoch,attributes');
  requireThat(credential.epoch === post.epoch && validAttributes(credential.attributes), 'Invalid credential epoch or attributes');
  unhex(credential.signature, 80); unhex(credential.nymSecret, 32); unhex(credential.blinding, 32);
  return { post, ...JSON.parse(call('present', config.publicKey, credential.signature, credential.nymSecret, credential.blinding,
    header(config), presentationHeader(config, post), scope(config, post), known(credential.epoch, credential.attributes), indexes(post))) };
}
// Mathematical archive validity does not establish acceptance time or completeness.
export function verifyPresentation(config, envelope) {
  try {
    keys(envelope, 'post,pseudonym,proof'); validateConfiguration(config); validatePost(envelope.post);
    unhex(envelope.pseudonym, 48); unhex(envelope.proof);
    const post = envelope.post;
    call('verify', config.publicKey, envelope.proof, envelope.pseudonym, header(config), presentationHeader(config, post), scope(config, post),
      JSON.stringify([post.epoch, ...post.tags.map(([, value]) => value)].map(String)), indexes(post));
    return true;
  } catch { return false; }
}
export const verifyCurrent = (config, envelope, now = Date.now()) => envelope?.post?.epoch === epochAt(now) && verifyPresentation(config, envelope);

export const recoverySecret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const recoveryAAD = config => utf8(JSON.stringify(['aipocalypse-bbs-nym-recovery-v1', config.version, config.serviceId, config.tagSchema, config.publicKey]));
export function validateVault(vault) {
  keys(vault, 'version,iv,ciphertext');
  requireThat(vault.version === 1, 'Unsupported recovery format');
  // A sealed pending request is about 1 KB; the cap keeps vaults from bloating storage.
  requireThat(typeof vault.ciphertext === 'string' && vault.ciphertext.length <= 4096, 'Recovery vault too large');
  unhex(vault.iv, 12); unhex(vault.ciphertext);
}
export async function seal(config, secret, plaintext) {
  validateConfiguration(config);
  const key = await crypto.subtle.importKey('raw', unhex(secret, 32), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: recoveryAAD(config) }, key, utf8(JSON.stringify(plaintext)));
  return { version: 1, iv: hex(iv), ciphertext: hex(new Uint8Array(ciphertext)) };
}
export async function open(config, secret, vault) {
  validateVault(vault); validateConfiguration(config);
  const key = await crypto.subtle.importKey('raw', unhex(secret, 32), 'AES-GCM', false, ['decrypt']);
  let plaintext;
  try { plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(vault.iv, 12), additionalData: recoveryAAD(config) }, key, unhex(vault.ciphertext)); }
  catch { throw Error('Recovery authentication failed. Check the secret and original configuration.'); }
  return JSON.parse(new TextDecoder().decode(plaintext));
}
