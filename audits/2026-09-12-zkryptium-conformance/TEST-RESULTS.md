# Conformance test results and reproduction

The unmodified ZKryptium library passed 140 tests. Digital Bazaar independently accepted all 42 selected matching positive fixtures with Noble 2.2.0. With freshly resolved Noble 2.4.0, the reference accepted all 21 SHA-256 fixtures and failed all 21 SHAKE-256 fixtures. An unchanged-source, dependency-only counterfactual and a fixed-message hash check localized that difference to its hash-to-curve API integration.

## Source and runtime identity

| Input | Effective value |
| --- | --- |
| Assessment date | 2026-09-12 |
| ZKryptium | `2959148b748f569f9c119bbbc3129524bf07a326`, package 0.7.0 |
| Digital Bazaar | `1d4c17315a5d2e11c0f3f97e07dbdaf398fa3ebc`, package 3.1.1-0 |
| DIF specification fixture repository | `a6a445dd3c2a382fb8affa08a4bc077bd27bf753` |
| Rust compiler | `rustc 1.98.1 (48a229cea 2026-09-01)` |
| Cargo | 1.98.1 |
| Node | v22.14.0 |
| ZKryptium features selected | `bbsplus,bbsplus_blind,bbsplus_nym`; default features disabled |
| Resolved BLS12-381 dependency | `bls12_381_plus 0.8.18` |
| Resolved elliptic-curve abstraction | `elliptic-curve 0.13.8` |
| Resolved random library | `rand 0.8.8` |
| Resolved SHA libraries | `sha2 0.10.9`, `sha3 0.10.9` |
| Fresh JavaScript dependency resolution | `@noble/curves 2.4.0`, `@noble/hashes 2.4.0` |
| Controlled JavaScript dependency pin | `@noble/curves 2.2.0`, `@noble/hashes 2.2.0` |

The Rust lockfile is saved as [zkryptium.Cargo.lock](zkryptium.Cargo.lock). The two installed npm lock manifests are saved as [Noble 2.4.0](reference-noble240.installed-lock.json) and [Noble 2.2.0](reference-noble220.installed-lock.json). Neither upstream cryptographic source checkout had tracked changes after testing.

## Executed checks

| Check | Artifact | Result |
| --- | --- | --- |
| Upstream Rust library tests | [Output](zkryptium-test-output.txt) | 140 passed; final repeat completed in 2.23 seconds after compilation. This is test execution time, not a prover benchmark. |
| Matching positive fixtures, Noble 2.4.0 | [JSON](positive-vector-results.json) | 42 cases, 21 failures, all failures in SHAKE-256. Some failed blind-signing cases exit before producing a signature. |
| Matching positive fixtures, Noble 2.2.0 | [JSON](positive-vector-results-noble220.json) | 42 cases, 0 failures; 16 exact signature generations and 42 successful verification results. |
| Reference hash boundary, Noble 2.4.0 | [JSON](reference-hash-results.json) | Requested SHAKE/XOF override produces the default XMD result. |
| Reference hash boundary, Noble 2.2.0 | [JSON](reference-hash-results-noble220.json) | Requested SHAKE/XOF result differs from the default XMD result. |
| Draft output provenance | [JSON](inline-vector-results.json) | 26/26 blind outputs and 26/42 pseudonym outputs found verbatim after normalizing draft formatting. |

The 16 unmatched pseudonym outputs are the ten-secret additions: per ciphersuite, commitments 003/004, signatures 005/006, and proofs 101/102/103/104. They were retained as unmatched provenance records rather than classified as failed cryptographic verification. The Rust suite passes the corresponding upstream tests.

## Repeatable commands

Set `ZKROOT`, `DBROOT`, `SPECROOT` and `AUDITROOT` to dedicated checkouts and this artifact folder. Check out the exact commits above. Use the saved Rust lockfile in the ZKryptium test checkout.

Run from the ZKryptium checkout:

