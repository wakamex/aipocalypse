# Component directory reorganization

The local review baseline is commit `1c6df78`. This refactor moves the prepared application into `web/`, `server/`, `protocol/`, `archive/` and `eligibility/`, with deployment templates and cross-component tests at the root. It introduces one npm workspace and root lockfile. All workspace packages are private; there are no independently published packages or releases.

## Review scope

Most changes are file moves and relative-import updates. Build scripts, server startup and test entrypoints now resolve from the project root. Static output remains `dist/`, or the configured `STATIC_OUTPUT_DIR`. The circuit lives under `protocol/circuit/`; generated verifier data remains at the root. Runtime configuration variables and the public API are unchanged.

The FAQ browser assertion was updated to match wording already present in the baseline source. The directory move introduces no user-facing text, protocol or credential behavior changes. Enrollment and posting remain in one server process. Archive restoration still uses the shared SQLite store implementation without starting that server.

Private selection inputs and operational configuration remain outside this repository. Their links to shared classification code were retargeted separately; no private source paths are included in the public application.

## Verification

- Fresh compilation at the new circuit path and a root-level build preserve the normalized circuit hash, gate count, setup size and verification key.
- Existing dependency versions and integrity hashes are unchanged in the root lockfile.
- All compiled frontend assets and public proving files are byte-identical to the prepared build before reorganization.
- All 43 unit tests and the Chromium real-proof browser suite pass from the root.
- The private research suite passes after its shared-module links are updated.

No production deployment, remote creation or push is part of this refactor. Review the two local commits and squash them before public release.
