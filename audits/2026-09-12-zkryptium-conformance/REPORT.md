# ZKryptium conformance assessment

Assessed 2026-09-12. ZKryptium is a plausible implementation to harden for the first release, but its current source does not fully conform to its advertised drafts. Most identified implementation gaps are ordinary validation checks with specification-defined answers. The remaining pseudonym specification inconsistencies and missing security arguments cannot all be resolved by mechanically translating pseudocode.

The existing Rust suite passes 140 tests. An independent Digital Bazaar check passes all 42 selected matching base/blind positive fixtures, including 16 byte-identical signature generations, when its Noble dependencies are pinned to 2.2.0. Fresh dependency resolution selects Noble 2.4.0 and breaks that reference's SHAKE-256 integration. Pseudonym draft-03 is assessed against its definition and published outputs, not Digital Bazaar's older pseudonym protocol.

This assessment inspected the source-to-specification mapping, ran upstream tests, and compared public positive vectors. It did not construct malformed proofs, reproduce bypasses, modify either cryptographic implementation, or change the application. Passing vectors establish agreement on those inputs, not universal soundness or malicious-issuer unlinkability.

## Pinned implementation and protocol boundaries

| Component | Exact version assessed | Conformance reference and permitted use |
| --- | --- | --- |
| ZKryptium | Package 0.7.0, commit `2959148b748f569f9c119bbbc3129524bf07a326` | Its README advertises base BBS draft-10, blind draft-02, and pseudonym draft-03. The module name `bbsplus` does not mean this is Dock's older BBS+ construction. |
| Base signature and selective-disclosure proof | BBS draft-10 | Signature generation, verification, transcript and encoding rules. Digital Bazaar is an independent reference for matching base operations. |
| Blind issuance and blind presentation | Blind BBS draft-02 | Commitment, signer-known/holder-committed message layout, signing, verification and blind proofs. Digital Bazaar is an independent reference for the matching operations tested here. |
| Pseudonym issuance and presentation | Per-verifier linkability draft-03 | Vector-secret pseudonyms and vector-length-bound signature header. Digital Bazaar's older single-secret implementation is not an end-to-end reference, even when the vector length is one. |
| Digital Bazaar | Package 3.1.1-0, commit `1d4c17315a5d2e11c0f3f97e07dbdaf398fa3ebc` | Reference only. Source is unchanged between its two dependency runs. Blind operations require internal-module imports in this snapshot. |
| Newer blind draft-03 | Inspected for version boundary | Adds committed-disclosure machinery. It is not a correction sheet that can be substituted wholesale into the draft-02/pseudonym-03 stack. |

