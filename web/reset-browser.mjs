import { sameConfiguration } from '../protocol/credential-policy.mjs';

// Bump only with an intentional server test-data/issuer reset, not UI deployments.
export const TEST_DATA_VERSION = 3;
const VERSION_KEY = 'aipocalypse-test-data-version';
const STATE_KEYS = ['aipocalypse-browser-bbs-v1', 'aip-bbs-seen-generation', 'aip-bbs-seen-index'];

export function prepareBrowserState(storage, pinned) {
  if (storage.getItem(VERSION_KEY) === String(TEST_DATA_VERSION)) return false;
  const previous = Object.fromEntries(STATE_KEYS.map(key => [key, storage.getItem(key)]));
  const state = JSON.parse(previous[STATE_KEYS[0]] || 'null');
  // Preserve credentials acquired after the server reset but before this UI update.
  const current = sameConfiguration(state?.config, pinned);
  if (!current && Object.values(previous).some(value => value !== null)) {
    storage.setItem(`aipocalypse-before-test-reset-${TEST_DATA_VERSION}`, JSON.stringify(previous));
    resetBrowserState(storage);
  }
  storage.setItem(VERSION_KEY, String(TEST_DATA_VERSION));
  return !current;
}

export function resetBrowserState(storage) {
  for (const key of STATE_KEYS) storage.removeItem(key);
}
