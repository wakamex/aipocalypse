# BBS+ replacement second-pass security and privacy review

Review date: September 11, 2026

Auditor identifier: `codex-second-pass`

Reviewed repository `HEAD`: `4ad54393946ec3473b1ea43dbe1d32eca7995733`, with the intentional uncommitted BBS+ prototype changes identified in [TEST-RESULTS.md](TEST-RESULTS.md).

## Overall assessment

The replacement design materially addresses the mechanisms behind original F-01 and F-02 within the isolated prototype. A real SQLite uniqueness transaction rejects a second holder request for the same account and global epoch, the blind request proves knowledge of its opening, every accepted presentation is bound to one signed hidden holder secret, and the public archive contains no enrollment roster, issuance commitment, or membership root. The focused seven-test suite, the full 50-test suite, and six independent synthetic boundary checks all passed.

The prototype is not ready for real users. I confirmed one high-priority de-anonymization flaw in the new tag design: arbitrary issuer-supplied strings allow an issuer to place an invisible per-account watermark in a tag that appears ordinary to the holder, then map a disclosed post directly to the account-indexed issuance row. The stale-private-state test also confirms that F-01's one-credential rule is only as strong as the deployment's backup and failover discipline. A copied or rolled-back pre-issuance database can issue a second independently valid credential under the same issuer key.

The old public-root intersection attack does not apply to this slice, but the intended cryptographic protection against an issuer retaining its key, blind request, blind response, and account-indexed record remains unverified. Functional randomization is evidence of implementation behavior, not a malicious-issuer unlinkability proof. Common key and schema consistency across fresh clients, real X enrollment and recovery authentication, private off-host durability, production metadata controls, and the unchanged F-03 through F-06 work also remain open.

| ID | Priority | Classification | Result | Main consequence |
| --- | --- | --- | --- | --- |
| BBS2-01 | High for privacy | Confirmed implementation and policy flaw | Raw issuer-assigned tag strings can contain invisible account-specific watermarks | A holder can knowingly select what looks like a common tag while the issuer maps the post directly to one enrollment identity |
| BBS2-02 | High for admission integrity | Confirmed residual state invariant, already recognized as open | Stale or split private issuance state can issue two holder credentials for one account and epoch | Backup rollback, failover error, or a provider operating two writable copies defeats duplicate prevention and can strand recovery |
| BBS2-03 | Medium for privacy | Confirmed mechanism, exploitation requires holder-secret reuse across issuer contexts | Blind requests and saved-ID pseudonym bases lack a stable service or issuer namespace | Two deployments or issuer keys using the same holder secret receive the same saved posting ID and can correlate activity across contexts |
| BBS2-04 | Medium for availability | Confirmed by code, remote impact conditional on integration | Cryptographic verification runs inside an immediate SQLite write transaction | Invalid unauthenticated posts serialize the write path and extend the original F-05 resource-exhaustion surface |
| BBS2-05 | Medium for availability | Confirmed by code, remote impact conditional on integration | The archive endpoint materializes and serializes all posts without a bound | Exposing this endpoint remotely would reproduce the unbounded-allocation pattern behind original F-06 |

## F-01 is addressed locally but remains open for an integrated service

The new local implementation fixes the original ability to enroll arbitrary commitments repeatedly under one eligible account. It does not make credentials non-transferable, prove one human per social account, or establish that the eventual X enrollment boundary supplies a canonical trustworthy account identity.

