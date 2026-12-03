# Positive review checks

Run from the application root:

```sh
TMPDIR=/code/aipocalypse-public/private node audits/2026-09-12-integrated-bbs-review/positive-checks.mjs
```

Recorded on 2026-09-12 with Node `v22.14.0`. Exit code 0. SQLite emitted its standard experimental-feature warning. The three check groups passed. No requests were sent to external services.

```text
recorded source, lockfile, JavaScript and WASM hashes match loaded files: pass
real WASM issuance, exact retry, encrypted recovery, stable renewal pseudonym, randomized presentations and accepted retry after expiry: pass
two directory provider positive backup and restoration preserves both account epochs exactly: pass
```

| Inspected input | Value |
| --- | --- |
| Application commit | `507223cb06de9bbd6697c2f3fa83b7f3c3419d7c` |
| Vendor revision, matched recorded build metadata | `03b15310f25ffb60caa0d98e877e1683a970bf1a` |
| Cargo.toml SHA-256 | `96160aefc929ef5a4832e8803f78364f252c6577110631fbaa646c6e7bfa4e46` |
| Cargo.lock SHA-256 | `04eba43edd86e9fba678419bcd0e4d1724e85505d9551e2c47a25bd620cc29d4` |
| Bridge src/lib.rs SHA-256 | `abf39b3ed176e717933dd77c5eeabbffd07f7decf60e2700a931c916106421aa` |
| Generated JavaScript SHA-256 | `c348d91dfe3c36f17f7a8ad0e7ecf0030572a765fa3380b67e2344143fecdfdb` |
| Generated WASM SHA-256 | `c9fe4fd9c7a2e96f5d51ba29b1fd44a309a796666ed802c5bcd9507925f65aeb` |
| Recorded build Rust version | `rustc 1.98.1 (48a229cea 2026-09-01)` |
| Recorded build wasm-pack version | `wasm-pack 0.14.0` |
| Synthetic restore scratch | `/code/aipocalypse-public/private/integrated-bbs-positive-kFfDuo` |

The script compares already generated artifacts to local build metadata. It does not rebuild them, authenticate the metadata externally, inspect real release keys or contact deployed hosting. Synthetic account epochs use an explicit logical time of `200 * EPOCH_MS + 1000`, and renewal advances exactly one common epoch. There are no negative proof fixtures or induced provider failures in this supporting script. Findings are based on source evidence.
