# Integrated BBS verification results

The main forum now uses pinned BBS credentials for signup, posting and public history. Chromium and Firefox completed the integrated flow, and a host-loss drill restored original credentials and ten public posts before accepting another post from an original browser credential. No deployment or live-account test was performed.

## Checks run

| Check | Result |
| --- | --- |
| `npm run build:bbs` | Passed; clean pinned fork revision checked, locked Rust/WASM artifact rebuilt |
| `npm test` | 65 passing tests, including current BBS coverage and retained legacy regressions |
| `npm run test:browser` | Passed in Chromium and Firefox against the compiled main frontend and actual API with synthetic authentication |
| Integrated signup | Blank composer, tags hidden until verification, no automatic draft submission |
| Posting identity | Opening/reply ID continuity, ID rolling, saved IDs, reload persistence |
| Browser recovery | Encrypted backup import; same-account recovery; wrong recovery secret leaves existing credential and correct secret unchanged |
| Response loss | Signup-result receipt survives failed download and reload; lost acceptance response retries the exact request without a duplicate |
| API host loss | API stopped, original database made unavailable, private issuance and ten public posts restored, original credential posts again |
| Reader independence | Separate public mirror browsable while API is offline |
| Archive pagination | Real proofs across 23 posts, second-page anchor selection, bounded rendering and complete restoration |
| Private backup failures | Partial PUT failure blocks success; exact retry completes both copies; a provider that lists but cannot read does not prevent recovery from the complete readable provider |
| Compiled isolated fixture | Passed in both browsers with enrollment, posting, archive proof verification and release-pin checks |

The isolated development-server browser script printed all 13 check groups per browser successfully, then retained a watcher and did not exit. It was stopped, and its compiled-release companion was run separately to completion. The main integrated browser command completed normally. The extra development-harness cleanup issue is not counted as a passing combined command.

## Storage transport evidence

The production path reuses AWS CLI. The installed CLI's authoritative S3 operation model includes the required PutObject, ListObjectsV2 and GetObject fields, including continuation tokens and bounded Range reads. PUT/list skeleton checks also passed. This checks the command contract, not provider retention, permissions or durability. The host-loss drill uses independent directory adapters and does not claim to survive physical loss of this test machine.

## Review and follow-up

The focused reviewer examined integration commit `507223c`. Follow-up commits `4bb67f2` and `c907caa` preserve retry receipts, stage recovery secrets until validated, remember archive-index hashes across reloads, and tolerate one unreadable backup provider. Browser and focused persistence tests cover these changes. See [the review report](../audits/2026-09-12-integrated-bbs-review/REPORT.md) and its separately recorded assurance limits.

Before deployment, configure and validate both real private/public providers, retain operator keys independently, check X callbacks, and verify released assets and reverse-proxy logging. The functional tests do not establish malicious-issuer unlinkability. Public replication remains asynchronous after post acceptance, so unpublished accepted posts can still be lost with the API disk.
