# BBS+ replacement slice follow-up review

Reviewed September 11, 2026. Scope: the local synthetic BBS+ protocol, SQLite credential store, API, worker, browser application and loopback development launcher. This is a defensive source review of a replacement prototype, with the existing focused Node tests run. It is not a cryptographic audit, production deployment review, or X/forum migration approval.

The slice implements blind issuance with a possession proof, one durable issuance row per account and global epoch, encrypted server recovery material, and publicly verifiable presentations without a public holder registry. The reviewer's five existing Node tests passed. Source rechecks support corrections for four recovery-state failures and the development-server file boundary. The implementer's completed Chromium and Firefox results each record ten passing scenario groups, including the recovery regressions; the reviewer inspected that output. No exploit or denial-of-service reproduction was run.

## Confirmed recovery issues

These findings describe the initial reviewed browser source, SHA-256 `86880969e575a4269598aee4f348c36cff5072f88b70374e86936604f097da96`. The implementer is adding browser coverage and may revise these paths concurrently. Test results or fixes supplied separately are not treated as independently verified here.

| ID | Priority | Confirmed behavior | Consequence and correction |
| --- | --- | --- | --- |
| BBS-01 | Medium | `recover()` requests only the current epoch in [app.mjs](../../prototype/bbs/app.mjs), initial lines 74-76, even though the API permits historical epochs. | A clean browser with the recovery secret cannot restore last epoch's holder before renewing. Expose a historical recovery epoch or return the latest prior issuance so renewal can retain saved IDs. |
| BBS-02 | Medium | The pending post is cleared only after successful acceptance, and its presence disables Post. There is no abandon action in the initial browser UI. | If a post was never accepted and its epoch expires before retry, renewal leaves the rejected old request pending and blocks further posts. Provide an explicit discard/rebuild path while keeping exact retry available for an acceptance whose response was lost. |
| BBS-03 | Medium | Renewal replaces `pendingEnrollment` before obtaining a new response, while retaining the old response and credential. Export serializes this mixed state; import always reconstructs through `finish(pendingEnrollment, response)`. See initial [app.mjs](../../prototype/bbs/app.mjs) lines 59-71 and 125-135. | A failed or lost renewal response can leave a newly exported packet unrestorable because its request and response have different epochs. Preserve completed credential recovery material separately from a pending renewal, or validate and restore the saved completed credential independently. |

These are availability and identity-continuity failures. They do not demonstrate disclosure of the holder secret or a cryptographic account-to-post mapping.

## Revision review

Source rechecked at `2026-09-11T23:31:51Z`. BBS-01 through BBS-03 are corrected in the inspected source, with browser execution still pending when this addendum was written:

- BBS-01: the browser now requests the latest issuance using `epoch: null`; the store selects the highest recorded epoch for that account. A prior-epoch holder can therefore be recovered before renewal.
- BBS-02: a failed verification receives `notAccepted: true` only after the transaction found no accepted row for its nonce. The browser saves that rejection and exposes a return-to-draft action. Exact accepted retries are still checked first and acknowledged across expiry.
- BBS-03: completed issuance retains `issuedPending` separately from an in-progress renewal. Packet import finishes the completed request with its matching response, so interrupted renewal no longer mixes the two epochs.

The second pass also identified BBS-04, a recovery-state preparation failure: assigning the new pending request before vault encryption allowed a malformed recovery secret to leave a current request beside the prior epoch's vault. A subsequent retry could persist that inconsistent pair. This was sent to the implementer and corrected during review: request and encrypted vault are now prepared in local variables and assigned to state together only after encryption succeeds. That correction is source-supported; no failure reproduction was run.

The browser test source now covers the original three cases, exact lost-response retries and ordinary epoch renewal. Test source is evidence of intended coverage, not evidence those browser checks passed. Historical pre-revision packets without `issuedPending` are not migrated by the new import path; no compatibility requirement for unreleased synthetic fixtures was assumed.

### Development-server file boundary

The default `private/bbs-prototype.sqlite` location and matching sidecars fall under the configured deny patterns. Browser tests use a temporary database outside the workspace. The installed Vite source checks its deny matcher before its workspace allow list for ordinary static/module files.

A configuration-dependent gap was also sent to the implementer: `BBS_DB` accepts arbitrary paths, while the initial deny list protects directory/name patterns rather than the exact selected database. A database named with another extension under an otherwise served workspace directory would not match those patterns. Vite's enabled-by-default public directory uses a static-serving path with filesystem checks disabled, so its contents are not protected by that deny list. There was no `public/` directory in the inspected workspace and no exposure reproduction was performed. Disable the unused public directory and protect the resolved database plus its sidecars explicitly, or restrict database placement to a protected directory. Preserve Vite's default Git-directory exclusion when replacing its deny list.