Sources: [ZKryptium declared versions](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/README.md), [base draft-10](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-signatures-10.html), [blind draft-02](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-blind-signatures-02.html), [blind draft-03](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-blind-signatures-03.html), [pseudonym draft-03](https://www.ietf.org/archive/id/draft-irtf-cfrg-bbs-per-verifier-linkability-03.html), [Digital Bazaar manifest](https://github.com/digitalbazaar/bbs-signatures/blob/1d4c17315a5d2e11c0f3f97e07dbdaf398fa3ebc/package.json).

## Measured agreement

| Check | Result | What the result establishes |
| --- | --- | --- |
| Unmodified ZKryptium selected Rust library suite | 140 passed, 0 failed, 0 ignored | Existing base, blind and pseudonym tests succeed with the resolved Rust dependencies. |
| Base fixture provenance | 16/16 selected files byte-identical to the pinned DIF specification repository | The selected base fixtures are not merely locally authored examples. |
| Digital Bazaar with Noble 2.2.0, base fixtures | 16/16 valid fixtures accepted; all 6 signature generations byte-identical | Independent agreement for both SHA-256 and SHAKE-256 on these base signatures and proofs. |
| Digital Bazaar with Noble 2.2.0, blind-02 fixtures | 26/26 valid fixtures accepted; all 10 signature generations byte-identical | Independent agreement for these blind signatures and proofs, including empty-commitment cases. |
| Digital Bazaar with freshly resolved Noble 2.4.0 | SHA-256 21/21 pass; SHAKE-256 0/21 pass | A dependency integration failure makes this SHAKE reference unusable. This is not evidence against ZKryptium. |
| Blind-02 fixture output provenance | 26/26 output byte strings found in the pinned draft | Correspondence to published signature/proof outputs. |
| Pseudonym-03 fixture output provenance | 26/42 output byte strings found in the pinned draft | All selected single-secret commitment/signature/proof outputs match published outputs. The 16 additional ten-secret outputs have no match in that draft. |
| Independent complete pseudonym-03 implementation comparison | Not performed | Digital Bazaar's protocol does not match. Published output correspondence is a different, weaker kind of evidence. |

The 42 independent positive cases are 16 signatures and 26 proofs. Signature outputs were regenerated; proofs were independently verified, not regenerated with matched random tapes. Inline-output matching compares complete output byte strings after removing document pagination and whitespace. It does not authenticate missing draft inputs or establish an independently generated vector.

The Rust suite uses deterministic seeded randomness in relevant `cfg(test)` paths. This run therefore does not exercise the production random-scalar path or browser entropy integration. [Commands, effective dependencies and provenance](TEST-RESULTS.md) and the adjacent JSON files preserve the evidence.

## Source-to-protocol mapping

| Operation | Source mapping and assessment |
| --- | --- |
| Ciphersuite constants | `ciphersuites.rs` defines the advertised suite IDs, base points and distinct base/blind/pseudonym API domains. Both base ciphersuites and blind-02 paths have positive independent agreement. |
| Blind commitment and issuance | Commitment validation and blind signing use the draft-02 generator/message arrangement. All 26 selected blind outputs match draft-02's published outputs and the independent implementation. This supports the normal path without resolving every invalid-input contract. |
| Pseudonym commitment | `commit_with_nym` appends holder nym scalars to committed application message scalars and uses the pseudonym-specific blind generator domain. |
| Pseudonym issuance and finalization | `blind_sign_with_nym` incorporates issuer entropy into the final nym component. Issuance and finalization bind the vector length into the header using an eight-byte encoding. |
| Pseudonym calculation | The source evaluates the secret vector as a polynomial at a context-derived scalar and multiplies a context-derived group point. With one secret this reduces to the familiar context point multiplied by that secret. |
| Linked proof | Proving uses the corresponding hidden-message randomizers; verification reads the corresponding responses from the BBS proof itself. It does not accept a separate complete pseudonym response map alongside an independent complete credential response map. |
| Transcript | The challenge calculation includes the BBS proof initialization, pseudonym and its proof commitment, disclosed index/message pairs, domain, presentation header and context. The vector length is already included through the signed header/domain. |
| Input decoding and shape | Several required rejection checks are absent or incomplete. See the findings below. |

Source: [ciphersuites](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/ciphersuites.rs), [commitment](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/commitment.rs), [blind operations](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/blind.rs), [pseudonym operations](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/pseudonym.rs).

The shared-response structure is a useful distinction from the reviewed Dock composition. It supports the intended linkage at the algorithm-mapping level. A general possession or privacy theorem still requires the input invariants and security assumptions to hold; this inspection does not supply that theorem.

## Implementation gaps with specification-defined fixes

### C-01: Decoders do not enforce the full encoding contract

The proof decoder takes fixed-offset slices before checking minimum size and uses `chunks_exact` without checking the remainder. The public-key decoder takes a fixed-size prefix rather than validating the complete input. Commitment/proof-of-commitment decoding has analogous length-validation concerns. These are source-level contract findings, not results from crafted-input tests.

The base signature decoder already receives a fixed-size 80-byte array. It should not be described as having the same variable-length defect.

A small, unambiguous repair is to validate length before slicing, require exact consumption, use checked arithmetic for derived counts, and return the existing error type for invalid encodings. The base proof format's size rule is 272 bytes plus 32 bytes per undisclosed message; the application can derive a stricter size from its fixed schema.

Sources: [proof decoder](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/proof.rs#L91), [commitment decoder](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/commitment.rs#L83), [public-key decoder](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/keys.rs#L102). Normative anchor: base-10 sections 4.2.4.3, 4.2.4.5 and 4.2.4.6.

### C-02: Object-specific identity and nonzero checks are incomplete

The shared point parser calls the curve dependency's checked compressed decoder. The resolved dependency checks subgroup membership; that should not be reported as missing. However, the group identity remains a valid mathematical point, and the BBS object decoders do not consistently add the protocol-specific identity rejection. Scalar parsing enforces canonical range but permits zero where the pinned base draft requires nonzero signature/proof scalars.

The repair is to enforce the pinned draft's rules at the signature, proof and public-key boundaries. Do not globally ban zero in every scalar helper or identity in every group helper: other operations have different contracts.

Sources: [signature decoder](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/signature.rs#L67), [proof decoder](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/proof.rs#L91), [point and scalar helpers](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/utils/util.rs), [resolved curve decoder](https://docs.rs/bls12_381_plus/0.8.18/src/bls12_381_plus/g1.rs.html). Normative anchor: base-10 sections 4.2.4.3, 4.2.4.5 and 4.2.4.6.

### C-03: Pseudonym generation omits one explicit identity check

Draft-03 section 7.3.1 rejects both an identity pseudonym and an identity temporary proof commitment. `pseudonym_proof_init` checks the former only. The verifier does check its reconstructed temporary commitment.

Adding the missing generation-side check follows the definition directly. This finding concerns generation/validation consistency; it is not a demonstrated acceptance bypass.

Source: [pseudonym initialization](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/pseudonym.rs#L902).

### C-04: Shape invariants need explicit validation

The pseudonym verifier derives counts using unchecked unsigned arithmetic, sorts/deduplicates supplied disclosure indices separately from their associated messages, and selects response suffixes with saturating subtraction. Empty or inconsistent vector lengths are not uniformly rejected before indexing. These behaviors are unsuitable as the complete validation boundary for untrusted protocol inputs.

The adapter can unambiguously enforce our own fixed schema: exact message count, one nym secret, allowed disclosed positions, equal index/value counts, ascending unique indices, and bounded byte lengths. The dependency should also reject impossible shapes rather than silently normalize them or truncate a requested suffix.

Which positions must remain hidden is a protocol invariant, not an optional UI restriction. Establish it at verifier input validation, including when a caller bypasses the ordinary proof-generation API. This assessment does not claim a tested violation of the resulting possession statement.

Source: [pseudonym verifier interface](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/pseudonym.rs#L602), [core verification](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/pseudonym.rs#L697), [core generation](https://github.com/Cybersecurity-LINKS/zkryptium/blob/2959148b748f569f9c119bbbc3129524bf07a326/src/bbsplus/pseudonym.rs#L789).

## Specification inconsistencies require a documented interpretation

These are distinct from C-01 through C-04. A conforming implementation cannot literally obey contradictory instructions simultaneously.

| Draft-03 issue | Practical interpretation | Can the definition alone settle it unambiguously? |
| --- | --- | --- |
| Section 6.3 lists the base API domain, while pseudonym generation and vectors use the pseudonym-specific domain | Use the pseudonym domain consistently, as ZKryptium does | Strongly supported by the rest of the document and positive vectors, but it is a correction to literal text. Record it explicitly. |
| Section 7.2 contains an older proof tuple and a lower index bound inconsistent with zero-based message indexing | Use the base-10 proof format and zero-based indices consistent with generation and vectors | Strong evidence for the intended answer; still needs a pinned interpretation. |
| Core-generation argument descriptions and suffix notation retain inconsistent single-secret/vector terminology | Require exactly the declared hidden secret suffix and corresponding randomizers/responses | Straightforward for a fixed one-secret profile. General-vector claims need a complete, consistent definition. |
| Some published vector input/trace fields contain `undefined` | Recover only values supported by authoritative generator sources or corrected vectors | Output matching cannot reconstruct every missing input or establish its provenance. |
| New blind draft-03 introduces committed-disclosure operations; pseudonym draft-03 explicitly notes that integration as future work | Pin blind-02 operations for this assessment | A version/profile choice, not a missing function to invent. |
| Sections 9.1 and 10 retain unfinished proof/security discussion | Obtain an applicable external argument and map its assumptions to the selected profile | No. Tests and code completion cannot supply a missing security argument. |

For the first two issues, the intended operational behavior is well supported. I would not block a prototype waiting for editorial cleanup, but I would name and record the interpretation rather than claim literal, exception-free draft conformance. Before a public security claim, seek confirmation or corrected normative text where the interpretation affects the statement being proved.

The extra ten-secret test cases are useful regression coverage, but their expected outputs were not found in the pinned draft. The single-secret fixtures have published output correspondence, although the draft still has incomplete input/trace fields. Neither fact makes the vectors an independent security proof.

## Digital Bazaar reference failure and controlled counterfactual

Fresh installation of the pinned Digital Bazaar source resolves its `^2.2.0` ranges to Noble curves/hashes 2.4.0. Digital Bazaar's SHAKE suite passes `expand: 'xof'` and a SHAKE hash override to the built-in BLS12-381 hash-to-curve function. The installed Noble function accepts only a DST override and preserves its built-in XMD suite configuration. The requested SHAKE operation therefore does not occur at that boundary.

A benign fixed-message API check confirms that Digital Bazaar's declared SHAKE hash-to-curve result equals the built-in default result in this configuration. In an otherwise unchanged checkout with both Noble packages pinned to 2.2.0, those results differ as intended and all 42 matching positive fixtures pass. SHA-256 succeeds in both configurations.

This localizes the observed interoperability failure to the reference's dependency integration. It also demonstrates why a second library is evidence to check, not an unquestionable oracle. Using the older dependency pair for this comparison is not a recommendation to downgrade production cryptography.

Sources: [Digital Bazaar ciphersuite implementation](https://github.com/digitalbazaar/bbs-signatures/blob/1d4c17315a5d2e11c0f3f97e07dbdaf398fa3ebc/lib/bbs/ciphersuites.js), [Noble 2.4.0 hash-to-curve source](https://github.com/paulmillr/noble-curves/blob/2.4.0/src/abstract/hash-to-curve.ts), [recorded API results](reference-hash-results.json), [controlled dependency results](reference-hash-results-noble220.json).

## Recommended first-release profile and work boundary

Keep ZKryptium as the candidate for a narrowly scoped hardening prototype. Pin the exact source, transitive dependencies, ciphersuite, protocol revisions and explicit draft interpretations. Do not call the current library production-ready on the evidence above.

For our proposed schema, use six issuer-known fields, one hidden nym secret and no additional holder-committed application messages. Blind issuance still requires its internal blinding scalar. Fix the nym vector length to one at every endpoint rather than exposing it as caller configuration. Derive disclosure indices and proof sizes from the schema. Validate fixed tag IDs and epoch policy independently of signature validity. Use an application-defined canonical context and presentation header that bind the intended posting semantics.

A one-secret profile reduces the vector-specific surface while retaining the required scope-dependent posting IDs. It does not justify a claim of the draft's additional everlasting-privacy properties. Renewal/recovery policy must separately define how holder secret material and issuer entropy are reused; possession alone does not enforce one account per enrollment policy.

| Work | Recommendation | Reason |
| --- | --- | --- |
| Exact decoding and object validation | Implement a small reviewed patch | Clear pinned-spec requirements; no new cryptographic construction. |
| Fixed-schema and hidden-position validation | Implement explicit boundary checks | Required for the application's statement and keeps generic-vector options out of the exposed API. |
| Missing generation-side identity check | Implement | Direct translation of the specified condition. |
| Draft interpretation document | Write before the patch is considered complete | Makes the supported protocol reproducible and reviewable without an informal mixture of drafts. |
| Differential positive coverage | Keep the 42 matching base/blind checks with pinned dependencies | Independent evidence for the shared operations. |
| Pseudonym reference | Seek corrected authoritative inputs or an independently reviewed matching implementation | Digital Bazaar cannot fill this role at its current pseudonym version. |
| Malicious-issuer and cross-context privacy | Obtain a scoped argument for the exact profile | Neither conformance fixes nor matching honest examples establish these guarantees. |
| New committed-disclosure machinery or a fresh cryptographic rewrite | Defer | Neither is required by the selected application profile. |

The answer to filling the gaps is therefore: yes for the identified parser checks, explicit shape checks and omitted identity condition; probably straightforward for the documented editorial inconsistencies; no for unresolved security assurance or missing authoritative evidence. A small patch set is justified. Reimplementing the construction to turn those final unknowns into locally chosen answers is not.
