# Accepted issuance transcripts support a narrower issuer-privacy argument

The absence of the auxiliary G1 pair published by Camenisch, Drijvers and Lehmann does not by itself block privacy against the issuer in this application. Every accepted blind response supplies an equivalent pair through the issuer-visible request and response. The current randomization then removes the particular accepted signature from the distribution of the presentation's three public BBS+ points. The equality-linked Schnorr proof has a direct witness-indistinguishability argument when the honest frontend generates it with fresh masks. These facts support a concrete conditional argument that retained issuance records and signing coins do not identify a later honest post beyond the public disclosures and existing identity links.

This note derives that argument from the current application at `b38a805f7b8bc97b5271e5dc2e580102bce4116c` and the candidate upstream source identified by the completed provenance work. It reuses the existing CDL16 PDF extraction and inspected page 14, existing source provenance and conformance evidence. It runs no cryptographic experiment and supplies no attack implementation. The distribution argument below is reviewer-derived mathematics, with explicit source obligations, rather than a published theorem for this application or a certification. [Existing specification analysis](../2026-09-12-bbs-cryptographic-assurance/SPECIFICATION-ASSURANCE.md), [provenance and conformance limits](../2026-09-12-bbs-cryptographic-assurance/DEPENDENCIES-AND-VECTORS.md).

## Scope and assumptions

The issuer sees account-indexed commitments, request proofs, selected epoch and attributes, blind responses and every later public presentation. It retains its signing key when it has one and all issuer randomness. The holder's scalar, commitment blinding, proof masks, recovery key and frontend execution remain private. Configuration and its effective parameters are common to the compared holders. Public disclosures, eligibility outcomes, requested scopes and intentional links are part of the adversary's allowed information.

Initial holder scalars are independently sampled from the same account-independent distribution, then reused consistently for renewal and recovery. Their exchangeability is necessary for the complete account-history swap below. The trusted frontend follows that pattern; externally supplied or recovered scalars qualify when they originate from the same honest generation process.

The algebra uses prime-order groups G1 and G2 of the same order r and a nondegenerate pairing `pair`. Group notation is additive: `a*P` means scalar multiplication. `g2` is a nonidentity G2 generator; `W = x*g2` is the configured public key. The issuer need not honestly sample x for the narrow presentation-distribution argument. G1 setup points are fixed before holder requests, and the blinding generator h0 is nonidentity. Canonical honest scalars denote the same field elements throughout commitment, signature, proof and pseudonym operations.

Fresh, independent, uniform field samples are the mathematical model for holder commitment blindings and Schnorr masks. The signature randomizer is uniform over the nonzero field elements. The deployed random generator implements a computational approximation to that model; its runtime seeding, state independence and implementation correspondence remain part of the dependency assurance boundary. Equal transcript distributions below concern transmitted cryptographic values and fixed public framing. They do not imply equal execution timing, equal encrypted-vault lengths or concealment of data explicitly disclosed by other application paths.

## The exact blind-signature equation

Let m be holder message 0, b the holder's commitment blinding, hm the generator for message 0, and K the sum of the fixed message generator and all issuer-known message contributions. The request commitment and response have the form:

```text
C = b*h0 + m*hm
K = g1 + sum(hi*mi for issuer-known message indices)
blind response = (A, e, sI)
completed signature = (A, e, sI+b)
B = K + C + sI*h0
accepted equation: pair(A, W + e*g2) = pair(B, g2)
```

The application fixes the committed index, verifies its opening proof and verifies the completed signature against the actual holder scalar and every declared issuer-known message. In the candidate source, completion adds b only to the s component, and signature verification rejects identity A. Consequently the holder's successful signature check is algebraically the displayed blind-response check, whose inputs are all available in the retained transcript. This equivalence does not require honest generation of e, sI or A. [Application request, issue and finish](../../protocol/bbs.mjs), [BBS+ response and unblinding implementation](https://github.com/docknetwork/crypto/blob/1929e47ad4d004c3bb99a14d0ce6223deb03c9e9/bbs_plus/src/signature.rs#L164).

