import { mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { signManifest } from '../archive/manifest-signature.mjs';

// Objects first, manifest last. Readers never observe a partially published generation.
export function publish(directory, { members, root, posts, archive, authMode, enrollmentPolicy, generation }, signingKey) {
  mkdirSync(join(directory, 'objects'), { recursive: true });
  let manifest = { version: 1, publishedAt: new Date().toISOString(), authMode, ...(generation !== undefined && { generation }) };
  if (enrollmentPolicy) manifest.enrollmentPolicy = enrollmentPolicy;
  for (const [name, value] of Object.entries({ snapshot: { members, root }, posts, archive })) {
    const content = JSON.stringify(value);
    const digest = createHash('sha256').update(content).digest('hex');
    const path = `objects/${digest}.json`, target = join(directory, path);
    if (!existsSync(target)) { writeFileSync(target + '.tmp', content); renameSync(target + '.tmp', target); }
    manifest[name] = { path, sha256: digest };
  }
  if (signingKey) manifest = signManifest(manifest, signingKey);
  writeFileSync(join(directory, 'manifest.json.tmp'), JSON.stringify(manifest));
  renameSync(join(directory, 'manifest.json.tmp'), join(directory, 'manifest.json'));
  return manifest;
}
