import { parentPort, workerData } from 'node:worker_threads';
import { initialize } from '../../../protocol/bbs.mjs';
import { CredentialStore } from '../../../server/credential-store.mjs';
await initialize();
const store = new CredentialStore(workerData.path);
try { store.enroll('alice', workerData.request, workerData.vault, workerData.attrs, workerData.now); parentPort.postMessage({ ok: true }); }
catch (error) { parentPort.postMessage({ ok: false, error: error.message }); }
finally { store.close(); }