An issuer's choice to return an accepting response, reject, or assign a permitted attribute tuple can depend on C, the request proof and its other observations. Under the request-hiding argument below, those choices provide no additional dependence on m. Public differences in assigned attributes or issuance completion can still distinguish candidates and must be included in the anonymity set.

The final raw credential is not unlinkable from the blind response in the conventional game that reveals the completed signature: A and e are unchanged by unblinding. The useful property here is hidden-message issuance followed by a randomized proof of possession. Raw credential export and recovery plaintext must remain confidential if issuance-to-presentation privacy is expected. This is a property of the construction, not a defect in the post format, which transmits a proof rather than the raw signature.

## The retained transcript provides CDL16's auxiliary pair

CDL16 section 4.5, Lemma 2, publishes an auxiliary pair `(P, x*P)` in G1 with P nonidentity. Its simulator samples nonzero rho and uses `(rho*P, rho*x*P)` as the randomized signature pair. The paper's full DAA setup separately proves knowledge of x and registers the key. This application publishes only W, so it does not literally implement that setup. [CDL16 section 4.5 and section 5.1](https://eprint.iacr.org/2016/663).

For the narrower adversary and accepted-session model here, define `T = B - e*A`. The accepted equation gives:

```text
pair(A, W) = pair(T, g2)
therefore T = x*A
```

The conclusion follows because pairing with the nonidentity generator g2 is injective on the prime-order G1 subgroup. Both A and T are computable from the issuer-visible accepted request and response, and A is nonidentity. Thus `(A, T)` is precisely the type of pair used by the Lemma 2 simulator. The computation uses neither m nor b and does not extract x.

For an honestly generated key subsequently retained or compromised, a simulator supplied x can also directly produce a pair. For a maliciously selected key whose creator knows x, the same observation holds. A generic black-box simulator must not simply assume it can read an adversary's secret key; the transcript-derived pair removes that need after a successful issuance. Even an arbitrary valid W whose discrete logarithm is unknown supplies the required relation once an accepted response exists. Before any accepted issuance the hypothetical holder has no credential presentation to simulate.

This closes a specific auxiliary-pair obligation for retained-transcript presentation privacy. It does not establish key-knowledge extraction, the full DAA ideal functionality or security of arbitrary published keys for every other property. Those claims need their own setup and security model. Adding a public auxiliary pair or a key-possession proof solely to repair this particular issuer-privacy gap is therefore not justified by the current evidence.

## Randomization erases accepted signature choices from the public BBS+ points

The active candidate BBS+ prover follows CDL16 section 4.5. For any accepted signature it samples nonzero r1 and independent r2, then computes:

```text
A' = r1*A
Abar = r1*B - e*A' = x*A'
d = r1*B - r2*h0
r3 = 1/r1
s' = sI+b-r2*r3
```

Since A is nonidentity, multiplication by A maps the nonzero field elements bijectively to nonidentity G1 points. A' is therefore uniform over those points, whatever accepted A the issuer selected. For each fixed r1 and B, multiplication by nonidentity h0 makes d uniform over all of G1 as r2 varies. The joint distribution is `A'` uniform nonidentity, `Abar = x*A'`, and independently uniform d. This is the distribution asserted in the published Lemma 2 simulation. [Candidate prover initialization](https://github.com/docknetwork/crypto/blob/1929e47ad4d004c3bb99a14d0ce6223deb03c9e9/bbs_plus/src/proof.rs#L156), [CDL16 section 4.5](https://eprint.iacr.org/2016/663).

The calculation conditions on an arbitrary accepted response and uses no distributional assumption about the issuer's e, sI or A. Retaining or choosing signature randomness cannot preserve a per-account fingerprint in these three points. The honest-source nonzero r1 resampling and completion's rejection of identity A are necessary implementation facts, rather than negligible-probability assertions about an honest signer. They also explain why an argument limited to honestly sampled signatures is unnecessarily weak for this privacy question.

