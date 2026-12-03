# ZKryptium browser flow results

The replacement completes signup, anonymous posting, encrypted recovery and 90-day renewal in Chromium and Firefox while preserving thread and saved IDs. All 62 repository tests pass, including 19 replacement-protocol/storage tests. Both browser engines pass thirteen end-to-end scenario groups and the compiled static client's enrollment, posting, archive verification and issuer-pin check.

The actual WASM binary is 529,115 bytes, or 163,172 bytes with gzip. A local Node timing run measured median proof generation at 80.8 ms and verification at 74.1 ms using the same WASM engine as the browser. These timings cover computation on the development host, not mobile devices or network/storage latency.

## Completed checks

| Check | Result |
| --- | --- |
| Full repository Node suite | 62 passed, zero failed |
| Replacement protocol and storage subset | 19 passed, included in the full suite |
| Chromium 145.0.7632.6 | Thirteen development-client scenario groups passed; compiled static client enrolled, posted and verified history |
| Firefox 146.0.1 | Thirteen development-client scenario groups passed; compiled static client enrolled, posted and verified history |
| Credential issuance and renewal | Actual library commitment, blind signing, finalization and pseudonym proof; original holder input plus original issuer entropy preserve IDs through new epochs |
| Recovery | Server vault and encrypted packet recovery, reordered configuration properties, new browser origin and interrupted renewal |
| Retry and persistence | Exact issuance/post retries, concurrent enrollment uniqueness, server restart, abrupt issuer process termination and uncertain expired requests |
| Public projection and pinning | Private issuance values absent from public archive; each displayed proof verified; fresh browsers reject substituted issuer configuration |
| Draft profile separation | Fixed known-message count, empty committed application-message vector and one hidden nym; request proof distinct from signature/application context |

Tests ran under Node 22.14.0 on the development host. The browser suites use actual local cryptography and SQLite; synthetic account selection replaces X authentication. Pagination UI fixtures reuse valid proofs while storage pagination is checked separately against SQLite. No real employee accounts, production keys or remote deployment were used. The existing forum's separate browser suite was not rerun; its source and runtime remain unchanged.

## Local computation measurements

| Operation | Median time |
| --- | ---: |
| Blind request generation | 16.2 ms |
| Issuer signing path, including request validation | 88.2 ms |
| Browser credential completion | 69.8 ms |
| Posting presentation generation | 80.8 ms |
| Public presentation verification | 74.1 ms |

The repeatable [timing script](test/benchmark.mjs) runs one warmup followed by twelve complete synthetic flows with one disclosed employer tag. Initialization took 19.2 ms separately. Run `node prototype/bbs/test/benchmark.mjs`; raw samples are written to ignored `test-output/bbs-benchmark.json`. A subsequent [matched before/after comparison](PERFORMANCE.md) measures download and memory reductions, slower warm proving, and an estimated cold-start posting subtotal.

| Serialized object | Bytes |
| --- | ---: |
| WASM binary | 529,115 |
| Gzipped WASM binary | 163,172 |
| Commitment with proof | 144 |
| Blind signature | 80 |
| Presentation with one disclosed tag | 464 |
| Pseudonym | 48 |
| Complete sample post JSON, including hex encodings | 1,287 |

No proving-parameter file is required. The JavaScript frontend and worker are additional downloads. Gzip size is a local compression measurement; delivery must actually enable compression to obtain that transfer size.

## Build identity

The pinned fork is `03b15310f25ffb60caa0d98e877e1683a970bf1a`, selected by the Git submodule. The build uses Cargo `--locked`, Rust 1.98.1, wasm-pack 0.14.0 and wasm-bindgen 0.2.100. Its ignored `protocol/zkryptium/pkg/build.json` records the source and artifact hashes after every build.

- Wrapper Cargo.lock SHA-256: `04eba43edd86e9fba678419bcd0e4d1724e85505d9551e2c47a25bd620cc29d4`.
- WASM SHA-256 after formatting the wrapper: `c9fe4fd9c7a2e96f5d51ba29b1fd44a309a796666ed802c5bcd9507925f65aeb`.
- Generated JavaScript SHA-256: `c348d91dfe3c36f17f7a8ad0e7ecf0030572a765fa3380b67e2344143fecdfdb`.

Functional success does not establish malicious-issuer unlinkability or independently attest the compiled artifact. The [remaining work](AUDIT_STATUS.md) is integration and assurance of this profile, authenticated client delivery and durable off-host issuance state.
