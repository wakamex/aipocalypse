import { initialize } from '../../../protocol/bbs.mjs';
import { CredentialStore } from '../../../server/credential-store.mjs';
await initialize();
process.once('message', data => {
  const store = new CredentialStore(data.path);
  const issued = store.enroll('alice', data.request, data.vault, data.attrs, data.now);
  process.send(issued);
  // The test parent terminates this process without closing its SQLite connection.
});
