# Evidence and execution record

This review adds a construction-specific mathematical argument and a candidate-source verifier finding. Its new executable check confirms that all 405 installed Dock dependency files and both lock entries still match the completed provenance record. No cryptographic tests or reproductions were run for this follow-up. The claim assessments and their limits are in [REPORT.md](REPORT.md).

## Reviewed state

Application HEAD: `b38a805f7b8bc97b5271e5dc2e580102bce4116c`. The [evidence manifest](evidence-manifest.json) records its UTC check time, Node version, application file hashes, candidate-source hashes and package comparisons. The relevant tracked source had no working-tree changes when inventoried. The only new artifacts from this assignment are in this audit folder.

The current source was inspected independently after reading `AGENTS.md`, the [previous report](../2026-09-12-bbs-cryptographic-assurance/REPORT.md) and its [specification analysis](../2026-09-12-bbs-cryptographic-assurance/SPECIFICATION-ASSURANCE.md). Inspection covered issuance, completion, presentation generation/verification, encoding, configuration pinning, scope derivation, enrollment recovery and the credential store. The application changes since the previous review concern versioned recovery AAD and retention of post requests with uncertain publication outcomes; [ASSURANCE_FIXES.md](../../prototype/bbs/ASSURANCE_FIXES.md) records those corrections. The credential equations and proof composition were checked against the current source rather than inferred from old test results.

The upstream control-flow inspection followed wrapper calls through WASM dispatch and the candidate BBS+, composite proof, Schnorr, serialization, hashing and RNG implementations. The equality finding was checked independently against specification validation, challenge contribution, response bookkeeping, full/partial proof dispatch, final equality auditing and wrapper behavior. No alternate proof object or payload was produced.

## Reused provenance and new continuity check

The completed [provenance notes](../2026-09-11-bbs-adversarial-framework/provenance/NOTES.md), [source manifest](../2026-09-11-bbs-adversarial-framework/provenance/source-manifest.json), [artifact inspection](../2026-09-11-bbs-adversarial-framework/provenance/artifact-inspection.json) and [test results](../2026-09-11-bbs-adversarial-framework/provenance/TEST-RESULTS.md) remain authoritative for the work they record. No registry downloads, source reconstruction, reproducible-build attempt or earlier public-audit search was repeated.

| Component | Reused identification | Current evidence |
| --- | --- | --- |
| `@docknetwork/crypto-wasm-ts` | Version 0.67.0; candidate source `eb75c996c25deb985cf853a63d0f173f7e5413e5`. | 335 recorded installed files match; no additional files; root lock version, tarball and integrity match. |
| `@docknetwork/crypto-wasm` | Version 0.33.0 through the `crypto-wasm-new` alias; candidate source `45d488e0c9b8819e7d5a38724dcaca690dca5391`. | 70 recorded installed files match; no additional files; root lock version, tarball and integrity match. |
| Active Rust source | `bbs_plus` 0.22.0, `proof_system` 0.31.0, `schnorr_pok` 0.20.0 and `dock_crypto_utils` 0.20.0 at candidate commit `1929e47ad4d004c3bb99a14d0ce6223deb03c9e9`; separately sourced `dock_merlin` 3.0.0. | Existing public source cache reused. Hashes of 17 selected candidate source files are recorded; other inspected wrapper, WASM and Arkworks files retain their inherited provenance. |
| Distributed WASM | SHA-256 `59fa79a24972bd982aa73182d27e6d934438a5f438d1a983a28338906288b584`; inherited build markers include rustc 1.79.0, wasm-bindgen 0.2.86 and walrus 0.19. | Artifact continuity confirmed through package hashes. Exact source-to-binary correspondence remains unestablished. |

The inventory command exited 0 with no differences:

```sh
node audits/2026-09-12-bbs-composition-argument/record-evidence.mjs
```

Set `BBS_SOURCE_CACHE` to an existing public-source cache to also inventory candidate source files. The script uses the cached relative directory layout from the provenance work and performs no download. It reads files, calculates SHA-256 hashes and reads Git state; it invokes no cryptographic proof operation. The saved manifest was generated with that optional cache available. [Inventory source](record-evidence.mjs).

The inventory script passed `node --check`. Local document links and the requested prose-style checks passed for all five Markdown files. A final `git diff --exit-code` confirmed no tracked-file changes. These are artifact checks, not cryptographic validation.

## Inherited tests and conformance evidence

