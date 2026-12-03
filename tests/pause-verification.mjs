// Test-only preload: preserve real cryptography and pause its completed result
// before the server's post-verification membership check. Never used in deploys.
import { Barretenberg } from '@aztec/bb.js';

let armed = false, resume;
process.on('message', message => {
  if (message === 'arm-verification') { armed = true; process.send('verification-armed'); }
  if (message === 'resume-verification') { resume?.(); resume = null; }
});
const create = Barretenberg.new.bind(Barretenberg);
Barretenberg.new = async (...args) => {
  const api = await create(...args), verify = api.circuitVerify.bind(api);
  api.circuitVerify = async (...args) => {
    const result = await verify(...args);
    if (armed && result.verified) {
      armed = false;
      await new Promise(resolve => { resume = resolve; process.send('verification-paused'); });
    }
    return result;
  };
  return api;
};