| F-01 requirement | Current evidence | Disposition |
| --- | --- | --- |
| One independent holder credential per account and common epoch | `issuance` has primary key `(account,epoch)`. `enroll()` uses `BEGIN IMMEDIATE`, returns the original response only for an exact request retry, and rejects another request. Independent connection and abrupt-process tests passed. | Addressed for one authoritative SQLite file and one normalized account string. Not closed for backup restore, failover, sharding, or real account identity. |
| Proof that the requester knows the hidden holder secret | Slot 0 is the only blinded message. The blind-request proof verifies knowledge of both the holder value and commitment blinding before signing. Mutated requests failed in the repository tests and independent validation. | Functionally addressed. Security of the exact proof implementation remains part of the cryptographic assurance gap. |
| Posting possession tied to the issued holder value | The signature witness's hidden slot 0 is equality-linked to the pseudonym witness. Changed posts, tags, issuer keys, epochs, nonces, destinations, and IDs fail verification. | Functionally addressed. |
| Exact retry and recovery | The first request, vault, and response commit together. Exact retries return the stored response and vault. Recovery decrypts the original pending holder state client-side. | Addressed for the tested process and browser failure cases. Private backup loss or rollback remains open. |
| Ordinary renewal preserves posting IDs | A new epoch request reuses credential message 0. The browser and Node tests preserve thread and saved pseudonyms across renewal. | Addressed for one persistent issuer configuration. Key rotation and stale recovery packets need a production policy. |
| Credential transfer is impossible | A holder can still share the holder state, recovery packet and secret, or operate a posting proxy. | Accepted limitation, not fixed by proof of possession. |

The synthetic selector in [api.mjs](../../prototype/bbs/api.mjs) is deliberately not authentication. Before F-01 can be closed, the integrated issuer must derive the account key from an authenticated, immutable X account identifier rather than a submitted handle or browser field. A valid blind proof establishes knowledge of a commitment opening. It does not establish eligibility, accurate claims, one human, or that the browser request belongs to the X account unless the server binds it to the authenticated enrollment transaction.

## F-02's public intersection mechanism is removed but issuer unlinkability is not yet assured

The slice publishes one issuer configuration and accepted post envelopes. It does not publish account identities, holder commitments, enrollment timestamps, membership generations, or per-post roots. Epoch is the same `floor(unixMilliseconds / 90 days)` value for everyone. A fresh proof over the same credential and post has different proof bytes, and no-tag presentations omit all four issuer attributes. These changes remove the specific public set-intersection attack from the September 10 report.

Posts still intentionally reveal the exact text, board, thread, selected tags, epoch, nonce, and selected posting ID. Reusing a thread or saved ID links the corresponding posts by design. A specific or combined tag can identify a small group. Exact posting time, IP address, request timing, browser behavior, content style, and authorization timing remain outside the cryptographic guarantee. Previously published tree membership data also remains public and cannot be made private by this migration.

F-02 should be described as design-addressed in the replacement slice, not closed for the service. Closure requires an expert conclusion that the exact Dock BBS+ blind issuance and composite proof remain zero knowledge and unlinkable against an issuer or later key holder who possesses every retained issuance field. It also requires evidence that every fresh client receives the same authentic key, message schema, tag vocabulary, and protocol version.

## BBS2-01: invisible issuer tag watermarks map posts to enrollment identities

### Attack, access and affected users

An issuer assigns account A the attribute `Research` followed by U+200B ZERO WIDTH SPACE and account B `Research` followed by U+200C ZERO WIDTH NON-JOINER. Both labels appear as `Research` in the holder UI. When account A's holder selects that tag, the exact raw string is disclosed in `post.tags` and cryptographically bound to the proof. The issuer or anyone with the private issuance database matches that raw value to account A's stored issuance response.

The attacker needs issuer control or a path that controls assigned tag values. This is authority the operator already has, so the attack does not require malicious client delivery, a broken proof, or network timing. It affects holders who disclose a watermarked tag. Holders who disclose no tag do not expose the channel through the proof.

### Code evidence and reproduction

[bbs.mjs](../../protocol/bbs.mjs) lines 51-56 accept any four strings up to 120 UTF-16 code units as issuer attributes. Lines 72-78 accept any non-empty strings as disclosed tags. [app.mjs](../../prototype/bbs/app.mjs) lines 36-45 render each raw issuer value as checkbox text, and lines 91-94 send the same raw value in the presentation. [credential-store.mjs](../../server/credential-store.mjs) lines 10 and 37-39 retain the response beside the account.

Safe reproduction:

```sh
node audits/2026-09-11-codex-bbs-second-pass/validate-privacy-boundaries.mjs
```

The `issuer-assigned tag watermark` check confirms that two values with the same visible letters have different raw strings and that the disclosed raw value uniquely matches one account row. No real identity or service was used.

