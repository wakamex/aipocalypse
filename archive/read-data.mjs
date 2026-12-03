import { hex, sha } from '../protocol/shared.mjs';

export async function readPublic(config) {
  for (const source of config.dataSources) {
    try {
      const base = new URL(source, location.href);
      const response = await fetch(new URL('manifest.json', base), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache', signal: AbortSignal.timeout(4000) });
      if (!response.ok) continue;
      const manifest = await response.json();
      if (manifest.version !== 1) throw new Error('Unsupported manifest');
      if (config.manifestPublicKey) {
        const { signature, ...body } = manifest;
        if (signature?.publicKey !== config.manifestPublicKey) throw new Error('Untrusted manifest signer');
        const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
        const key = await crypto.subtle.importKey('spki', decode(config.manifestPublicKey), 'Ed25519', false, ['verify']);
        if (!await crypto.subtle.verify('Ed25519', key, decode(signature.value), new TextEncoder().encode(JSON.stringify(body)))) throw new Error('Invalid manifest signature');
      }
      const result = { manifest, source: base.href };
      for (const name of ['snapshot', 'posts', 'archive']) {
        const ref = manifest[name];
        if (!/^[0-9a-f]{64}$/.test(ref?.sha256) || ref.path !== `objects/${ref.sha256}.json`) throw new Error('Invalid object reference');
        if (name === 'archive') { result.archiveUrl = new URL(ref.path, base).href; continue; }
        const object = await fetch(new URL(ref.path, base), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
        if (!object.ok) throw new Error('Missing public object');
        const raw = new Uint8Array(await object.arrayBuffer());
        if (hex(await sha(raw)) !== ref.sha256) throw new Error('Public object integrity mismatch');
        result[name] = JSON.parse(new TextDecoder().decode(raw));
      }
      return result;
    } catch { /* Try the next independently configured public mirror. */ }
  }
  throw new Error('Public data is unavailable. Your draft remains in this browser.');
}
