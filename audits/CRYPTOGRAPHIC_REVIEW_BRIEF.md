# BBS+ framework and implementation adversarial review

Audit the Aipocalypse anonymous-credential prototype in this repository. Determine whether the exact cryptographic construction and shipped implementation support the intended account-to-post unlinkability and credential-possession guarantees, and find ways to bypass or subvert them. This is a review assignment, not a request to implement fixes. Treat both the architecture and the selected cryptographic framework as revisable. A fundamental construction flaw is more important than polishing the current design.

The preparation baseline is commit `784a2def29a967218859ce85f24c6fd5351c5563`. Record the actual reviewed commit, dirty state, dependency versions and relevant artifact hashes. Read `AGENTS.md` first. Source code is authoritative; this brief and prior audits are fallible navigation aids. Develop an independent model of the construction before reading prior reviewers' conclusions.

## Objective and user experience

Eligible people prove ownership of a public social account during enrollment. The issuer learns that account and assigns eligibility tags. The browser chooses a secret hidden from the issuer, obtains a blind BBS+ credential and later submits publicly verifiable anonymous posts. There is no public enrollment tree in this replacement. Every post has a pseudonym: the default is stable within a thread, while saved IDs can span threads. Users can choose new ID slots and optionally disclose tags. Renewals use common 90-day epochs and are intended to preserve IDs through reuse of the holder secret.

The central question is whether a hostile issuer, or someone later obtaining all issuer records and secrets, can match a post to an enrolled account beyond intentionally disclosed tags, chosen pseudonyms and separately observable metadata. The desired guarantee must survive retention and disclosure of issuer data. It must not depend on the operator deleting issuance transcripts, forgetting signing randomness, keeping the issuer signing key secret from investigators or honestly following its signing algorithm.

The current runnable implementation is an isolated synthetic prototype. X authentication and production integration are unfinished. Do not mistake the client-selectable synthetic account selector for a proposed authentication mechanism, or audit the old Noir membership-tree application as the primary target.

## Adversaries and claims

Analyze these adversaries separately and in relevant coalitions:

- A malicious issuer that sees the enrollment account, chooses permitted attributes, controls issuance responses and scheduling, retains its secret key and signing randomness, and observes public posts. Permit malicious issuance behavior whenever the honest client accepts the resulting credential. Analyze both a properly generated common key with malicious signing and maliciously generated common keys that pass validation.
- A later database, backup or process-state recipient with every retained account/epoch row, blind request, proof, blind response, encrypted vault, public configuration, issuer key and public post. Do not grant this adversary the browser's holder secret or recovery secret without an independently demonstrated path.
- Malicious credential holders who choose their own commitments and messages, alter the client, collude, request concurrent issuance, and attempt to forge eligibility, disclose unearned tags, detach IDs from the signed secret or create multiple independent credentials from one issuance.
- A malicious verifier/API or archive server serving attacker-controlled data to an honest fixed frontend. Include replay, malformed encodings, configuration substitution and error-oracle behavior.
- A public observer attempting to link distinct pseudonym scopes, credentials, epochs or services using the cryptographic objects alone.

For the core unlinkability analysis, hold the delivered frontend and approved common configuration fixed. Also give a separate assessment of how realistic failures in those assumptions subvert the system. Arbitrary malicious frontend code can steal browser secrets; state that boundary without using it to dismiss attacks achievable by an API-only attacker or a malicious signer under an unchanged frontend.

For a clean account-linking challenge, start with two honest holders with identical attributes, epoch and public configuration. Remove deliberately reused pseudonyms, content/timing cues and known secrets from the challenge. Give the adversary both complete issuance transcripts and the issuer secret state, then assess whether it can distinguish their presentations. Repeat with distinct intended ID scopes and with maliciously crafted accepted issuance responses. A successful classifier needs held-out challenge runs and controls for public leakage. Failure to distinguish samples is not a proof of unlinkability.

Credential sharing and posting proxies are possible by design. Multiple equal-status posting IDs are intended. A signing-key holder can authorize arbitrary members. Those facts do not excuse an outsider forging a credential, a holder deriving independent holder credentials from a single authorized issuance, or an issuer linking honest users' undisclosed posts.

## Construction map

Primary source: [protocol/bbs.mjs](../protocol/bbs.mjs). Follow the actual library calls into their implementations rather than inferring security from function names.

