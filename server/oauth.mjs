import { createHash, randomBytes } from 'node:crypto';

export function challenge(verifier) { return createHash('sha256').update(verifier).digest('base64url'); }
export function transaction(commitment) {
  return { commitment, state: randomBytes(32).toString('base64url'), verifier: randomBytes(32).toString('base64url'), expires: Date.now() + 600_000 };
}
export function authorizationUrl(tx, clientId, redirectUri) {
  const url = new URL('https://x.com/i/oauth2/authorize');
  url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri,
    scope: 'tweet.read users.read', state: tx.state, code_challenge: challenge(tx.verifier), code_challenge_method: 'S256' });
  return url.href;
}
export async function authenticatedXId(tx, code, { clientId, clientSecret, redirectUri }) {
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: tx.verifier });
  if (clientSecret) headers.Authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString('base64');
  else body.set('client_id', clientId);
  const tokenResponse = await fetch('https://api.x.com/2/oauth2/token', { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
  if (!tokenResponse.ok) throw new Error('X token exchange failed. Try verifying again.');
  const token = await tokenResponse.json();
  if (typeof token.access_token !== 'string' || token.token_type?.toLowerCase() !== 'bearer') throw new Error('Unexpected X token response');
  const response = await fetch('https://api.x.com/2/users/me', { headers: { Authorization: 'Bearer ' + token.access_token }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error('Could not check the authenticated X account.');
  const result = await response.json();
  if (!/^\d+$/.test(result.data?.id ?? '')) throw new Error('Unexpected X account response');
  // No refresh scope, persistent access token, or provider data in the returned value.
  return result.data.id;
}
