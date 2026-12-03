# Review evidence and executed checks

The existing BBS suite passed all 18 tests. The installed public-key validation path handled 2,000 published point vectors as expected, and all 405 dependency files matched the completed provenance record. These are functional, parser and artifact-continuity results. The source findings and composition assurance assessment are in [REPORT.md](REPORT.md).

## Execution record

Reviewed application commit: `cf1fde66336f75eede72a1a63f402506018f5ddf`.

Runtime: Node `v22.22.2`, npm `10.9.7`. The focused suite started at `2026-09-12T04:27:26.520716+00:00`, exited 0 and took approximately 3.83 seconds including command startup. Source hashes and runtime values are in [review-manifest.json](review-manifest.json); command timing and exit status are in [test-run.json](test-run.json).

| Check | Execution status | Result and scope |
| --- | --- | --- |
| `npm run test:bbs` from the repository root | Run in this review | 18 tests passed, 0 failed, 0 skipped. Includes real BBS+ cryptography, temporary SQLite databases and a real Vite release build. [Raw log](node-suite.log). |
| Installed package and root-lock comparison against completed provenance | Run in this review | 405 of 405 recorded files match, no additional package files, both lock version/integrity/tarball entries match. [Result](dependency-recheck.json). |
| Published compressed G1 positive vectors through Dock G1 public-key validation | Run in this review | 999 nonidentity points accepted; one canonical identity rejected; zero mismatches. Related primitive evidence, since application issuer keys are G2. |
| Published compressed G2 positive vectors through Dock G2 public-key validation | Run in this review | 999 nonidentity points accepted; one canonical identity rejected; zero mismatches. Uses the application's public-key validation entrypoint. [Combined result](positive-points.json). |
| Existing Chromium and Firefox BBS suite log | Reused; not rerun | Prior log records 13 functional scenario groups in each browser and one compiled-release check in each browser. Chromium 145.0.7632.6, Firefox 146.0.1; both functional result arrays record no browser errors. This is inherited execution evidence, not a fresh browser run. |
| Upstream BBS+ functional tests and fixed compatibility fixtures | Source inspection only | Useful implementation/compatibility evidence; no claim of upstream-suite execution or independent exact-profile conformance. |
| New findings CA-02, CA-03 and CA-06 | Source inspection only | No malformed-container, recovery-order or concurrent-rejection reproduction was run. The report states their mechanisms and limits. |
| Full application suite and browser suite | Not run in this review | No application code or runtime dependency changed. Focused BBS checks were selected for this assessment. |
| Wrapper/WASM reproducible build, independent BBS+ verifier or exact-profile known-answer suite | Not performed or established | Recorded as remaining evidence gaps; prior provenance workflows and blocked subtasks were not repeated. |

The existing test coverage groups comprise seven core tests, three availability tests, two release tests, three service-scope tests and three fixed-tag tests. They cover context mutation, selected signed disclosures, issuer substitution, fresh proof bytes, blind request completion, recovery encryption, renewal ID continuity, exact retries, local process termination, concurrent account/epoch uniqueness, bounded archives/readers, pinned configuration and built frontend packaging. Fresh proof bytes and successful round trips are regression evidence, not an unlinkability test.

The inherited browser log is [browser-suite.log](../2026-09-11-bbs-adversarial-framework/browser-suite.log). It covers synthetic enrollment, loss/retry/recovery, posting IDs, renewal, archive verification/bounds and clean-client release pin checks. Its historical execution was not independently recreated, and the log alone is not an immutable build manifest.

## Authoritative vector provenance and repeatability

The point checker uses unchanged vectors from the already retrieved, checksum-verified `ark-bls12-381` 0.4.0 crate. It verifies both vector file hashes before calling the installed wrapper. It neither constructs credential proofs nor modifies encodings. Exact archive and vector hashes, origin attribution and applicability are in [DEPENDENCIES-AND-VECTORS.md](DEPENDENCIES-AND-VECTORS.md).

To repeat the check using an existing copy of the authoritative crate's `src/curves/tests` directory, run from the repository root:

```sh
node audits/2026-09-12-bbs-cryptographic-assurance/check-positive-points.mjs "$BBS_VECTOR_DIRECTORY"
```

Set `BBS_VECTOR_DIRECTORY` to that public vector directory. A mismatch in its fixed content hashes fails before vector validation. [Checker source](check-positive-points.mjs) and [recorded output](positive-points.json) are retained. Vector input files and public upstream checkouts remain outside the application repository.

## Source and specification inspection

Application inspection covered `protocol/bbs.mjs`, credential/tag/service policy, the credential store, BBS API, worker, browser state/recovery logic, release preparation/build/pinning, launcher and existing tests. Dependency inspection followed the active installed wrapper calls through the candidate WASM and Rust sources already mapped by provenance, including request witnesses, signature verification, composite context/equality checks, pseudonym bases and deserialization.

The [completed provenance notes](../2026-09-11-bbs-adversarial-framework/provenance/NOTES.md), [source manifest](../2026-09-11-bbs-adversarial-framework/provenance/source-manifest.json) and [artifact inspection](../2026-09-11-bbs-adversarial-framework/provenance/artifact-inspection.json) were reused. Their downloaded official sources and visually checked BBS+ paper evidence were available in the existing external cache. This review did not repeat registry downloads, paper extraction, build attempts or the earlier audit search. Inherited evidence is identified separately from new comparisons.

Primary IETF specifications were checked on September 12, 2026: BBS signatures draft-10, blind signatures draft-03 and per-verifier linkability draft-03. RFC 9380 was consulted for hash-to-curve/vector scope. The specific comparisons, primary links and one unavailable draft archive endpoint with its successful authoritative datatracker alternative are recorded in [SPECIFICATION-ASSURANCE.md](SPECIFICATION-ASSURANCE.md). No blocked endpoint was repeatedly retried.

## Scope and evidence gaps

This assignment supersedes the earlier brief's attack-generation tasks. No exploit, credential-forgery or deanonymization tooling was developed or run. Historical attack/reproduction scripts were not executed. The only new executable artifact is the bounded checker for existing public positive point vectors.

No real accounts, credentials, account directories, production configuration, secrets or private workspace source were inspected. Existing tests used their synthetic fixtures. No application file, dependency or existing audit artifact was intentionally changed, and no commit, remote write, push, publication or deployment was made.

Remaining evidence includes an exact-composition security argument, source-to-binary correspondence, independently produced exact-profile vectors, strict serialization/rejection coverage, full-runtime side-channel assessment, production common-release authenticity, authenticated enrollment, acknowledged off-host issuance restoration and production metadata/mirror behavior. The report assigns these gaps to their relevant cryptographic, dependency or application boundary instead of treating an unperformed attack as evidence of safety.
