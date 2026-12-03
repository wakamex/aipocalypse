import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

export function signManifest(manifest, pem) {
  const key = createPrivateKey(pem);
  const publicKey = createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
  return { ...manifest, signature: { publicKey, value: sign(null, Buffer.from(JSON.stringify(manifest)), key).toString('base64') } };
}
export function verifyManifest(manifest, publicKey) {
  const { signature, ...body } = manifest;
  if (!signature || signature.publicKey !== publicKey || !verify(null, Buffer.from(JSON.stringify(body)),
    createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' }), Buffer.from(signature.value, 'base64'))) throw Error('Untrusted public manifest');
  return body;
}