### Impact, confidence and mitigation

Impact is high for the claimed account-to-post separation when tags are used. Confidence is high. The mechanism follows directly from the serialized values and was reproduced with actual signatures and presentations.

Use stable tag identifiers from an authenticated, versioned, low-cardinality vocabulary. The holder and verifier must independently reject IDs outside that vocabulary, and the UI should render locally trusted labels rather than issuer-provided text. Exact Unicode normalization alone is insufficient because visually confusable or intentionally rare normalized values can still encode identity. If specific employer disclosure is retained, show the holder that it may identify a small group and establish a minimum-group policy for any tag presented as privacy-preserving. Fix this before freezing the schema or onboarding users.

## BBS2-02: stale private issuer state defeats one-credential enforcement

### Attack, access and affected users

An operator, hosting provider, or recovery process starts from two copies of the same database made before account A enrolled. Each copy contains the same issuer signing key and no issuance row for that account and epoch. Each writable copy accepts a different blind request for account A. Both holder credentials verify under the one public key.

This can happen accidentally through stale backup restoration or split-brain failover. An operator is already trusted to issue credentials and could bypass the policy deliberately, so the important additional threat is narrower access to backup or deployment state and operational error. Affected users include the duplicated account, whose recovery state can diverge, and all forum users relying on one-account admission integrity.

### Code evidence and reproduction

The uniqueness constraint in [credential-store.mjs](../../server/credential-store.mjs) line 10 is local to one database state. Lines 30-40 correctly serialize against concurrent connections to that state, but there is no durable generation, failover fencing, or remote acknowledged-state check outside it.

Safe reproduction:

```sh
node audits/2026-09-11-codex-bbs-second-pass/validate-privacy-boundaries.mjs
```

The `stale private-state rollback` check copies a closed pre-issuance synthetic database, issues a different credential in each copy, and verifies both presentations. Temporary files are removed at exit.

### Impact, confidence and mitigation

Impact is high for duplicate prevention and credential recovery integrity, with no direct cryptographic de-anonymization. Confidence is high. This is a confirmed state invariant and was already identified as remaining work in the implementation response.

Choose one authoritative issuance store and a backup or failover process that cannot resume writes from state older than the last acknowledged issuance. The proportionate solution can be operational: synchronous off-host durability for the issuance transaction, a single-writer lease or fencing rule during failover, and a restore drill that proves an acknowledged enrollment and its vault survive before the service reopens. Do not treat the asynchronous public-post backup window as acceptable for private issuance state.

## BBS2-03: blind requests and posting IDs are not scoped to a verifier or deployment

### Attack, access and affected users

The same blind request verifies under two issuer keys because its proof context includes only protocol version and epoch. If the same holder secret is then credentialed under two issuer configurations, the same saved-ID slot produces the same pseudonym under both. Colluding deployments can correlate that holder's activity, and a context where one side knows the identity can identify the other side.

Normal use of this prototype generates independent origin-local state and pins the first configuration, so exploitability requires holder-secret reuse across issuer contexts. Plausible paths include an intentional key or service migration that preserves the holder secret, importing holder state into another deployment, a clone with access to an old issuer context, or malicious client delivery. The last is already outside the promised guarantee. This finding does not show cross-account identification in the current single-store loopback flow.

### Code evidence and reproduction

[bbs.mjs](../../protocol/bbs.mjs) line 36 defines issuance context as `VERSION:issuance:epoch` without a service identifier or issuer key. Lines 80-83 derive saved-ID bases from `[VERSION, "saved", idContext]` and thread-ID bases from version plus public thread scope, also without an issuer or stable service identifier. The Dock wrapper itself describes pseudonym bases as verifier-specific.

The `issuance and posting-ID issuer scope` check in the audit script submits the exact same blind request to two keys, finishes both credentials, and obtains identical saved-ID pseudonyms. The proof under one key does not verify under the other, so presentation authorization remains key-bound.

### Impact, confidence and mitigation

Impact is medium because it extends linkability beyond the apparent forum or issuer context but needs secret reuse. Confidence is high in the mechanism and medium in practical reach until key rotation and migration behavior are specified.

