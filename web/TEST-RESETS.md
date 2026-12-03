# Explicit test-data resets

TEST_DATA_VERSION in reset-browser.mjs is the operator-controlled browser reset version, displayed in the footer. Increment it only alongside an intentional server test-data reset with a fresh issuer. Ordinary code deployments keep the same value. Version 2 accompanies the September 13, 2026 test reset.

On first loading a new version, the browser preserves old state under aipocalypse-before-test-reset-VERSION and removes its active credential, drafts, saved IDs, pending requests and unscoped history checkpoints. It does not silently destroy the retained copy. A credential whose stored configuration already matches the current issuer is preserved, covering people who signed up after the server reset but before the reset-aware UI deployed. All later loads retain the current version's rollback checkpoints. Lower mirror generations alone never trigger an automatic reset.

The explicit Reset this browser button remains an escape hatch if loading fails. It requires confirmation and removes only the three active application storage keys, not unrelated site storage or retained old-version copies. Changing the test-data version is a trusted application-release action, not a signal accepted from a mirror or a user-supplied query parameter.
