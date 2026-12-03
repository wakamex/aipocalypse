const protocol = await import('../../protocol/bbs.mjs');
await protocol.initialize();
const methods = { newRequest: protocol.newRequest, finish: protocol.finish, present: protocol.present, verify: protocol.verifyPresentation, seal: protocol.seal, open: protocol.open };
self.onmessage = async ({ data: { id, method, args } }) => {
  try { self.postMessage({ id, result: await methods[method](...args) }); }
  catch (error) { self.postMessage({ id, error: error.message }); }
};
self.postMessage({ ready: true });