| Component | Current implementation to verify |
| --- | --- |
| Framework | `@docknetwork/crypto-wasm-ts` 0.67.0 and npm alias `crypto-wasm-new` for `@docknetwork/crypto-wasm` 0.33.0. The installed dependency graph currently deduplicates the wrapper's WASM dependency to that alias. |
| Signature construction | Dock BBS+ with signatures in G1 and public keys in G2, plus Dock composite proofs and a pseudonym relation. Establish the actual curve, groups and assumptions from the loaded implementation. |
| Parameters | Seven-message `BBSPlusSignatureParamsG1` generated from UTF-8 JSON containing protocol version, vocabulary digest and service UUID. The digest covers the bundled vocabulary serialization. |
| Message encoding | Holder secret is a randomly generated field element. Epoch and tag integers are converted through `String(value)`, UTF-8 and `encodeMessageForSigningInConstantTime`. Calls generally pass `false` for library message encoding. Confirm that this means the supplied field encodings are handled consistently. |
| Blind request | Only message index 0 is hidden. Browser retains holder secret and commitment blinding. A composite proof demonstrates knowledge of the commitment opening; its context includes protocol version, issuance label, service, vocabulary, issuer public key and epoch. |
| Signing and completion | Issuer validates the opening proof and signs known messages 1 through 6 with the commitment. Browser validates the request, checks attributes and epoch, unblinds and verifies the full credential before retaining it. |
| Presentation | One BBS+ signature-possession statement and one pseudonym statement, equality-linked at witness references `(0,0)` and `(1,0)`. Epoch and selected tag slots are public. Verify the library's actual indexing semantics. |
| Pseudonym | Derived from holder secret and a base generated from the fixed ID-derivation label, service UUID and saved-slot or board/thread/slot scope. Issuer key and epoch are deliberately absent so IDs can survive renewal and approved same-service key rotation. |
| Fiat-Shamir context | Protocol version, service, vocabulary, issuer key, epoch, board, thread, text, ID mode, ID context, nonce, disclosed tags and pseudonym are passed as serialized context. Establish exactly how the framework commits to this context, statements and relations. |
| Recovery | Random 256-bit browser-held secret used directly as an AES-GCM key; random 12-byte IV; JSON configuration as additional authenticated data. Encrypted enrollment state is stored by the issuer. Local exports also contain later browser state. |

The signed schema is fixed:

| Message index | Value | Disclosure behavior |
| --- | --- | --- |
| 0 | Holder field element | Always hidden; equality-linked to the pseudonym secret |
| 1 | Global epoch | Always disclosed |
| 2 | Employer category ID | Optional; cannot be disclosed together with the employer ID |
| 3 | Employer ID | Optional |
| 4 | AI safety domain ID or zero | Optional disclosure of the nonzero allowed ID |
| 5 | AI capabilities domain ID or zero | Optional disclosure of the nonzero allowed ID |
| 6 | AI governance domain ID or zero | Optional disclosure of the nonzero allowed ID |

Verify this map against [tag-vocabulary.mjs](../protocol/tag-vocabulary.mjs) and its JSON snapshot. Issuance accepts only exact employer/category/domain combinations. The verifier checks the permitted disclosed slots and IDs; determine which constraints are cryptographic, which depend on honest issuance, and which are only client policy.

## Priority attack surfaces

Use these as hypotheses, not a complete checklist or claims of vulnerabilities. Prioritize cheap decisive counterexamples and follow stronger leads you discover.

1. Retained-transcript linkage and malicious signing. Can the issuer test whether a presentation corresponds to a commitment, blind signature or signing randomness? Can it encode a stable marker in an otherwise valid signature, induce a distinctive proof form or exploit selective failure/retries? Does the exact blind issuance protocol provide blindness against a malicious signer, and does that compose with these presentations and persistent pseudonyms? Separate chosen-message validity from issuer unlinkability.
2. Algebraic linkage through pseudonyms or generators. Establish whether an observer can compare the same secret under different public bases using pairings, related generators, known discrete-log relationships, encodings or cross-group objects. Check the actual hash-to-group/base derivation, domain separation, subgroup and identity checks. Consider correlations between issuance commitments and pseudonyms, not only between two presentations. Identify the precise assumption needed for cross-base unlinkability and whether it holds in the selected group and framework.
3. Composite-proof soundness. Inspect witness indexing, hidden/revealed message maps, scalar encoding and equality enforcement. Try mixing two holders' signature and pseudonym witnesses, moving or dropping statements, altering public messages, exploiting zero or noncanonical scalars, and reusing a request or proof under another context. Test crafted requests using lower-level primitives so wrapper validation cannot hide a verifier weakness.
4. Malformed accepted objects and validation asymmetry. Examine zero/identity elements, non-subgroup points, alternate encodings, truncation, trailing bytes, field reduction and malicious public keys, signatures, commitments and proof objects. Trace checks through JavaScript, WASM and Rust, including deserialization. Compare issuance validation, holder completion and public verification, as well as Node, development-browser and built-browser behavior. Do not assume `isValid()` checks every required property.
5. Transcript binding and replay. Establish that every relevant public value and statement is bound into the challenge without ambiguous serialization or encoding collisions. Probe message-count and slot substitution, board/thread changes, repeated or reordered disclosures, alternate ID contexts, service/key changes and epoch boundaries. Distinguish mathematical historical validity, exact accepted-request retries and admission of a new expired post.
6. Entropy and secret handling. Trace all holder-secret, blinding, signature, proof and recovery randomness through the actual shipped code. Examine repeated randomness, concurrent workers, initialization, zero secrets, failure paths and recovered malformed state. Identify practical timing, length, error or state channels that disclose secrets or account linkage; distinguish demonstrated channels from generic side-channel concerns.
7. Framework and artifact provenance. Trace wrapper calls through the resolved WASM package into source. Identify exact source revisions and build correspondence where possible, security reviews covering the relevant primitives, validation coverage, and maintenance/security ownership. Audit the generated browser bundle too. A CFRG BBS or Blind BBS document is not automatically a security argument for Dock BBS+ plus a custom composite pseudonym relation. State any mismatch explicitly.

