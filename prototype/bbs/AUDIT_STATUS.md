# BBS integration and assurance status

The replacement uses ZKryptium's draft-defined integrated pseudonym proof, eliminating the old Dock composite-proof dependency. Its fork includes strict decoding, point validation and message-layout fixes through `03b1531`. The fork's [patch review](../../protocol/zkryptium/vendor/audits/2026-09-12-astra-patch-review/REPORT.md) preceded the final two corrections, which have their own regression tests. Passing browser flows does not establish malicious-issuer unlinkability or replace review of this new application profile.

Original audit reports under `audits/` are historical evidence. Findings and links referring to replaced Dock files should be read at baseline `c0859dd`. Active implementation requirements are summarized below; there is no remaining plan to repair or maintain the old composition.

| Requirement | Current implementation | Remaining work |
| --- | --- | --- |
| Common issuer and tag policy | Frontend-pinned public key, protocol, forum ID, fixed numeric tags and calendar epochs | Authenticate and publish one common production client artifact |
| Credential-bound IDs | Draft-native pseudonym proof; fixed hidden suffix and message counts; stable renewal inputs | Integrated cryptographic assurance for this exact profile, including retained issuer transcripts and cross-scope privacy |
| Strict parsing | Patched library parses all cryptographic objects; thin WASM bridge uses those entrypoints | Independent artifact reproduction and matching-version external conformance evidence where available |
| Recovery and duplicate issuance | Browser backups, SQLite uniqueness, exact retries, stable entropy and two-provider private issuance backups | Validate actual provider permissions/retention and operator restore procedure |
| Public history | Integrated signed mirror indexes, bounded pages and proof verification | Check real mirrors and history growth before launch |
| Real eligibility | Immutable authenticated X IDs, operator eligibility file and open-test policy | Live X callback test against the new deployment |
| Resource limits and metadata | Worker-based browser cryptography, bounded bodies, archive pagination; local API verification is synchronous | Measure integrated traffic/retention and add proportionate API concurrency/deadline limits before remote exposure |
| Client secret protection | Browser-only holder and recovery secrets; no private values in posting requests | Audit trusted-client delivery and production enrollment/posting metadata separation |

## Issuance durability

Before acknowledging real enrollment, preserve the original account/epoch record, commitment, encrypted vault, response, issuer entropy and configuration off-host. The integrated API implements this in `server/issuance-backup.mjs`. Its browser drill restores original credentials and public posts into a fresh database. Directory adapters model providers locally; actual provider configuration still needs a deployment check.

Use one authoritative writer. On replacement, stop or fence the old writer, restore to a fresh location, and establish that every acknowledged issuance is present before reopening enrollment. If that cannot be established, keep enrollment closed. Reuse the existing storage-provider integration where possible; do not add multi-writer failover or a coordination network for this fixture. Test disk loss, remote persistence failure, lost HTTP responses and exact recovery when implementing that boundary.

## Integrated review and deployment checks

The [focused integration review](../../audits/2026-09-12-integrated-bbs-review/REPORT.md) is complete. Its four integration findings were addressed in `4bb67f2` and `c907caa`, with [recorded regression coverage](../../docs/INTEGRATION_RESULTS.md). Those fixes were tested by the implementation agent and have not received a second independent pass. Live provider configuration, X callbacks, writer fencing and delivered artifacts remain deployment checks. Malicious-issuer and cross-scope unlinkability remain cryptographic assurance gaps; functional tests do not resolve them.
