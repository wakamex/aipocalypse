# Provenance checks

All completed automated checks below passed. They establish source and artifact consistency at the stated boundaries, not cryptographic security.

| Check | Result |
| --- | --- |
| Official npm archive SHA-512 integrity | 2 of 2 match |
| Distinct extracted files compared with installed packages | 405 of 405 byte-identical |
| Selected Rust crate archives checked against candidate Cargo.lock SHA-256 | 20 of 20 match |
| Handwritten WASM JavaScript source files compared with candidate Git revision | 61 of 61 byte-identical |
| Active BBS+, proof system, Schnorr and utility Rust source files compared with published crate Git revision | 94 of 94 byte-identical |
| Dock Merlin Rust source files compared with its published crate Git revision | 4 of 4 byte-identical |
| WASM carrier decoding and header parsing | Valid WASM header; 5,590,743 bytes |
| WASM producer metadata inspection | rustc 1.79.0, walrus 0.19.0, wasm-bindgen 0.2.86 |
| TypeScript rebuild | Not performed |
| Reproducible WASM rebuild | Not performed |
| Browser artifact correspondence | Covered separately by the parent review; no result claimed here |
| Exploit reproduction or cryptographic classifier | Not performed in this subreview |

Run from the repository root:

```sh
python3 audits/2026-09-11-bbs-adversarial-framework/provenance/fetch_sources.py
python3 audits/2026-09-11-bbs-adversarial-framework/provenance/inspect_artifact.py
```

Both commands accept `--cache` to select a disposable external directory. The first downloads official public sources and checks out the recorded candidate revisions. The second reads those sources and the installed packages without executing WASM. Results are recorded in [source-manifest.json](source-manifest.json) and [artifact-inspection.json](artifact-inspection.json). Both commands leave application files and installed dependencies unchanged.

The paper was downloaded from `https://eprint.iacr.org/2016/663.pdf`, extracted with the maintained pymupdf4llm workflow, and inspected against rendered pages 14, 23 and 28. The extracted mathematics contains layout errors, so theorem conditions and the auxiliary-pair requirement were checked visually. The download and extraction are external cache material, not authored application files.