Knowing x permits checking the common relation `Abar = x*A'`, which every accepted credential under W shares. It does not turn the uniform pair into an account-specific predicate. This conclusion applies to the randomized public triple; the Schnorr commitments, responses and pseudonym require the following separate arguments.

## A linear-proof lemma covers the equality-linked honest transcript

After randomization, the composite proof's algebra consists of three linear representation equations. Let D be disclosed indices, U hidden indices, and N the public pseudonym under scope base H:

```text
Abar-d = (-e)*A' + r2*h0
-(g1 + sum(hi*mi for i in D)) = (-r3)*d + s'*h0 + sum(hi*mi for i in U)
N = m*H
```

The scalar m in the second and third equations is one shared variable. The honest composite generator assigns a single random mask to the equality class containing both references. Other witness masks are independently random. Source responses are `z = k+c*w`, with common challenge c and commitments formed as linear combinations of k. [BBS+ equations and signs](https://github.com/docknetwork/crypto/blob/1929e47ad4d004c3bb99a14d0ce6223deb03c9e9/bbs_plus/src/proof.rs#L201), [shared equality masks](https://github.com/docknetwork/crypto/blob/1929e47ad4d004c3bb99a14d0ce6223deb03c9e9/proof_system/src/prover.rs#L156), [Schnorr response equation](https://github.com/docknetwork/crypto/blob/1929e47ad4d004c3bb99a14d0ce6223deb03c9e9/schnorr_pok/src/lib.rs#L123).

Here is a direct lemma for that linear transcript, stated separately from zero knowledge. Write the fixed system as `Y = M*w`, using one coordinate for each equality-linked witness. Suppose w and w2 both satisfy the same public system. For random mask vector k, commitments T and deterministic challenge function F, the prover computes `T = M*k`, `c = F(public,T)` and `z = k+c*w`. Define an alternative mask vector `k2 = k+c*(w-w2)`. Then:

```text
M*k2 = M*k + c*(M*w-M*w2) = T
F(public,M*k2) = F(public,T) = c
k2+c*w2 = k+c*w = z
```

The map is a bijection on mask vectors: its inverse uses the same preserved T and c. Therefore the transcript distribution is identical for the two witnesses when masks are independently uniform over the unique witness coordinates. The fact that the challenge is derived from a hash does not invalidate this equality because the coupling preserves the complete challenge input. The same reasoning covers the request's proof of a Pedersen opening.

Damgard's published lecture notes present the two-base representation proof and its witness-indistinguishability argument against an arbitrary verifier in section 11, Exercises 4-5, pages 20-21. They use the uniqueness of the prover mask corresponding to each valid witness and fixed transcript. The combined linear relation and its application-specific account coupling above extend that reasoning; they are not an existing theorem for this application. [Damgard, On Sigma-protocols, CPT 2010 v2](https://cs.au.dk/~ivan/Sigma.pdf).

This is witness indistinguishability for a fixed public statement. It does not assert an efficient witness-free simulator for arbitrary statements, or proof of knowledge. For zero-knowledge simulation, one can instead use a chosen challenge and responses to reconstruct commitments and program the random oracle; for signature-triple simulation, use the transcript-derived auxiliary pair. CDL16 section 4.4 invokes Fiat-Shamir in the random-oracle model, and Lemma 2 uses simulation of its constituent representation proof. The instantiated Merlin transcript remains a concrete hash-based construction whose extraction and simulation security are assumptions. [CDL16 sections 4.4-4.5](https://eprint.iacr.org/2016/663), [RFC 8235 section 6 on Schnorr and Fiat-Shamir assumptions](https://www.rfc-editor.org/rfc/rfc8235.html#section-6).

The direct lemma is useful because the narrow anonymity argument compares honest transcripts of different valid witnesses for matched public statements. It does not need to assume an issuer key extractor or invoke a universal composition theorem. Source review must still establish that no additional witness-dependent field is emitted and that the complete honest proof path uses these linear responses with the stated independent masks.

The main review identified a separate candidate-source verifier invariant problem involving an accepted full Pedersen proof branch and equality-response tracking. That affects the relation enforced for arbitrary submitted proofs. It does not change the above distribution of the honest frontend's generated proof, which shares the scalar and mask and produces the partial equality-linked pseudonym proof. The privacy conclusion here therefore must not be quoted as establishing the verifier's holder-binding claim.

## Account-secret swapping gives a concrete narrow privacy experiment

Consider two honest candidate accounts that have accepted credentials for the same public configuration and posting epoch and whose disclosed attributes agree. The challenge is which account produced a later post. There is no previously exposed account-to-holder-scalar relation or account-identified pseudonym that the experiment requires preserving. Issuer state and all account-indexed issuance history remain available to the adversary.

For a fixed commitment C, changing its opening from m to another scalar m2 corresponds to a unique change in b, because h0 generates G1. For every candidate secret, C is uniform when b is uniform. The opening proof has the same distribution for either opening by the linear-proof lemma. Across renewals, independently fresh blindings and masks allow the same reassignment in every request while the holder scalar remains consistent within that account. This is a distributional coupling; an actual issuer is not assumed able to compute the alternate openings.

Now swap the two accounts' holder scalars and change their private openings correspondingly. This leaves the entire visible request history unchanged in distribution. With its same retained state and random tape, an adaptive issuer makes the same decisions and returns the same responses. The acceptance equation depends only on the visible C, response and assigned attributes, so the same responses are accepted under the alternative private openings.

Compare the challenge post from one account before this swap to the post from the other account after it. Their pseudonym scalar and public disclosures now match. Each account's response can be randomized to the same distribution of public `(A', Abar, d)`. Conditioned on that public statement, its full composite proof distribution is independent of which valid accepted credential witness generated it. Hence the issuer's cryptographic view is independent of the challenge account under these idealized sampling and fixed-framing assumptions.

This gives more than a claim that no linking procedure was found: it identifies a way to couple the two candidate worlds while preserving issuer state and public proof distribution. It is a candidate construction-specific argument for cryptographic account-to-post unlinkability against a retained-state issuer, including signer-chosen accepted responses and valid adversarial keys. It needs expert scrutiny of the exact game and source obligations before becoming a product guarantee.

DDH is not needed for this narrow reassignment argument because the account-indexed issuance data hide the scalar in a two-base commitment. By contrast, CDL16's DAA join gives the issuer an account-indexed one-base `Q = m*hm`, so its proof uses DDH to separate that observation from later pseudonyms. This difference is material: the application cannot simply inherit the DAA theorem, but the extra holder commitment blinding helps this particular privacy claim. [CDL16 section 5.1 Join Request and section 6 Game 7](https://eprint.iacr.org/2016/663).

## Cross-scope links and encryption require separate arguments

The account-swap experiment does not answer whether a known pseudonym in one scope identifies the same scalar in another scope. That comparison exposes `N1 = m*H1` and `N2 = m*H2` under different public bases. It requires a DDH-style assumption in G1 and a justification that actual scope-base derivation provides the independently distributed or programmable bases used by the reduction. CDL16 section 6 Game 7 gives the relevant published hybrid for a random-oracle basename-to-G1 map. It does not prove Dock's concrete try-and-increment hashing behaves as that oracle. [CDL16 Game 7](https://eprint.iacr.org/2016/663), [existing pseudonym derivation analysis](../2026-09-12-bbs-cryptographic-assurance/SPECIFICATION-ASSURANCE.md).

Equal-scope pseudonyms intentionally identify the same holder scalar. An account-associated pseudonym in one scope therefore already identifies later posts using that scope. Knowledge of an account-associated scalar permits recomputation across every scope. A scalar learned without an account association does not retroactively give the issuer the missing commitment openings or identify its account by the issuance equation alone, although an external identity association would immediately change that fact.

Account-indexed encrypted recovery material must be included if it is part of the issuer's retained state. A hybrid that replaces equal-length encrypted plaintexts requires the encryption confidentiality assumption, independent secret recovery keys, correct authenticated encryption and nonce handling. That prevents presenting the ideal group-only distribution result as unconditional privacy for the whole application. Length differences and explicit metadata must be held fixed or recorded as allowed leakage; ciphertext confidentiality does not hide them. The main report covers the recovery implementation and scalar/RNG facts needed for this composition.

## Concurrency and possession do not inherit the privacy coupling

The request and presentation privacy arguments use fresh masks and preserve complete visible prefixes, so concurrent scheduling by the issuer does not require rewinding for this particular coupling. By contrast, credential possession and blind one-more issuance security concern malicious holders and require extracting witnesses from adversarial proofs. CDL16 Theorem 1 assumes online-extractable proofs, random oracles, static corruptions and its stated hybrid functionalities. Its alternative after Theorem 1 bounds simultaneous joins logarithmically to control rewind complexity and gives a standalone result. The application's ordinary Fiat-Shamir proof and issuance service are not an implementation of those assumptions. [CDL16 section 6, Theorem 1 and Extraction from Zero-Knowledge Proofs](https://eprint.iacr.org/2016/663).

CDL16 Lemma 1 proves adaptive chosen-message unforgeability for BBS+ under JOC qSDH. To transfer it to this blind service, a reduction needs an appropriate extractor for committed messages under the permitted concurrent issuance schedule and a way to answer blind-signing queries consistently. Counting accepted issuer database rows does not provide that extractor. The narrow issuer-privacy argument above does not resolve this holder-side obligation. The current equality-response verifier concern is a more immediate implementation obstacle to the claimed linked-possession relation and must be addressed independently.

## Exact remaining questions and replacement relevance

| Question for a cryptographer or maintainer | Evidence needed | Consequence for this construction |
| --- | --- | --- |
| Does the account-secret swap experiment capture the product's intended account-to-post guarantee, including renewal, issuer scheduling and allowed disclosure leakage? | A precise game that includes all visible issuance, recovery and presentation data, followed by independent review of the coupling. | The displayed equations suggest a reasonably local proof task; this is no longer an unexplained auxiliary-pair gap. |
| Does the honest shipped proof path emit only the randomized points and linear commitments/responses used here, with exactly one equality mask and no hidden witness-dependent metadata? | Source-to-WASM correspondence plus active-path audit of serialization, full/partial proof choices, random-state use and frontend state. | An implementation mismatch can invalidate the argument even when the algebra is sound. |
| Does the verifier enforce the required equality for every accepted proof representation? | Resolve the candidate full-Pedersen branch finding and verify the fix with authoritative rejecting behavior and source review. | This is an actual verifier-invariant concern, separate from honest-holder privacy. |
| Can the concrete parameter and pseudonym hash profile be justified under the group and oracle assumptions used by the privacy and unforgeability results? | A written profile, independent hash-to-group analysis or a conforming established mapping with a reviewed transition. | A local parameter-profile correction may suffice; migration can be reasonable if maintained standard mappings are unavailable. |
| Which concurrent blind-issuance theorem applies to this exact request proof, response, session binding and signing oracle? | A reduction or applicable published result with explicit extraction and concurrency conditions. | This can require protocol work; a specified and maintained replacement deserves consideration if the required concurrency guarantee is unavailable. |
| Can an independent reviewer reproduce the relevant artifact and validate the exact application profile? | Reproducible correspondence, exact active-path audit scope and independently produced conformance evidence. | Missing maintenance and assurance ownership can justify replacement even if the narrow privacy algebra is correct. |

The immediate proof work is proportionate: formalize and independently review the retained-transcript pair lemma, the shared-variable linear witness-indistinguishability lemma, and the account-swap experiment with the actual encrypted recovery channel. The missing published auxiliary pair is not a concrete reason to abandon this construction. Unresolved concurrent blind issuance, the verifier equality defect, concrete hash-profile assurance and uncertain dependency support are separate reasons to compare it with a maintained construction whose required guarantees are specified and reviewed.