Add an authentic stable service or verifier namespace to blind-request context and pseudonym base derivation. Decide explicitly whether IDs should survive issuer key rotation. If they should, use a stable forum identifier rather than the rotating public key. If they should not, include the key identifier. This is a protocol-version change and is cheapest before users establish persistent IDs.

## BBS2-04: verification holds the immediate SQLite write transaction

[credential-store.mjs](../../server/credential-store.mjs) lines 48-60 begin `BEGIN IMMEDIATE`, check the nonce, perform the BBS+ verification, and then insert. A remotely exposed unauthenticated posting endpoint therefore holds the global SQLite writer boundary during every valid or invalid proof verification. The current JavaScript verification is also synchronous in the request process. A remote outsider could serialize writes and interfere with enrollment or posting. The loopback binding prevents that in the review fixture.

Impact is medium availability, confidence is high from code, and no load reproduction was run. Preserve exact-retry behavior by checking an existing nonce first, perform expensive verification before acquiring the write transaction, then recheck the nonce and insert under the transaction. The unique nonce constraint handles races. Add the bounded admission and deadline controls already required by original F-05.

## BBS2-05: the archive endpoint has no response bound

[credential-store.mjs](../../server/credential-store.mjs) line 63 calls `.all()` for the entire post table and constructs every parsed envelope in memory. [api.mjs](../../prototype/bbs/api.mjs) lines 5 and 16 synchronously `JSON.stringify` and return the full result. Any production exposure would grow memory, latency, and response size with total history and would carry forward the allocation problem in original F-06.

Impact is medium availability if integrated as written, confidence is high from code, and no resource-exhaustion reproduction was run. Reuse the intended bounded public-history protocol rather than this fixture endpoint. Require paginated or content-addressed objects with signed byte lengths and enforced streaming caps.

## Intended trust model and accepted limitations

| Actor | Accepted authority or visibility | Boundary that cryptography does not remove |
| --- | --- | --- |
| Eligible account holder | Obtain one issuance per canonical account and epoch, derive many equal-status IDs, and choose disclosures | Can share the holder state or operate a proxy, can control multiple eligible social accounts, and can intentionally link posts by reusing an ID |
| Issuer and forum operator | Learn enrollment identity, decide eligibility and attributes, hold account-indexed issuance state and the signing key, receive post bodies and connection metadata | Can deny service, issue arbitrary credentials, lie about employment, correlate metadata, and currently watermark disclosed tags; a proof shows issuer authorization, not truth |
| Static host and delivered dependencies | Deliver all holder code and cryptographic WASM | Can read local credentials, recovery secrets, drafts and IDs if compromised; blind issuance does not protect against malicious delivered code |
| Hosting provider | Observe requests and host process or disk state depending on deployment | Can observe timing and IP metadata; the prototype stores the issuer secret and account-indexed records in the same plaintext SQLite database |
| Public archive provider | Serve public configuration and post envelopes | Can omit, delay, partition or replay history; mathematical proof validation does not prove completeness, freshness or publication time |
| Outsider | Read public posts and submit unauthenticated requests once a service is exposed | Cannot forge a presentation under the reviewed flow without a holder credential, assuming the cryptography, key and client remain sound; can correlate public tags, IDs, timing and content |

The issuer's authority to decide enrollment is an explicit trust assumption, not fixed by BBS+. A valid presentation establishes knowledge of a credential under the configured key and the disclosed signed values. It does not prove current employment, one human, accurate enrollment, trustworthy eligibility data, or that the issuer followed the one-account policy.

## Cryptographic assurance remains unresolved

