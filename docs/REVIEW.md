# Integrated BBS review map

The main forum uses the fixed ZKryptium BBS profile for enrollment, posting and archived proofs. It replaces the membership-tree path. The isolated fixture remains for cryptographic regressions. Integration does not imply deployment.

## Protocol and browser release

Start with [the fixed profile](../prototype/bbs/PROTOCOL.md), `protocol/bbs.mjs`, `protocol/credential-policy.mjs`, `protocol/tag-vocabulary.mjs` and `protocol/zkryptium/src/lib.rs`. The pinned patched library is `protocol/zkryptium/vendor`. Conclusions about the old Dock composition do not establish properties of this replacement.

`web/vite.config.mjs` embeds the approved issuer key, service ID and schema hash. The API cannot replace those through `/api/config`. `web/prover.worker.mjs` runs credential operations. `web/app.mjs` stores the holder request, credential and recovery secret, manages IDs and preserves exact pending requests. `web/recovery.mjs` encrypts browser backups. Malicious delivered code can steal secrets; static hosting and source publication alone do not eliminate that trust.

## Authenticated enrollment

`server/oauth.mjs` performs X PKCE authorization, code exchange and `/users/me`. `server/server.mjs` binds callbacks to a short-lived HttpOnly state cookie and an approved frontend. The authenticated immutable account ID is evaluated by `server/credential-eligibility.mjs`. A random result receipt is delivered only after both private backups complete. The browser removes the receipt from its address before reading public history. Receipts remain retrievable for two minutes to tolerate response loss.

`server/credential-store.mjs` retains private account/epoch records and issuer entropy. The issuer knows enrollment identities and assigned tags, but receives neither holder secrets nor decrypted recovery vaults. Enrollment and posting share a process, so timing/network observations remain relevant even if presentations are cryptographically unlinkable. Admission correctness and unauthorized issuance remain trusted operator responsibilities.

## Posting and public verification

Posting accepts no login cookies or Authorization header. It verifies the common epoch, BBS proof, disclosures, pseudonym and nonce before committing. Accepted exact retries return the original row even after expiry. The signed thread token establishes a numeric route on first acceptance. Archived proofs remain verifiable after expiry. Numeric IDs, receipt timestamps, ordering and completeness are authenticated by the publisher, not certified by the author's proof.

`server/bbs-publication.mjs` projects public fields only. `server/publish-remote.mjs` publishes immutable pages before their signed index, with four concurrent uploads per provider. `archive/bbs-reader.mjs` bounds decoded pages, checks hashes/proofs, and refuses rollback below a previously seen generation or conflicting same-generation indexes. Fresh readers still depend on publishers/mirrors for freshness and completeness.

## Durability and restoration

`server/issuance-backup.mjs` writes encrypted issuance records to two private providers before signup success. Its operator key is distinct from browser recovery secrets. `archive/restore-bbs.mjs` restores issuance to a fresh database and independently verifies public history. `server/seed-issuance.mjs` seeds replacement providers before reopening enrollment. Operator fencing and complete provider retention are required. There is no automatic multi-writer coordination.

Public posts use asynchronous `server/public-sync.mjs` publication after acceptance. Disk loss can lose unpublished posts. Uncertain browser requests retain their exact envelopes for retry. Public mirrors remain readable without the API.

## Evidence and remaining checks

`tests/bbs-browser.mjs` exercises the integrated static frontend and API in Chromium/Firefox. `server/test/issuance-backup.test.mjs` covers partial backup failure and exact recovery. `server/test/bbs-publication.test.mjs` covers paginated verification and public restoration. These tests establish functional behavior, not malicious-issuer unlinkability or live-provider durability.

The [focused review](../audits/2026-09-12-integrated-bbs-review/REPORT.md) covers these boundaries. Its four integration findings have implementation fixes and regression coverage recorded in [integration results](INTEGRATION_RESULTS.md). Live X callbacks, actual provider permissions, released artifact provenance and reverse-proxy logging remain deployment checks. Public publication currently rebuilds indexes from all history, and readers cap the index at 2 MiB. Measure growth before launch; replace the global index with bounded indexes if that limit becomes realistic.