### Final bounded source recheck

At `2026-09-11T23:36:48Z`, the launcher had `publicDir: false` and an explicit `**/.git/**` denial. Those changes address the unused public-directory bypass and restore the Git-directory exclusion. Recovery source retained all four reviewed corrections. The implementer reported that Chromium completed its functional/recovery checks but initially failed a final assertion that assumed an absent private file would return 403 rather than 404. The revised test source creates an actual synthetic private file and checks ordinary and `/@fs` file denial, accepting 403 or 404. This reviewer has not treated that report or test-source change as a completed Chromium/Firefox run.

The first added database-location guard had a normalization error: its `root` retained the trailing slash from `fileURLToPath(new URL('../..', import.meta.url))`, while the containment expression appended another slash. Ordinary resolved workspace paths therefore failed the containment test. A no-filesystem Node expression confirmed the string mismatch, and the correction was sent immediately: normalize `root` using `resolve()` before the prefix comparison. This was source revision `c32d00b9f8ba54a6367c9f49fe12e31fff6dbaf2e5cdebbe2cc2a681f9943821` of `serve.mjs`. No file exposure was attempted.

The subsequent source revision `efecd972aff55e8c49f5a0227b245103bfb543a9e128a11842f000ae0315263e` normalizes `root` with `resolve()` before checking the resolved database path. The inspected guard now rejects ordinary in-workspace database paths outside `private/` before opening the database. Together with `publicDir: false`, private-directory denial and the default workspace allow boundary, this addresses the reported configurable-path issue in source. No additional blocker was found in this bounded pass.

The directory policy assumes operator-controlled paths without symlink aliases into served directories. It does not establish isolation from other local processes or malicious delivered JavaScript. These assumptions remain consistent with a synthetic loopback fixture.

### Completed browser evidence

The implementer subsequently reported a completed Chromium/Firefox rerun, and this reviewer read [the raw browser results](../../test-output/bbs-browser.json). Chromium `145.0.7632.6` and Firefox `146.0.1` each record ten successful scenario groups with an empty browser-error list. These cover malformed initial/renewal recovery secrets, lost issuance response and exact retry across reload, selected tags and posting IDs, lost acceptance response with server restart, clean-browser packet recovery, expired-post return to draft, interrupted-renewal packet recovery, historical server recovery followed by renewal, and archive privacy plus actual synthetic private-file denial through ordinary and `/@fs` paths. The output is an ignored local test artifact, not a separately committed audit artifact. The reviewer inspected the output and relevant test source but did not independently rerun these browsers.

The implementer also reported the existing application suite passing 43/43 and an expanded BBS suite passing 6/6, including acknowledged-issuance recovery after abrupt issuer-process termination. The reviewer inspected the added termination test source. A seventh database-path guard test was being added/rerun at final handoff; its pass is not assumed here. These checks support functional and process-restart behavior, not cryptographic unlinkability, host power-loss durability, or original finding F-03 through F-06 closure.

Revision hashes:

| File | SHA-256 |
| --- | --- |
| `prototype/bbs/app.mjs` | `10b67b3467b1ac5c3188c9ba5dda5367ebdcd6a2f10c12950e64c95891b2b9e1` |
| `server/credential-store.mjs` | `67e7eb8f887f83d9c702899131a4bed29ffc339ab5fb8226b5551f6ef76c53f7` |
| `prototype/bbs/api.mjs` | `4bcbcc08372ffd8bdc0a75a046a7e7f8a788355d78a6fbe1f420f7962a2e0b21` |
| `prototype/bbs/serve.mjs` | `5f8bdf8c18277d161a3dda3e0add05566049f0966fbc2ae30ec87936639eed98` |
| `prototype/bbs/index.html` | `8a64065b4be5b52ea6b0ccc3acb5fc0bdf95206f1029bb3260456b1e25186e0a` |

## Supported controls

- [protocol/bbs.mjs](../../protocol/bbs.mjs) fixes the blind message index to holder secret slot 0 and verifies a commitment opening proof before signing. The issuer signs the common epoch and four attribute slots; client completion verifies the unblinded signature against the public key and all messages. The reviewed installed library wrapper constructs the request proof from its Pedersen commitment helper and the blinding/hidden-message witnesses.
- Presentation verification ties the signed hidden holder secret to the pseudonym witness through an equality statement. The proof context includes the protocol version, issuer key, epoch, board, thread, exact text, ID mode/context, nonce, tags and pseudonym. Tests exercise changed messages, wrong issuer, unauthorized disclosure and expired acceptance.
- [credential-store.mjs](../../server/credential-store.mjs) serializes issuance with `BEGIN IMMEDIATE`, a unique account/epoch key and full synchronous WAL commits. An identical validated request returns its original response and vault; another request is rejected. Two worker connections are tested against the same database. Exact previously accepted post retries remain acknowledged after expiry, while a fresh post must have a current valid proof.
- AES-GCM encrypts client recovery state using a separately held 32-byte key, random IV and public configuration as associated data. Public export explicitly projects configuration and accepted post envelopes, omitting issuance records and secrets. Public signature verification remains possible after epoch expiry, and the UI distinguishes proof validity from evidence of publication time or completeness.
- The launcher binds `127.0.0.1`, rejects unexpected Host values, and denies private/database/key paths through Vite's file serving configuration. Enrollment uses two explicit synthetic accounts; the UI labels it as a local review fixture. Post requests omit credentials and the API rejects cookie/authorization headers. Text is rendered through `textContent`.