Investigate whether a smaller established construction could satisfy the same requirements with a stronger assurance story. Recommend replacement only with a concrete reason, such as a broken assumption, unavailable necessary guarantee or materially better-supported implementation. Do not add multiple frameworks, threshold services or a custom cryptosystem merely to hedge uncertainty.

## Implementation boundaries

Read [credential-store.mjs](../server/credential-store.mjs), the browser [app](../prototype/bbs/app.mjs) and [worker](../prototype/bbs/worker.mjs), [credential-policy.mjs](../protocol/credential-policy.mjs), [release preparation/build](../prototype/bbs/release.mjs), and the fixture API and launcher. These determine what attacker-controlled objects reach the primitives and what an observer can retain.

The issuer retains account-indexed request, vault and response records alongside its signing key. Public archive pages contain configuration and post envelopes, with no enrollment roster. Local SQLite uniqueness enforces one request per account/epoch only for one authoritative database state. Stale-copy restoration and off-host durability remain open. The synthetic API has no real account authentication. Identify additional cryptographic consequences of these facts, but do not report known integration omissions as newly discovered cryptographic breaks.

The frontend release embeds an explicitly approved configuration, checks the API against it before first enrollment and checks the API's epoch against the browser clock. Review bypasses of that implementation and what pinning does not authenticate. The release distributor remains trusted; public delivery authenticity and a real rotation policy are unfinished.

Existing tests exercise real primitives, negative mutations, retries, renewal, recovery, concurrent SQLite connections, static builds and Chromium/Firefox. They show tested behavior, not a proof of the security properties above. After developing your own model, read [the second-pass report](2026-09-11-codex-bbs-second-pass/REPORT.md), [current remediation status](../prototype/bbs/AUDIT_STATUS.md) and [release pinning](../prototype/bbs/RELEASE_PIN.md). Determine independently whether claimed fixes close their underlying mechanisms.

## Execution and deliverables

Work only with synthetic accounts, keys, credentials and temporary local services. Do not read operator `.env` files, real databases, recovery vaults or private datasets. Do not contact production services, use live accounts, deploy, push, or modify application code. Public source/specification research is permitted; follow repository research-routing instructions. Keep load tests bounded and local. If a reproduction requires a patched dependency or client, keep that copy and the patch under your audit directory and show whether the unmodified target accepts its output.

Create a uniquely named subfolder under `./audits/` and write `REPORT.md` and `TEST-RESULTS.md` there. Keep all reproduction, analysis and test code you write in that same folder, along with synthetic vectors and concise machine-readable results needed to reproduce your findings. Store bulky generated environments outside version control and document how to regenerate them. Do not commit or alter earlier audit reports. Record commands, effective versions, artifact hashes and the source of any externally obtained vectors.

You can start with `npm test` and `npm run test:bbs:browser`, but choose additional tests based on the actual attack hypotheses. Do not use passing existing tests or randomly different proof bytes as the conclusion. Failed attack attempts should record what they ruled out and what they did not establish. Use independent implementations or authoritative vectors where available, and identify tests that merely exercise both sides of our own implementation.

Lead the report with the most important finding or unresolved guarantee and whether further integration is justified. For each finding provide attacker capabilities, violated property, exact source-level mechanism, reproducible evidence, affected users, severity, confidence and the smallest justified mitigation. Label results as demonstrated exploit, source-supported flaw, unresolved hypothesis, accepted trust limitation or supported property with explicit assumptions. Keep operational observations separate from cryptographic conclusions.

Finish with a claim-by-claim assurance table: blind issuance privacy; issuer-retained-transcript unlinkability; presentation soundness and proof of possession; same-holder linkage across distinct ID scopes; selective disclosure; request/post context binding; recovery confidentiality; common-configuration enforcement; and dependency/artifact assurance. For each, state what is established, by which argument or evidence, and what remains missing. Identify exactly where a relevant theorem or audit applies and where this composition requires an additional argument. Avoid numerical security scores or a blanket claim that AI review certifies the cryptography. If you find no exploit, explain which crucial guarantees still lack evidence and whether that warrants retaining, changing or replacing the framework before integration.
