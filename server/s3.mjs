// Shared AWS CLI transport. Callers choose distinct private or public buckets;
// credentials are process-local and omitted from reported transport errors.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
export async function s3(provider, operation, args) {
  const url = new URL(provider.endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || !(/^[a-f0-9]+\.r2\.cloudflarestorage\.com$/.test(url.hostname) || /^s3\.[a-z0-9-]+\.backblazeb2\.com$/.test(url.hostname))) throw new Error('Unapproved storage endpoint');
  if (!provider.id || !provider.secret) throw new Error('Missing storage credentials');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('AWS_')));
  Object.assign(env, { AWS_ACCESS_KEY_ID: provider.id, AWS_SECRET_ACCESS_KEY: provider.secret, AWS_CONFIG_FILE: '/dev/null', AWS_SHARED_CREDENTIALS_FILE: '/dev/null', AWS_EC2_METADATA_DISABLED: 'true', AWS_MAX_ATTEMPTS: '1', AWS_PAGER: '' });
  try {
    const { stdout } = await exec('aws', ['--endpoint-url', provider.endpoint, '--region', provider.region, '--no-cli-pager', '--no-paginate', 's3api', operation, '--bucket', provider.bucket, ...args], { env, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    return JSON.parse(stdout || '{}');
  } catch (error) {
    const code = error.stderr?.match(/An error occurred \(([^)]+)\)/)?.[1] || 'transport-or-cli-error';
    throw new Error(`${provider.name}: ${operation}: ${code}`);
  }
}
