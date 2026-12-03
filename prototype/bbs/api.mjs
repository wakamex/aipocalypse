import { CredentialStore } from '../../server/credential-store.mjs';
import { initialize, epochAt, keys } from '../../protocol/bbs.mjs';
import { attributesForEmployerId } from '../../protocol/tag-vocabulary.mjs';

const accounts = { alice: attributesForEmployerId(2), bob: attributesForEmployerId(8388608) };
const json = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
export async function createAPI(path, { now = Date.now } = {}) {
  await initialize();
  const store = new CredentialStore(path);
  const handler = async (req, res, next) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/')) return next();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      if (req.method === 'GET' && path === '/api/config') return json(res, 200, { config: store.config, epoch: epochAt(now()), authMode: 'local-synthetic' });
      if (req.method === 'GET' && path === '/api/archive') {
        const query = new URL(req.url, 'http://localhost').searchParams;
        if ([...query.keys()].some(key => key !== 'after') || query.getAll('after').length > 1) throw Error('Invalid archive query');
        const after = query.get('after') ?? '0';
        if (!/^(0|[1-9][0-9]*)$/.test(after)) throw Error('Invalid archive cursor');
        return json(res, 200, store.archive(Number(after)));
      }
      if (req.method !== 'POST') return json(res, 404, { error: 'Not found' });
      if (req.headers.origin !== `http://${req.headers.host}`) throw Error('Same-origin request required');
      if (req.headers.cookie || req.headers.authorization) throw Error('This synthetic prototype does not use login cookies or authorization headers');
      if (req.headers['content-type'] !== 'application/json') throw Error('JSON required');
      let length = 0; const chunks = [];
      for await (const chunk of req) { length += chunk.length; if (length > 40000) throw Error('Request too large'); chunks.push(chunk); }
      const data = JSON.parse(Buffer.concat(chunks).toString());
      if (path === '/api/post') return json(res, 201, store.accept(data, now()));
      if (path === '/api/demo/enroll') {
        keys(data, 'account,request,vault');
        if (!Object.hasOwn(accounts, data.account)) throw Error('Ineligible synthetic account');
        return json(res, 200, store.enroll(data.account, data.request, data.vault, accounts[data.account], now()));
      }
      if (path === '/api/demo/recover') {
        keys(data, 'account,epoch');
        if (!Object.hasOwn(accounts, data.account)) throw Error('Ineligible synthetic account');
        if (data.epoch !== null && (!Number.isSafeInteger(data.epoch) || data.epoch < 0 || data.epoch > epochAt(now()))) throw Error('Invalid recovery epoch');
        return json(res, 200, store.recover(data.account, data.epoch));
      }
      return json(res, 404, { error: 'Not found' });
    } catch (error) { return json(res, 400, { error: error.message, rejectedAtCheck: error.rejectedAtCheck === true }); }
  };
  return { store, handler };
}
