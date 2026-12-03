# Local BBS browser prototype

The browser now uses patched ZKryptium for blind issuance, anonymous posting and credential-bound IDs. The implementation uses the draft's integrated pseudonym proof and has no Dock dependency, composite equality statement, membership tree or downloaded proving parameters. The old implementation and its design comparisons are retained in Git history through `c0859dd`.

This is a loopback-only fixture with synthetic Alice and Bob accounts. The main forum integrates the same profile with X enrollment, boards, private issuance backups and public mirrors. Deployed services remain unchanged. See the [integrated review map](../../docs/REVIEW.md).

## Build and run

Use Node 24 or newer, Rust with the `wasm32-unknown-unknown` target, and wasm-pack. The recorded build uses Rust 1.98.1, wasm-pack 0.14.0 and wasm-bindgen 0.2.100. Rust dependencies are locked in `protocol/zkryptium/Cargo.lock`; JavaScript dependencies use the root lockfile.

```sh
git submodule update --init protocol/zkryptium/vendor
npm ci --ignore-scripts
npm run build:bbs
npm run prototype:bbs:prepare
npm run prototype:bbs
```

The library submodule is pinned to the reviewed local fork revision `03b15310f25ffb60caa0d98e877e1683a970bf1a`. Its patches have not been pushed. Another machine cannot fetch this revision from GitHub until publication is explicitly authorized; a local clone containing it can supply the submodule meanwhile. The build rejects a different revision or tracked source edits, passes Cargo `--locked`, and records source, lockfile, JavaScript and WASM hashes in ignored `protocol/zkryptium/pkg/build.json`. This is build provenance, not an independent reproducible-build attestation.

Open `http://127.0.0.1:5180/prototype/bbs/`. Verify with a blank composer, save the generated recovery secret in a password manager, select optional tags and post. Each post has an ID. Thread IDs repeat within their thread; saved IDs work across threads. Selecting a new numeric slot rolls the ID. The numeric selector is a minimal test UI.

Preparation creates `private/bbs-nym-v1.sqlite` and writes only its public configuration to `private/bbs-nym-release.json`, refusing to overwrite an existing pin. `BBS_DB`, `BBS_RELEASE` and `BBS_PORT` select separate local fixtures. In-workspace databases must be under ignored `private/`. Old databases, packets and browser credentials are incompatible and are never migrated automatically. No existing runtime data is deleted.

`npm run prototype:bbs:build` creates the compiled static fixture in `dist-bbs/`, embedding the approved public configuration without opening the issuer database or consulting an API. The API cannot supply a different key, vocabulary or epoch to a fresh browser. Authentic initial delivery of that frontend remains a deployment responsibility.

## Components

| File | Responsibility |
| --- | --- |
| `protocol/zkryptium/src/lib.rs` | Thin WASM bridge to the fixed SHA-256 BBS profile and library-owned parsers |
| `protocol/bbs.mjs` | Tag and epoch policy, public headers, posting-ID scope, wire validation, AES-GCM recovery |
| `server/credential-store.mjs` | Private SQLite issuance records, stable issuer entropy, duplicate prevention and public post projection |
| `prototype/bbs/api.mjs` | Synthetic eligibility boundary, posting and paginated archive endpoints |
| `prototype/bbs/worker.mjs` | Browser cryptography off the UI thread |
| `prototype/bbs/app.mjs` | Signup, disclosure, IDs, exact retries, recovery and archive verification |

Posting requests omit account identity, login cookies, authorization headers, the issuance commitment and all holder secrets. The issuer still sees who enrolls. Network metadata, identifying content, rare disclosures and malicious frontend code can defeat anonymity. Sharing a credential shares its posting authority; duplicate enrollment prevention cannot stop a holder copying their own secrets.

## Recovery and renewal

The browser encrypts its pending issuance before sending it. The server saves that ciphertext with the exact response and account/epoch record. The recovery secret stays in the browser and the user's backup. Recovering the server vault restores the original credential, including after expiry; enrollment in the current epoch then reuses the holder input. The server reuses its original per-account entropy, preserving posting IDs through renewal.

An exported encrypted packet also preserves local thread/ID selections, drafts, uncertain posts and interrupted renewal state. Server vault recovery restores the credential but cannot recover later local UI choices. Thread IDs can be rederived by replying to the original thread; saved IDs require the original slot number. Keep an up-to-date packet if exact local-state restoration matters. Losing both browser state and the recovery secret prevents recovery of that credential.

The browser stores the credential and recovery secret in local storage. Trusted frontend code can read both. Server storage contains authenticated enrollment identities, signing material, encrypted vaults, issuance responses and per-account entropy; it must never be published. The public archive is an explicit projection containing only public configuration and accepted proof envelopes.

## Verification

```sh
npm run test:bbs
npm run test:bbs:browser
npm test
```

Install missing browser binaries with `npx playwright install chromium firefox`. Use a writable `TMPDIR` if the system temporary filesystem is full. Browser results go to ignored `test-output/`. Tests use real WASM cryptography, local SQLite and synthetic accounts. See [protocol](PROTOCOL.md), [results](RESULTS.md) and [remaining integration requirements](AUDIT_STATUS.md).
