import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { s3 } from './s3.mjs';
import { publicReferences } from './bbs-publication.mjs';

// Public JSON only. This bucket and its credentials are separate from recovery storage.
export async function publishRemote(directory, manifest, env) {
  const provider = {
    name: 'public-data', bucket: env.PUBLIC_S3_BUCKET, endpoint: env.PUBLIC_S3_ENDPOINT,
    region: env.PUBLIC_S3_REGION || 'auto', id: env.PUBLIC_S3_ACCESS_KEY_ID, secret: env.PUBLIC_S3_SECRET_ACCESS_KEY,
  };
  return publishTo(directory, manifest, provider);
}

export async function publishTo(directory, manifest, provider) {
  if (!provider.bucket) throw new Error('A dedicated public-data bucket is required');
  const temporary = mkdtempSync(join(directory, 'publication-'));
  try {
    const refs = manifest.version === 2 ? publicReferences(manifest) : ['snapshot', 'posts', 'archive'].map(name => manifest[name]);
    for (let offset = 0; offset < refs.length; offset += 4) {
    const results = await Promise.allSettled(refs.slice(offset, offset + 4).map(async ref => {
      const path = ref.path;
      if (!/^objects\/[a-f0-9]{64}\.json$/.test(path)) throw new Error('Invalid public object path');
      if (provider.uploaded?.has(path)) return;
      await s3(provider, 'put-object', ['--key', (provider.prefix || '') + path, '--body', join(directory, path), '--content-type', 'application/json', '--cache-control', 'public, max-age=31536000, immutable']);
    }));
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
    }
    const path = join(temporary, 'manifest.json');
    writeFileSync(path, JSON.stringify(manifest));
    await s3(provider, 'put-object', ['--key', (provider.prefix || '') + 'manifest.json', '--body', path, '--content-type', 'application/json', '--cache-control', 'no-store']);
    provider.uploaded = new Set(refs.map(ref => ref.path));
  } finally { rmSync(temporary, { recursive: true }); }
}