The installed versions are `@docknetwork/crypto-wasm-ts` 0.67.0 and the alias `crypto-wasm-new` for `@docknetwork/crypto-wasm` 0.33.0. The wrapper implements blind BBS+ requests, composite proofs, constant-time signing and verification entrypoints, and deterministic pseudonym bases. The repository pins package versions and tarball integrity, and `npm audit --omit=dev` reported no known advisories. [Dock's documentation](https://docknetwork.github.io/crypto-wasm-ts/) describes the blind-request and pseudonym primitives used here.

This review did not locate a public independent audit tied to these exact package releases, did not establish a source commit or reproducible build for the shipped WASM, and did not find an independent implementation that can verify this custom composite proof transcript. The wrapper package is a TypeScript layer over a WASM layer over Dock's Rust cryptography. Its public security page currently points to an inherited Mattr reporting address, while the underlying Rust repository has no detected security policy. Those observations are dependency-assurance gaps, not evidence of a cryptographic vulnerability.

The current [CFRG BBS draft](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-signatures-10.html) states unlinkability against verifier and issuer coalitions for its specified BBS proof value, and it separately warns that unique public keys, unique disclosed messages, headers, message counts, and indices can restore correlation. The [Blind BBS draft](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-blind-signatures-02.html) specifies hiding commitments, proof of committed-message knowledge, and separate signer and prover message sets. These documents support the threat analysis and common-configuration requirements, but they are not conformance evidence for Dock's BBS+ implementation or this composite pseudonym construction.

Evidence needed to resolve the cryptographic question:

1. A precise protocol specification covering parameter generation, message-to-field encoding, blind request, retained transcript, unblinding, proof randomization, selective disclosure, pseudonym derivation and witness equality.
2. A security argument or expert review that explicitly gives the adversary the issuer secret key, every blind commitment and proof, every blind response, all account-assigned attributes, and all public presentations, then establishes that only disclosed tags and chosen IDs link.
3. Review of maliciously generated keys and signatures, subgroup and identity-point checks, entropy sources, browser WASM side channels, and the exact constant-time claims used by the selected calls.
4. Source commit provenance and a reproducible or independently attested build for both npm artifacts, plus review of dependency update and vulnerability-response ownership.
5. Authoritative test vectors or an independent implementation for signature and proof verification. Random proof bytes and negative functional tests cannot substitute for this evidence.

## Common configuration assurance remains a privacy gate

One `CredentialStore` instance uses one persisted key, and a browser with existing state rejects a changed key. A fresh browser accepts `/api/config` from the same issuer it is about to trust. This does not prove that two fresh users received the same key or schema. A malicious or compromised operator can partition a target into a unique-key or small-key cohort and a matching shadow archive. The key itself then becomes a correlation label even if each proof is zero knowledge.

Before real enrollment, publish an authenticated common configuration containing at least the stable service namespace, protocol version, issuer key identifier and key, epoch calendar, message count and ordering, exact tag IDs and display schema, and retirement rules. Test two clean clients through independent delivery paths and compare the effective configuration bytes. Define key rotation and historical verification so a rotated key neither silently breaks old archives nor creates a per-user migration cohort.

## Original F-03 through F-06 remain open

| Original finding | Replacement-slice result | Remaining evidence or work |
| --- | --- | --- |
| F-03: proving downloads reveal likely authors | This prototype eagerly creates the BBS worker for every visitor to its single page, which removes an obvious first-post-only fetch within this fixture. | The forum is not migrated, and no production request trace, CDN log review, cache analysis, bundle policy, or reader/poster traffic comparison was performed. |
| F-04: first valid mirror can replay stale state | The slice has one local archive endpoint and no mirror freshness protocol. Tree-free credentials no longer require a current membership root, but stale archives can still hide posts or configuration. | Compare authenticated generations across sources, reject equal-generation conflicts, and retain client freshness state where useful. Key/schema configuration also needs historical authenticity. |
| F-05: unauthenticated enrollment and verification resource exhaustion | The fixture caps request bodies at 40,000 bytes and binds loopback, but verification is synchronous and occurs inside the SQLite writer transaction. | Production admission controls, deadlines, concurrency measurement and bounded enrollment state are still required. No denial-of-service reproduction was run. |
| F-06: unbounded mirror allocation | The fixture archive itself returns every row without paging or a byte cap. It does not implement the production mirror reader. | Define signed lengths and streaming limits for every public-history reader and bounded archive objects or pages. No allocation reproduction was run. |

None of these findings is closed for the unchanged forum. The old deployment still uses the public membership tree and its previous endpoints. The new prototype cannot retroactively protect old enrollment metadata.

## Work required before real users

1. Replace raw tag strings with an independently enforced authenticated vocabulary and add tests for zero-width, bidi, control, normalization, confusable, unknown and rare tag values.
2. Decide the stable service namespace and ID behavior across domains and key rotation, then bind it into issuance and pseudonym contexts before protocol version 1 is permanent.
3. Obtain the exact cryptographic and dependency assurance listed above. Treat retained issuer transcripts and keys as the primary unlinkability adversary.
4. Integrate X using immutable numeric account IDs derived only from the authenticated server session. Bind enrollment and recovery to that session, test replay and cross-account substitution, and preserve the no-cookie posting path.
5. Establish synchronous off-host durability or equivalent failover safety for issuance, vault, response and issuer key state. Demonstrate recovery from an acknowledged issuance and rejection of a second request after restore.
6. Authenticate one common key, schema and epoch calendar for fresh clients, and define rotation plus historical verification.
7. Integrate the protocol and store into the existing forum rather than deploying the fixture, then rerun browser tests across enrollment, posting, retry, recovery, renewal, archive restoration and failure boundaries.
8. Close or explicitly accept F-03 through F-06 with production configuration evidence, including CDN and application logs, retention, crash reporting, request limits, mirror freshness and bounded downloads.
9. Document the remaining privacy claim narrowly: resistance to cryptographic account-to-post linkage under the reviewed construction and common configuration, excluding deliberately disclosed tags and IDs, transfer, content, metadata, malicious delivered code, and issuer dishonesty about eligibility.

## Privacy guarantees still unverified

| Claimed or desired property | Current status | Evidence that would resolve it |
| --- | --- | --- |
| Retained issuer records and keys cannot identify an undisclosed, unlinked post | Unverified cryptographic property | Exact construction review under the retained-transcript adversary, source provenance, and independent verification evidence |
| Every fresh holder uses the same issuer key and schema | Unverified deployment property | Authenticated common manifest plus clean-client consistency tests through effective production delivery paths |
| Real enrollment enforces one credential per eligible X account and epoch | Unimplemented | Integrated OAuth tests using canonical immutable IDs, concurrency, retry, recovery, restart and restore |
| Recovery survives browser loss without giving the server the holder or recovery secret | Functionally supported in the fixture, operational durability unverified | Off-host restore test using an acknowledged issuance, user-held secret and clean client |
| Ordinary renewal preserves intended IDs | Functionally supported under one key, rotation behavior unspecified | Integrated cross-epoch and key-rotation tests with an explicit namespace policy |
| Disclosures cannot become covert account labels | False in current prototype | BBS2-01 mitigation and negative tests under an independently authenticated tag vocabulary |
| Reader and poster traffic are indistinguishable enough for the stated threat model | Unverified | Production bundle/request traces and retained-log review for both roles under cold and warm caches |
| Public history is fresh, complete and bounded | Unverified and not supplied by BBS+ | Authenticated mirror-generation policy, bounded readers, recovery tests and explicit completeness limitations |

## Examination and test record

I read the repository instructions, the private September 11 response, the original September 10 audit (pre-BBS material, archived privately), the [interim follow-up review](../2026-09-11-bbs-followup/REPORT.md), [prototype README](../../prototype/bbs/README.md), [implementation results](../../prototype/bbs/RESULTS.md), all BBS+ application, API, launcher, worker and test source, `protocol/bbs.mjs`, `server/credential-store.mjs`, the relevant installed Dock wrapper code, package manifests, dependency graph, lockfile changes, and existing raw browser output. I also inspected the current Dock documentation, repositories and CFRG BBS drafts for assurance context. The interim review was treated as context and its conclusions were source-checked independently.

Commands and exact short-form results are in [TEST-RESULTS.md](TEST-RESULTS.md). The safe synthetic validation is [validate-privacy-boundaries.mjs](validate-privacy-boundaries.mjs). No application file was changed, no real credential or account was used, no production or remote application service was contacted, no denial-of-service test was run, and no commit, deployment, publication or external write was made.