| Evidence | Original result | Applicability to this follow-up |
| --- | --- | --- |
| Previous focused BBS suite | 18 passed, 0 failed at application commit `cf1fde66336f75eede72a1a63f402506018f5ddf`. | Historical functional evidence, not a new test result for the current HEAD. Honest generation exercises the intended equality-linked partial proof form. |
| Authoritative Arkworks compressed point vectors through the installed Dock public-key validators | 999 nonidentity G1 points accepted and one identity rejected; the same counts for G2; 2,000 total cases with zero mismatches. | Positive point-parser and identity-policy evidence. It does not test BBS+ issuance, full proof serialization, alternate accepted proof forms or a privacy theorem. |
| Existing browser/release logs | Prior Chromium and Firefox functional scenarios and release pin checks. | Reused as recorded; no browser or release suite rerun in this follow-up. |
| Upstream functional tests and compatibility fixtures | Source-inspected in the previous review. | Same-library round trips and compatibility fixtures do not supply independent exact-composition conformance. |
| CFRG BBS, blind issuance and per-verifier-linkability vectors | Different specified construction/ciphersuites from this Dock BBS+ profile. | They cannot be relabelled as authoritative known answers for this implementation. No translation or vector synthesis was attempted. |

The original [test record](../2026-09-12-bbs-cryptographic-assurance/TEST-RESULTS.md) and [dependency/vector analysis](../2026-09-12-bbs-cryptographic-assurance/DEPENDENCIES-AND-VECTORS.md) preserve commands, logs, checksums and applicability. No test coverage is treated as a proof of unlinkability or knowledge soundness.

## Primary arguments inspected

| Primary source | Material used | Boundary |
| --- | --- | --- |
| [Camenisch, Drijvers and Lehmann, ePrint 2016/663](https://eprint.iacr.org/2016/663) | Section 4.3 Lemma 1; sections 4.4-4.5 and Lemma 2; section 5.1 setup/join; section 6 Theorem 1, Games 6, 7 and 14, and final extraction discussion. | Existing public PDF and extraction reused. Pages 14 and 23 were visually checked in this follow-up; prior visual evidence also informed identity/equality notation. Text extraction sometimes loses equality/inequality signs. The complete DAA theorem is not attributed to this application. |
| [Damgard, On Sigma-protocols, CPT 2010 v2](https://cs.au.dk/~ivan/Sigma.pdf) | Representation proof, special soundness and witness indistinguishability; especially section 11, Exercises 4-5, pages 20-21. | Supports the proof technique. The combined linear lemma and account-history coupling are new reviewer reasoning, not a published application theorem. |
| [RFC 9380](https://www.rfc-editor.org/rfc/rfc9380.html) | Random-oracle versus deterministic encodings, domain separation and BLS12-381 suite scope. | Provides requirements and comparison, not assurance for Dock's custom hash path. |
| [RFC 8235 section 6](https://www.rfc-editor.org/rfc/rfc8235.html#section-6) | Fiat-Shamir/Schnorr security-model distinctions. | Does not certify the composite Merlin instantiation. |
| Pinned Dock source and authoritative Arkworks crates | Actual equations, proof dispatch, encodings, parameter generation and hash-to-point behavior. | Candidate source provenance is strong enough for precise source statements; distributed-artifact correspondence remains a separate gap. |

The existing CFRG draft comparisons were reused rather than repeated. A bounded literature check identified Tessaro and Zhu's 2023 paper through the [author's publication list](https://homes.cs.washington.edu/~tessaro/publications.html), but full-text retrieval was unavailable: the ePrint endpoint denied access and the NSF endpoint timed out. Those attempts were not repeated. The paper is recorded only as a lead for a cryptographer investigating the extraction bridge; no theorem from its uninspected text supports this report. A failed docs.rs retrieval for an Arkworks quadratic-extension source page was resolved using the already cached authoritative crate, without retrying the endpoint.

## Remaining assurance and scope boundaries

Independent expert review of the new privacy lemmas, a corrected equality verifier, the adaptive blind-request extraction argument, a concrete G1 scope-hash justification, source-to-WASM correspondence, and independent exact-profile conformance evidence remain outstanding. These are separately assigned in [REPORT.md](REPORT.md), rather than represented by a single generic claim that privacy is unestablished.

No real credentials, accounts, private source, production state or secrets were used. No application or dependency files were changed. No exploit code, credential-forgery tool, deanonymization tool, deployment, message to an external maintainer, commit, push or publication was performed. The earlier brief's attack-generation instructions were outside this assignment, and historical attack scripts were not executed.