## Assumptions and unresolved assurance

The cryptographic unlinkability goal remains conditional on the exact Dock BBS+ implementation, randomness, setup, transcript composition, pseudonym construction and malicious-issuer security. Functional acceptance/rejection tests and randomized proof bytes do not establish that retained issuer keys and issuance transcripts cannot link presentations. No independent cryptographic audit or dependency assurance search was performed in this follow-up.

The public configuration is common within one server and pinned in saved browser state after issuance. First use obtains it from that same local server. This does not provide independent configuration authenticity or detect an operator deliberately supplying different keys to different fresh browsers. A production design needs a reviewed authentic common key/schema distribution boundary. Disclosed rare attributes and stable selected IDs can still narrow or link authors; transfer of the holder secret remains possible.

The synthetic account selector is intentionally not authentication. Whoever can access this local fixture can request either synthetic account's enrollment/recovery response. Encrypted recovery protects the holder material only while its unlock secret remains secret. Browser local storage contains decrypted credential state and the recovery key; delivered JavaScript and the browser profile are trusted. Losing all copies of the unlock secret has no OAuth-only recovery path.

SQLite restart and concurrent enrollment were tested by this reviewer; the later abrupt-process-termination check is recorded separately above as implementer-supplied evidence. Host power-loss behavior, coherent private backup/restore, restoring stale issuance records, key rotation, and production logging were not tested. Restoring stale private issuance state could permit additional issuance, while losing the original vault can prevent recovery. Public history is a projection rather than a private backup.

Original findings F-03 through F-06 remain open. Eager worker loading is observable in this source, but reader/poster traffic equivalence was not measured. The local archive has no authenticated mirror freshness or bounded streaming implementation, and the local API's input cap does not establish deployment admission or denial-of-service protection. This review closes none of the original findings for the existing forum; the tree-free prototype removes the particular public membership-root transcript from its own posting format.

## Examination record

Read the public and private workspace instructions, the September 10 audit (pre-BBS material, archived privately), and the revised private audit-response requirements. Inspected `protocol/bbs.mjs`, `server/credential-store.mjs`, `prototype/bbs/{api,app,worker,serve}.mjs`, `prototype/bbs/index.html`, focused tests, package configuration and the installed BBS+ blind-request wrapper. No private inputs, real accounts, credentials, external services or deployment configuration were used.

Ran `npm run test:bbs` on Node `v22.14.0`: 5 tests passed, 0 failed, approximately 2.6 seconds. These cover presentation binding, request possession/client completion, encrypted recovery and renewal ID continuity, SQLite restart/exact retry/private projection, and concurrent duplicate prevention. No browser tests were run by this reviewer; the implementer owns the concurrent browser checks. No application code was changed and no commits or external writes were made by this reviewer.

Initial source hashes recorded at `2026-09-11T23:27:11Z`:

| File | SHA-256 |
| --- | --- |
| `protocol/bbs.mjs` | `8edaf736fd5ba03ce793508474bf7b0bf876907c90f61d1d222c5aa4ebaf9d99` |
| `server/credential-store.mjs` | `9aafcad3a28d63f33d273aad25497e104fb79225c2dc5beb749f2010fa6cb5b8` |
| `prototype/bbs/api.mjs` | `6509ae2c9b659065f76e590df23b8675f5bb65619013a0c806df5c55b6f2fa36` |
| `prototype/bbs/app.mjs` | `86880969e575a4269598aee4f348c36cff5072f88b70374e86936604f097da96` |
| `prototype/bbs/worker.mjs` | `10961add259736dedecb6953e9b65106890f09b09528d58cc784d9a59af4de9b` |
| `prototype/bbs/serve.mjs` | `0ee4f19aabead6543c8f6c1049c87338441792f84f75bf3c6d6fea309f4df64d` |
| `prototype/bbs/index.html` | `b3cc78bad12c831e6c5d20ac21c2932b9a925f13604d30a192196eaa57bc023d` |
