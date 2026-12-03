import * as p from '../protocol/bbs.mjs';
const methods = { newRequest: p.newRequest, finish: p.finish, present: p.present, preview: (config, credential, post) => p.present(config, credential, post).pseudonym, verify: p.verifyPresentation, seal: p.seal, open: p.open };
self.onmessage = async ({ data: { id, action, args = [] } }) => {
  try {
    await p.initialize();
    if (action === 'prepare') return self.postMessage({ id, result: true });
    if (!Object.hasOwn(methods, action)) throw Error('Unknown credential operation');
    const started = performance.now(), result = await methods[action](...args);
    self.postMessage({ id, result, ms: performance.now() - started });
  } catch (error) { self.postMessage({ id, error: error.message }); }
};