```sh
cargo test --locked --lib --no-default-features --features bbsplus,bbsplus_blind,bbsplus_nym --quiet
```

The actual successful runs set `TMPDIR` and `CARGO_TARGET_DIR` to a scratch directory on a disk-backed filesystem. The first compilation attempt on the host's full temporary filesystem failed with a storage error; it did not produce a cryptographic test result. No existing files were deleted to work around it.

For Digital Bazaar, the initial reference dependencies were installed using:

```sh
npm install --omit=dev --ignore-scripts --no-audit --no-fund
```

For the controlled reference run, use a separate checkout at the same commit and run:

```sh
npm install --omit=dev --ignore-scripts --no-audit --no-fund --no-save @noble/curves@2.2.0 @noble/hashes@2.2.0
```

This is an assessment reference environment, not a production dependency recommendation. Fresh resolution is time-dependent; use the recorded installed manifests and hashes to identify the actual dependencies being compared.

Run the comparison and benign dependency-boundary check against each reference checkout:

```sh
node "$AUDITROOT/check-positive-vectors.mjs" "$ZKROOT" "$DBROOT" "$SPECROOT"
node "$AUDITROOT/check-reference-hash.mjs" "$DBROOT"
```

The positive-vector script exits nonzero if a valid fixture fails verification, a generated signature differs, or an invocation errors. The final 2.4.0 result intentionally has exit status 1; the 2.2.0 result has status 0. The harness selects only fixtures marked valid and handles null optional fixture fields as the protocol's empty/default values. An initial harness run lacked that normalization; it was corrected before the recorded comparison. Neither library was modified.

Download the two pinned IETF plaintext extension drafts listed below and run:

```sh
node "$AUDITROOT/check-inline-vectors.mjs" "$ZKROOT" "$BLIND02_TEXT" "$NYM03_TEXT"
```

This provenance script reports unmatched outputs without treating them as protocol failures. It extracts complete quoted hexadecimal values after removing pagination; it does not fabricate missing inputs.

## Specification and fixture provenance

| Source | SHA-256 of downloaded plaintext |
| --- | --- |
| [Base BBS draft-10](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-signatures-10.txt) | `8a343b4bb179bcccc3e5b38d19cd68f89a9a4f95de53c7b65b285e3df805cf41` |
| [Blind BBS draft-02](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-blind-signatures-02.txt) | `b38acd6e6ea342ba858e5d1a51d4f4e468c52d133f524346d99cc5f03cf85318` |
| [Blind BBS draft-03](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-blind-signatures-03.txt) | `0e19cc388f42c88112daf601f337d60302814baf2bcdca7a34db236930c2cae7` |
| [Pseudonym draft-03](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-per-verifier-linkability-03.txt) | `e2d43f6f55df75ed679da2cd83c447bcb146b9fb3f82e4660b3166bc5fed172d` |

Rust lockfile SHA-256: `e59de6895fe8c071c60284d8c1fa8e0806a668c438be2a7df94c1e6dcc4a3643`.

Base fixture provenance was compared to [the pinned DIF fixture tree](https://github.com/decentralized-identity/bbs-signature/tree/a6a445dd3c2a382fb8affa08a4bc077bd27bf753/tooling/fixtures/fixture_data). Per-fixture hashes and exact-byte comparison results are in both positive-vector JSON artifacts. Reference source and dependency-file hashes are in the hash-check artifacts.

## Coverage boundary

The added scripts use public positive fixtures and fixed public inputs only. No malformed cryptographic inputs, bypass tooling, live accounts, application secrets or production endpoints were used. Decoder and input-shape findings are source-to-contract observations. No claim is made that every such observation results in accepted invalid proofs.

The upstream Rust tests include their existing cases; this work did not add a negative-input campaign. Independent checks cover base and blind operations, not full pseudonym-03 interoperability. No browser/WASM build, production-randomness test, timing/side-channel assessment or new cryptographic security proof was performed. Application code and deployments are unchanged.
