# BBS+ second-pass validation results

Run date: September 11, 2026 in America/Toronto. Host UTC completion time was September 12, 2026.

No real accounts, credentials, production endpoints, remote buckets, deployment configuration, denial-of-service load, or application modifications were used. Synthetic SQLite files were created under the operating system temporary directory and removed by the validation script at process exit.

## Focused BBS+ suite

Command:

```sh
npm run test:bbs
```

Result: 7 tests passed, 0 failed, in 2.96 seconds according to the Node test runner. The cases covered database-path rejection, post and tag binding, blind-request knowledge, encrypted recovery and ID continuity, SQLite restart, concurrent duplicate prevention, and acknowledged issuance after an abrupt child-process termination.

## Full Node suite

Command:

```sh
npm test
```

Result: 50 tests passed, 0 failed, in 4.44 seconds according to the Node test runner. This was the existing 43-test application suite plus the seven BBS+ cases.

## Targeted privacy-boundary validation

Command:

```sh
node audits/2026-09-11-codex-bbs-second-pass/validate-privacy-boundaries.mjs
```

Result: 6 checks passed.

```text
account/epoch duplicate boundary: exact retry returned the first response; a different request and an invalid possession proof were rejected
tree-free public transcript: account, issuance commitment, and undisclosed unique tags were absent from the public archive
issuer-assigned tag watermark: two tags with the same visible letters had distinct raw strings, and the disclosed raw value uniquely matched one account in retained issuance records
presentation randomization and intentional IDs: proof bytes changed; the selected saved ID stayed stable; another slot produced a different ID
issuance and posting-ID issuer scope: the same blind request was accepted under two issuer keys, and its saved-ID pseudonym was identical under both keys, although presentation proofs remained key-bound
stale private-state rollback: two independent credentials for one account/epoch verified after issuance continued from two copies of the same pre-issuance database
```

The stale-state check copied a closed, pre-issuance synthetic database twice, then continued issuance independently from each copy. It is a safe state-consistency test, not a production or denial-of-service reproduction.

## Installed dependency and advisory checks

Commands:

```sh
npm ls @docknetwork/crypto-wasm-ts crypto-wasm-new @docknetwork/crypto-wasm buffer --all
npm audit --omit=dev --json
npm view @docknetwork/crypto-wasm-ts time --json
npm view @docknetwork/crypto-wasm time --json
```

Result: the installed graph contained `@docknetwork/crypto-wasm-ts` 0.67.0, its deduplicated alias `crypto-wasm-new` for `@docknetwork/crypto-wasm` 0.33.0, and `buffer` 6.0.3. The npm advisory response reported 0 known vulnerabilities across 58 production dependencies and 180 total dependencies. This is an advisory lookup, not cryptographic assurance. The registry records show that the wrapper versions were published January 10, 2025 and July 19, 2024 respectively.

## Browser evidence inspected but not rerun

The existing [raw browser output](../../test-output/bbs-browser.json) records Chromium 145.0.7632.6 and Firefox 146.0.1, ten successful scenario groups per browser, and empty error arrays. I read that output and [the runner source](../../prototype/bbs/test/browser.mjs). I did not independently rerun it because the runner writes to the shared `test-output/bbs-browser.json` path and the audit instructions require new artifacts to remain under this audit directory.

## Environment and reviewed hashes

Node was `v22.22.2`, npm was `10.9.7`, and the repository `HEAD` remained `4ad54393946ec3473b1ea43dbe1d32eca7995733`. The relevant implementation was intentionally uncommitted.

| File | SHA-256 |
| --- | --- |
| `protocol/bbs.mjs` | `d447e649adc26dbe1c5f283b0c6bc82c6a54427c6d0acfe3d014cd09ed768d48` |
| `server/credential-store.mjs` | `67e7eb8f887f83d9c702899131a4bed29ffc339ab5fb8226b5551f6ef76c53f7` |
| `prototype/bbs/api.mjs` | `4bcbcc08372ffd8bdc0a75a046a7e7f8a788355d78a6fbe1f420f7962a2e0b21` |
| `prototype/bbs/app.mjs` | `10b67b3467b1ac5c3188c9ba5dda5367ebdcd6a2f10c12950e64c95891b2b9e1` |
| `prototype/bbs/worker.mjs` | `10961add259736dedecb6953e9b65106890f09b09528d58cc784d9a59af4de9b` |
| `prototype/bbs/serve.mjs` | `efecd972aff55e8c49f5a0227b245103bfb543a9e128a11842f000ae0315263e` |
| `prototype/bbs/index.html` | `8a64065b4be5b52ea6b0ccc3acb5fc0bdf95206f1029bb3260456b1e25186e0a` |
| `package-lock.json` | `a779ca5da780fd38cacef591a234f2c53a3cbc1405f2c3789e272839c29d35d0` |
| `test-output/bbs-browser.json` | `110c581145eddd385b6c2277e83f9eee327e624d613707f41399b47e812834f1` |
