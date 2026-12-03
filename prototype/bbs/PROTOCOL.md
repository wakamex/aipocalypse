# Fixed BBS pseudonym profile

The protocol is `aipocalypse-bbs-nym-v1`. ZKryptium implements BBS signatures draft-10, blind signatures draft-02 and per-verifier linkability draft-03. The application selects `Bls12381Sha256`, six signer-known messages, zero holder-committed application messages and exactly one hidden pseudonym secret. The application does not compose a second equality proof or implement group arithmetic.

## Signed layout and disclosure

| Signed index | Meaning | Disclosure |
| --- | --- | --- |
| 0 | Global 90-day epoch | Always revealed |
| 1 | Employer category ID | Optional, public tag slot 2 |
| 2 | Employer ID | Optional, public tag slot 3; replaces category |
| 3 | AI safety assignment | Optional, public tag slot 4 |
| 4 | Capabilities research assignment | Optional, public tag slot 5 |
| 5 | AI governance assignment | Optional, public tag slot 6 |
| 6 | Draft's secret prover blinding factor | Always hidden |
| 7 | Final pseudonym secret | Always hidden |

Signer messages are UTF-8 decimal strings. The browser and API use the same [fixed vocabulary](../../protocol/tag-vocabulary-v2.json): 32 employers, four categories and three domains. Zero means absent and is not disclosed. Issuance and completion check exact employer-associated attribute combinations. Labels are bundled locally; the issuer cannot supply arbitrary strings. Vocabulary changes require a reviewed release and existing numeric IDs must not be reassigned.

The Rust bridge fixes the message counts on both issuance and verification, including the hidden blind slot and one-element nym suffix. Commitment encoding is the draft's 48-byte point plus three 32-byte scalars, totaling 144 bytes. The library validates the commitment proof. Signature and proof parsers, scalar canonicality, group membership and object-specific identity rules belong to the patched dependency. JavaScript hex checks are only an outer wire-format check.

## Issuance and stable IDs

`newRequest` generates a random holder scalar and fresh blinding, using the library's runtime randomness backed by browser Web Crypto. The commitment contains its own proof. It does not include an application header or authenticate an account. The authenticated issuer decides the epoch and attributes and signs them under the common credential header. Client completion verifies that signature using its pinned key and expected fields. Copying a request alone does not supply its hidden opening or a usable credential.

The issuer adds its scalar entropy during `blind_sign_with_nym`. Client finalization verifies the signature and calculates the final nym secret. Renewal preserves both the original holder input and the issuer entropy and generates fresh blinding. The server obtains the original entropy from the account's earlier issuance record under the same writer lock as new issuance. The browser keeps the original holder input for renewal and the finalized secret for presentation.

The draft's `proof_gen_with_nym` and `proof_verify_with_nym` bind the disclosed fields and scoped pseudonym to the signed hidden secret in one proof. Every presentation is randomized. Reusing an ID intentionally links posts in that scope; different scopes use different pseudonyms. Keeping the same inputs also supports same-forum signing-key rotation at the protocol layer. Production key-rotation approval and old-key distribution are not implemented.

## Context bytes

All tuples below are UTF-8 JSON arrays with the stated order. URLs and hostnames are absent. The permanent forum identifier comes from [service-identity.mjs](../../protocol/service-identity.mjs); another forum must select its own identifier.

| Binding | Ordered values |
| --- | --- |
| Credential header | Protocol version, forum ID, vocabulary SHA-256, issuer public key |
| Thread ID context | Posting-ID derivation version, forum ID, `thread`, board, thread token, numeric slot string |
| Saved ID context | Posting-ID derivation version, forum ID, `saved`, numeric slot string |
| Presentation header | Protocol version, forum ID, vocabulary SHA-256, issuer key, epoch, board, thread, text, ID mode, ID slot, nonce, disclosed tag pairs |
| Recovery associated data | `aipocalypse-bbs-nym-recovery-v1`, protocol version, forum ID, vocabulary SHA-256, issuer key |

Pseudonym binding is internal to the draft proof transcript. The presentation header binds all post fields; the verifier reconstructs those bytes rather than accepting a client-supplied transcript. Historical verification uses the original public configuration and checks the proof without requiring today's epoch. New admission requires `floor(unixMilliseconds / (90 days))` to equal the signed epoch. This does not prove publication time, completeness, truthful content, real employment independently of the issuer, or distinct human authorship.

## Recovery format and durable state

Recovery vaults contain exactly `version: 1`, a 12-byte random IV and AES-256-GCM ciphertext. The random 32-byte recovery secret is supplied only to browser Web Crypto. Associated-data tuples make configuration property order irrelevant. There is one supported format and no legacy decryption fallback.

The browser saves the exact pending issuance and its encrypted vault before sending. A unique `(account, epoch)` SQLite key and transaction return the first committed response/vault on exact retries and refuse a different request in that epoch. Later enrollment requires current eligibility. This prevents ordinary duplicate issuance through the API, not arbitrary issuance by the signing-key owner or rollback of lost server state.

Post nonces provide exact-request deduplication, not an allowance. An accepted retry stays acknowledged after epoch expiry. Failed retries cannot prove another in-flight request will never complete, so the browser retains uncertain originals even when copying their text into a new draft. New proof verification occurs before taking the post writer lock; the nonce is checked again inside it.

Archive pages contain at most 25 envelopes, each limited to 40,000 serialized UTF-8 bytes, with keyset cursors. Browser responses have a 2 MiB decoded limit and 30-second network deadline. Each displayed archive proof is verified locally. Public exports omit the private issuance tables and keys.
