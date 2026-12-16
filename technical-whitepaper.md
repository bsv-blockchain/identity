# BSV Unified Identity: Technical White Paper

### Architecture, assurance, and eIDAS interoperability

**Status:** v0.3 · September 2026. Proposed architecture, aligned with the standards proposal; not an implemented or audited production profile.
**Editors:** Siggi (BSV Association); additional editors TBD
**Reading order:** This paper explains the design for architects and developers. It is informative: normative requirements, schemas, and conformance tests are in the companion standards proposal, cited as "Spec §N". The executive summary provides a shorter, non-technical introduction.

---

## 1. Introduction

Identity verification often requires a service to retain a copy of a person's documents. Repeated disclosure exposes those documents to more organisations, while reused identifiers allow services to correlate activity. Self-asserted claims avoid that disclosure but do not provide independently verifiable evidence.

The proposed BSV identity layer lets a holder prove possession of a current credential that satisfies a service's requested conditions, such as being over 18 or resident in the EU. The proof also establishes the required assurance level without revealing the holder's identity. Each service receives a different identifier, so distinct authenticated services cannot correlate the presentations, even by pooling their data.

This predicate-proof model supports age verification, resistance to duplicate identities, and access control. It does not replace the identification and retention required for anti-money-laundering customer due diligence (§8). Full unlinkability depends on implementing and auditing the complete presentation profile (§13).

The layer combines a registered DID method, W3C credentials, OpenID and ISO presentation protocols, and BSV's key and certificate schemes. Its entry tier authenticates document data, not the person using the phone. Complete zero-knowledge proofs still require implementation and measurement; network privacy needs separate controls. Government recognition requires certification and national sponsorship.

### A holder's lifecycle

Consider the proposed flow for a holder using a passport to prove they are over 18:

1. The wallet reads and authenticates the passport data. Supported Active Authentication supplies evidence of fresh chip participation; it does not establish that the user is the rightful holder. The registry admits one active registration for that document (§7).
2. The service authenticates its identity and requests an age proof. The wallet derives that service's pseudonym and presents a proof bound to an authorized device and the current session. The service receives the result, not the date of birth (§§4, 8).
3. On a later visit, the same secret produces the same pseudonym. Another service receives a different one (§6).
4. If a presenting device is compromised, the holder's separate control context removes its authorization. The device loses presentation access after the freshness window, although its retained secret can still reveal pseudonym relationships (§5).
5. If the presentation secret is exposed, the holder replaces it and may prove an authorized old-to-new registration transition to recover an existing service account. Lost old secrets require the service's separate recovery process (§5).

## 2. The problem and the regulatory window

Centralized storage, forgeable paper or PDF evidence, and reused identifiers create different risks: document exposure, slow or unreliable verification, and correlation between services. KYC typically combines all three by requiring a full document at each counterparty.

A UTXO blockchain records credential issuance, key rotation, and revocation as immutable, block-ordered state transitions protected against double spending. A verifier checks inclusion using simplified payment verification (SPV) against the header chain and obtains an authenticated current-state proof. SPV alone does not prove the absence of a later spend; block time gives approximate ordering, not a qualified timestamp (Spec §7.6). BSV supports low-fee, high-throughput anchoring, and `did:bsv` supplies a registered, resolvable identifier.

eIDAS 2.0 (Regulation (EU) 2024/1183) requires every member state to make at least one EU Digital Identity Wallet available: the first implementing regulations were published in December 2024, putting national wallet availability at late December 2026 on the regulation's 24-month clock. Private relying parties that must use strong authentication have to accept the wallet on user request by 24 December 2027, with micro and small enterprises exempt, and very large online platforms have a separate duty. Readiness is lagging: ENISA's wallet certification scheme was still a draft (v0.4.614) in April 2026, and several national wallets are slipping into 2027, leaving additional time for standards-aligned implementations.

The Architecture and Reference Framework (ARF) is on a structured iterative release cycle; v3.0.0 (23 July 2026) added relying-party services, Lists of Trusted Entities and a functional conformance framework. The specific gap the work targets is **unlinkability**: the EU's mainstream selective-disclosure formats (SD-JWT VC, mdoc) are linkable across colluding verifiers, and although the ARF has now taken up zero-knowledge proof as a first-class topic (high-level requirements in its Annex 2, Topic 53; ETSI TR 119 476 surveys the candidate schemes), it defers deployment to *after* the December 2026 launch, over credentials already issued in those linkable formats. The target is issuer-independent unlinkable presentation after the Phase-1 gate; Phase 0 does not deliver it.

## 3. Architecture at a glance

BSV already carries most of the machinery an identity system needs, but it grew as **two largely separate stacks** that were never designed to interlock. The first is a wallet/attestation stack: per-protocol, per-counterparty key derivation (BRC-42/43), a vendor-neutral wallet-to-application interface (BRC-100), peer-to-peer mutual authentication with selective disclosure (BRC-103), and privacy-centric identity certificates (BRC-52/53). The second is a Verifiable-Credential / DID stack instantiated on BSV by TNG Identity: the registered `did:bsv` method, W3C Verifiable Credentials and Presentations, and OpenID/SIOP reach into the Web2 world.

The first stack has key derivation and authenticated sessions but no resolvable, standards-registered identifier and no native bridge to the VC/eIDAS world; the second has the identifier and the credentials but does not exploit type-42 derivation or keyring selective disclosure and inherits the linkability of mainstream credential formats. Neither, alone, delivers private-verifiable-unlinkable KYC.

The proposal is a single **binding layer**, a new BRC, that sits over both stacks and composes them, with a zero-knowledge toolbox for proving predicates and enrolment membership without exposing a reusable credential identifier. The same identity serves a BSV-native application (over BRC-103) and an eIDAS relying party (over OpenID4VP/SIOP) without re-issuance.

![Figure 1 - Layered architecture](diagrams/figure-1-architecture.svg)

*Figure 1. The binding layer connects BSV's wallet and credential stacks. Ledger operations and key derivation support personhood commitments, pseudonyms, assurance tiers, and proofs. Presentations use BRC-103 or OpenID4VP/SIOP. (Spec §6.)*

## 4. The cryptographic core

The design assigns different roles to the presentation secret `s`, document-derived nullifier `n`, and service pseudonym `pid`. Deriving a pseudonym from document data would let anyone who had read the passport reconstruct it.

### Presentation secret

The presentation secret `s` is a uniform BLS12-381 scalar derived from the holder's root secret under a dedicated domain separator, held only in the wallet and never disclosed. It is the source of the holder's per-service pseudonyms and of holder binding. Because it is derived from the root secret, the same backup that protects signing keys restores it; because it is independent of any individual signing key, a holder's relationships survive key rotation and recovery unchanged. (Spec §8.4.)

### Document-derived nullifier

The personhood nullifier `n`, also called the "uniKey", is a deterministic, one-way function of the holder's passport identity: the document number, the machine-readable-zone fields, and the hash of the chip's Document Security Object (SOD). The SOD hash makes `n` computable only by someone who has actually read the chip, not from a photocopy of the photo page, without touching biometric data (the facial-image hash is excluded; deriving a uniqueness identifier from a facial image is special-category processing under GDPR Art. 9 and adds no uniqueness). `n` anchors document-level uniqueness, meaning at most one active enrolment per supported passport document (§7), and the same passport always yields the same `n`, even from a fresh wallet.

**`n` is not a secret**, since anyone who has read the passport chip can recompute it, so `n` is used exactly once, at enrolment, to key the uniqueness registry, and **no `n`-derived value ever appears in a presentation**. Anything derived from `n` that a relying party stores would be recomputable by whoever has handled the passport and would become a join key against the holder's real identity.

### Service pseudonym

The scoped pseudonym `pid = PRF(s, scope)` is what a relying party actually sees and stores: stable for that relying party (so a relying party recognizes the same secret locally; fresh-secret resets remain possible), uncorrelated with the pseudonym the same person presents anywhere else, and one-way (a `pid` reveals nothing about `s`, the root identity, or any other `pid`).

The full presentation statement proves possession of a BBS credential whose hidden messages carry `s`, `n`, attributes and the root-DID binding, proves the requested predicates and registry/status membership, derives `pid`, and proves knowledge of the secret of a currently authorized device credential under the same root DID, bound to the relationship transport key and session. The RP sees relationship-specific identifiers and common policy/status inputs. The holder's root DID, device key and credentials stay hidden. This complete statement is a Phase-1 deliverable. (Spec §10.3, App. G.)

![Figure 4 - Scoped pseudonyms](diagrams/figure-4-scoped-pseudonyms.svg)

*Figure 4. One secret supports a distinct stable pseudonym per relying party. The complete profile targets unlinkability across distinct authenticated RP scopes. (Spec §10.)*

## 5. Identity control, device revocation, and recovery

### Root identity and control

The root identity is a `did:bsv` DID, a UTXO-friendly method listed in the W3C DID extensions registry (a discovery registry, not a W3C endorsement; its specification and reference resolver are currently single-vendor, which the Spec addresses through multi-vendor resolution requirements), in which creation, key rotation, controller change, and revocation are recorded as transaction-chain operations, each spending the prior state to give a unique, ordered, timestamped history.

The method supports a 1-of-2 arrangement under which either the controller or the subject can unilaterally **deactivate**, while a DID Document update, including key rotation, requires **both** signatures (2-of-2); where a controller will not co-sign, the subject's independent recourse is to deactivate and create a successor DID. In the self-sovereign default the holder is both. The current DID Document is reconstructed deterministically from the chain and verified under SPV.

The reference resolver can load history from a public indexer, but the profile makes BSV-native resolution (overlay services / Teranode) the normative path so resolution does not depend on a single third party. (Spec §7, Appendix B.)

The root DID stays hidden in routine presentations. It is the control and recovery anchor; relying parties receive only per-RP pseudonyms.

### Presenting-device keys

Chain and BRC-103 authentication keys use secp256k1/ECDSA. The credential layer uses BLS12-381, so each device holds two independent keys: a secp256k1 key for the BRC-100 ecosystem and a BLS12-381 key for hidden authorization, both listed in the DID Document by its controller. BRC-103 runs inside an isolated per-device/per-RP BRC-100 context: its public `identityKey` is a relationship key, never a common wallet master or device key. Ordinary BRC-42 counterparty derivation alone does not hide master keys from colluding counterparties. The presentation proves knowledge of a currently authorized device's secret, bound to that relationship key and session. That secret is a proof witness, so it sits in application memory on current phones. (Spec §8.2, §8.7, §10.3(g).)

### Provisioning and revocation

The recovery root derives `s` and DID control keys but stays out of routine presenting devices. Devices share `s` and credential witnesses while keeping independent keys; controller-authorized DID updates add/remove them, and private presentation proofs check the current device state. Removing a device blocks authentication after the stated freshness window but cannot erase its knowledge of `s` or prevent pseudonym correlation. The baseline phone profile uses hardware-wrapped software secrets that enter application memory during proving. In-hardware execution requires demonstrated API support; threshold proving is experimental. A passkey gate alone does not establish either property. (Spec §8.3, §8.9-8.11.)

### Secret replacement and account recovery

A removed presentation device may retain `s` and correlate pseudonyms even after current-device proofs block its authentication. To migrate `s`, the proof must establish the **exact finalized old-to-new registry transition**, same hidden tag, the old account pseudonym and an authorized current destination. An unrelated valid credential cannot serve as the destination. Self-service migration needs current control authority and fresh supported AA; otherwise accountable re-proofing applies. Losing the old `s` requires the RP's separate account recovery policy. Root/control compromise can also cause DID deactivation or denial of service. (Spec §8.10, F.4.)

## 6. Identity model

The model has three levels. The **root personhood identity** is one `did:bsv` per person *as the intended wallet model*, though nothing in the protocol prevents a person from creating several, particularly at Tier 0 (§7). It carries the personhood commitment and is never presented directly. **Per-RP pairwise identifiers** are the scoped pseudonym plus a per-RP presentation key, which is what relying parties see and store. **Personas** are optional context identities (professional versus personal), each able to hold its own credentials, optionally provable as sharing the same personhood commitment when uniqueness is required.

*Unlinkability:* distinct relying parties receive uncorrelated identifiers, and correlation stays infeasible even if they pool their data. *Uniqueness:* because all of a holder's pseudonyms derive from one secret `s` and uniqueness rests on one nullifier `n`, the system can prove **one active enrolment per passport document** while keeping the pseudonyms unlinkable; a per-person claim requires a governed issuance domain beyond proofing tier (§7). The scope of any uniqueness guarantee, per-RP or registry-wide (per document), is a deliberate choice, discussed in §7. (Spec §9.)

## 7. KYC tiers and assurance

Identity is anchored to a single persistent `did:bsv` and, from Tier 1 upward, one persistent personhood commitment, over which assurance accrues as additive attestations. A holder may begin at any tier and upgrade; pseudonyms and relationships stay stable across upgrades. Cryptographic authenticity and identity assurance answer different questions. A self-read passport can yield data that is provably genuine and provably from an un-cloned chip, yet still sit at the lowest assurance, because no accountable party has verified that the person presenting it is its rightful holder.

![Figure 2 - Tier progression](diagrams/figure-2-tiers.svg)

*Figure 2. Additive tiers over one identity (Spec §12).*

**Tier 0** proves only key control.

**Tier 1** verifies signed passport data through passive authentication; independently verifiable remote chip freshness additionally requires supported **Active Authentication**. The AA key must be authenticated by the same signed document, and its response must bind the registry's fresh operation challenge. Ordinary Chip Authentication proves a chip to an honest reader, but a wallet that knows the session keys can simulate its transcript; putting that transcript in ZK does not make it independent remote evidence. CA-only or passive-only documents use an explicitly reduced assurance profile, or are declined where AA freshness is required. The capability matrix must distinguish these classes. (Spec §12, F.2.)

An accountable registry with multiparty authorization/audit validates enrolments and deduplicates document tags. Tags stay off-chain; public checkpoint signatures do not prove correctness of private enrolment evidence. A sponsored service can make onboarding free to the holder, but registry operation and trust-list maintenance have costs.

**Tier 2** adds accountable holder-to-document proofing and revocation; reinforced remote onboarding can reach High under the applicable EU requirements.

**Tier 3** supplies in-person or supervised-equivalent proofing. These tiers do not automatically deduplicate a person across independent issuers. (Spec §10.7, §12.)

What Tier 1 does and does not establish:

| Tier-1 property | Holds? |
|---|---|
| Genuine passport document | Yes |
| Remote-verifiable fresh chip participation | Supported AA only, assuming non-extraction and no live relay |
| One active registration per document tag | Within the declared registry and freshness policy; no permanent account/ban guarantee |
| Verified that the presenter is the rightful holder | No |
| Accountable issuer / regulatory KYC | No |

Tier 1 establishes *what the document is*, never *who is holding it*.

### Assurance crosswalk

The following mappings describe proofing assurance, not automatic regulatory recognition:

| Tier | eIDAS / NIST proofing comparison | ICAO DTC comparison |
|---|---|---|
| 0 | Below eIDAS Low / NIST IAL1 | No document |
| 1 | Approximately Low / IAL1 (informal) | Analogous to Type 1 derivation; not itself a DTC without the DTC-1 structure |
| 2 | Substantial / IAL2 | Type 2 |
| 3 | High / IAL3 | Type 2-3 |

NIST SP 800-63-4 separates identity proofing (IAL), authenticator strength (AAL), and federation (FAL). Only IAL maps to the tier; custody and presentation mode are separate dimensions. Reinforced remote Tier-2 proofing can reach High under the applicable EU requirements. (Spec §12.)

**Passport lifecycle and resets.** A renewed or second passport has a different `n`, so several valid documents can support several active registrations. Keeping `s` preserves existing pseudonyms; choosing a fresh `s` through permitted replacement/re-registration produces fresh pseudonyms even for the same document. A voluntary handover can retain an account but cannot force disclosure of a previous account or ban. Higher-tier per-person guarantees require a declared issuance domain; cross-provider claims require governed shared deduplication. (Spec §10.7.)

## 8. Credentials and presentation

The canonical credential is a W3C Verifiable Credential. Its unlinkable form is a BBS signature whose hidden messages carry `s`, `n`, authenticated attributes and an encoding of the root DID (`holderBinding`). That binding survives control-key rotation; a successor DID requires explicit re-binding. Presentation proves a current device's authorization under the same DID without exposing the DID, device key or credential. (Spec §10.3(g), §10.6, §11.)

![Figure 3 - Credential lifecycle](diagrams/figure-3-credential-lifecycle.svg)

*Figure 3. Credential lifecycle (Spec §11). Only accumulator states, status anchors and opaque hashes touch the chain.*

A Tier-1 credential is **registry-signed without proofing**: the wallet proves the passport's validity in a zero-knowledge enrolment proof, and the enrolment registry blind-signs a BBS credential over the committed values without seeing the passport data. Its assurance derives from the document PKI chain, not from any check of the holder. A Tier-2/3 credential is signed by an accountable issuer, who may issue over the holder's *existing* secrets once the holder proves them linked to a current credential, so an upgrade adds assurance without forking the identity.

A credential is expressible in any of three interoperable selective-disclosure encodings: **SD-JWT VC** (for EU interop; linkable, so not the sole encoding where unlinkability is required), **ISO/IEC 18013-5 mdoc** (for proximity/mobile-document and remote use), and **BRC-52/53 keyrings** (the BSV-native profile). Where §10 unlinkability is needed, the credential is additionally issued as a BBS credential (Spec App. G).

Presentation runs over two protocols from one identity: **BRC-103** for BSV-native peer-to-peer mutual authentication (which also authenticates the relying party to the holder, defeating phishing), and **OpenID4VP with SIOP** for the W3C/eIDAS world. Disclosure granularity is set by the request: a bare pseudonymous login, a predicate-only proof (over-18 with no identity revealed), or full attribute disclosure under explicit per-disclosure consent. Sessions and single-sign-on are supported without a central cross-service correlation store: the identifier exposed to each relying party is always the pairwise pseudonym, and a hosted bridge, if used, must not retain cross-RP correlation data. (Spec §§11, 14.)

### Customer due diligence

Where anti-money-laundering law requires customer due diligence, the obliged entity must identify the customer and retain identity data, and there the layer's offer is verifiable, minimized disclosure, not unlinkability (Spec §10.9). Under optional delegated custody, the company keeps the record at a custodian and holds a verified relationship package. Custodian and escrow provision independent encrypted snapshots and countersign each package; relationship grant keys and status handles are not reused. The custodian learns company relationships. Offline custodian-private onboarding is experimental. (Spec §10.10, C.6.)

## 9. The zero-knowledge toolbox

The chain layer (DID operations, key derivation, signing) is fixed to secp256k1 by BSV. The credential and proof layer uses one suite, shared with the Mandala stablecoin's Phase 2 credential layer: BBS signatures with blind issuance on BLS12-381, Sigma-protocol proofs made non-interactive by Fiat-Shamir, pairing-based allowlist accumulators and hash-to-curve over SHA-256. Presentations need no trusted setup; only the Tier-1 enrolment SNARK has one. One wallet can hold identity and Mandala credentials under the suite. The two credential families share primitives and layout conventions, not secrets: a Mandala credential is issued after an identity presentation, over its own secret. (Spec §13.1, App. G.)

The toolbox defines four capability layers:

- **A:** selective disclosure (reveal chosen fields), in the linkable SD-JWT, mdoc and BRC-52 formats;
- **B:** attribute predicates (prove age ≥ 18 without the date of birth): a fresh commitment to the hidden attribute plus a transparent range proof such as Bulletproofs, or an issuer-signed boolean claim;
- **C:** randomized BBS proofs avoid exposing reusable credential material. The complete presentation intentionally retains the same-RP `pid`; identifying disclosures and metadata can add other links (§6). Cross-RP privacy requires the full profile and its disclosure limits;
- **D:** one composed proof of the full statement: the credential is validly signed and active, predicates hold, `pid` derives from its hidden `s`, and a current device credential under the same root DID is held.

The central technical task is the **binding problem**: proving that a hidden attribute is the one an accountable source attested, without showing a reusable signature that would itself be a correlation handle. BBS solves it at presentation. The one exception is the Tier-1 passport: Sigma proofs cannot verify passport signatures, so a SNARK proves the passport once, at enrolment, and its committed output is linked to the BBS credential the registry blind-signs. (Spec §13, F.2, G.R8.)

Several constructions remain open and gate Phase 1: linking a new credential to an existing one at issuance, device authorization, and the enrolment link, as well as the BBS draft pins and the composition route, which Mandala has also left open. No issuer-hiding construction is adopted, so a presentation reveals its issuer. (Spec G.7, §13.4.)

**Feasibility.** Existing disclosure, anonymous-credential and passport-ZK components support prototyping, but do not establish the security or performance of this composition. Passport enrolment and AA need supported-algorithm circuits, now over the BLS12-381 scalar field; each presentation additionally proves current device authorization and accumulator membership, and its proof grows with the statement. Phase 1 requires named-device benchmarks covering complete proofs, memory, witness refresh, enrolment, recovery and failure cases, plus independent protocol/ZK audits. Commodity secure-element APIs are not general-purpose secp256k1/BLS12-381 proving environments. (Spec §8.11, §13.8, §21, §23.)

## 10. eIDAS interoperability

The eIDAS profile is a three-stage maturity path, each stage independently useful with an explicit exit gate.

![Figure 5 - eIDAS maturity path](diagrams/figure-5-eidas-roadmap.svg)

*Figure 5. The eIDAS maturity path (Spec Part IV).*

- **Stage 1 (interop bridge)** lets a BSV service accept EU wallet presentations and issue attributes consumable as non-qualified attestations, registering in its member state of establishment (CIR 2025/848, from 24 December 2026) for an access certificate. A service that relays presentations for other relying parties is itself a relying party under eIDAS Art. 5b(10) and may not store transaction content.
- **Stage 2 (qualified)** issues qualified attestations through a qualified trust service provider, mapped onto EU Trusted Lists.
- **Stage 3 (notified eID)** is the wallet acting as the technical vehicle of a member-state-sponsored scheme at the highest assurance, a long-term objective requiring national sponsorship.

### Credential formats

The internal credential model is W3C VCDM 2.0. At the EU boundary, CIR 2026/1731 (in force since August 2026) made SD-JWT VC and ISO/IEC mdoc, in the ETSI TS 119 472-1 profiles, the binding encodings, and OpenID4VP under HAIP plus ISO/IEC 18013-7 Annex C the binding presentation profiles; W3C VCDM is no longer a binding encoding. Each encoding needs its own signature. The bridge therefore needs multi-format issuance rather than signature-preserving conversion; the VCDM 2.0→1.1 issuance profile becomes optional. Spec §19.1 gives the format obligations.

### Trust

A verifier can resolve trust through EU Trusted Lists or the on-chain accredited-issuer registry.

### Unlinkability

The EU mandates unlinkability in principle: Recital 14 calls for zero-knowledge integration, and the ARF's "full unlinkability" definition coincides with this design's goal. In the cited 2026 ARF, Annex 2 has dedicated topics for zero-knowledge proofs and pseudonyms. The ZKP discussion paper (Topic G) references ETSI TR 119 476 and names BBS+, pairing-free ECDSA-compatible BBS#, zk-SNARKs, and ECDSA-based anonymous credentials.

The requirements call for proofs over PIDs and attestations already issued as SD-JWT VC or mdoc and prohibit linkable ZKP interactions. Deployment has three limitations:

- ZKP deployment is deferred until after the December 2026 launch. The baseline formats remain linkable and offer verifier-unlinkability only through batch issuance.
- BBS#, the ARF's leading ECDSA-compatible candidate, requires issuer interaction for each presentation. This proposal targets presentations without that interaction.
- Making device binding recommended rather than mandatory eases anonymous-credential deployment but does not change the launch formats.

This proposal's suite cannot prove over already-issued SD-JWT/mdoc credentials: Sigma proofs over BBS do not verify their ECDSA signatures or SHA-256 digests. The EUDI path is therefore re-issuance: the holder presents the PID in its linkable baseline form to an accountable issuer acting as a registered relying party, which issues a BBS credential over the holder's existing secrets. Later presentations of that credential are unlinkable across relying parties. Zero-knowledge proving directly over ARF formats is left to the ARF's own track. The EU's TS4 ZKP specification finds no evaluated approach mature enough for direct EUDI integration, and its concern about missing secure-element support for pairing-friendly curves applies to this suite. (Spec §19.4.)

### Pseudonyms

CIR 2024/2979 Annex V defines wallet pseudonyms through WebAuthn. The scoped `pid` is a different construction. A conforming bridge supports both: WebAuthn pseudonyms for the legal obligation and `pid` for the zero-knowledge path (Spec §19.7).

## 11. Security and privacy

The threat model includes colluding RPs, compromised devices/controllers, malicious holders/readers and registry or issuer compromise. The full privacy profile requires isolated relationship transport identities and hidden current-device authorization, not only different `pid`s. Fresh transcript challenges bind proofs to the actual transport and policy; device-allowlist membership and proof of the device secret establish authorization. Cooperating holders can still lend credentials or proxy presentations. CDD is an explicit exception to issuer-unobservability: its custodian observes relationship provisioning and can correlate companies. (Spec §10.10, §20.)

Network origin, timing and device fingerprints remain outside the cryptographic privacy guarantee. Document tags stay off-chain but can reveal enrolment to a chip reader with registry access.

Neither secp256k1 nor BLS12-381 is post-quantum. The earliest damage falls on encryption: ciphertext recorded today can be decrypted once discrete logarithms can be computed. The specification therefore requires each BSV-native public-key encryption path to combine its elliptic-curve Diffie-Hellman with ML-KEM-768, most urgently for CDD records that are kept for years. The exact construction for secp256k1 is not yet pinned, so those paths stay classical, and declared as such, until it is. OpenID4VP responses and mdoc sessions stay on the EU and ISO baselines' classical encryption. A party able to compute discrete logarithms could also recover `s` from a stored `pid` and link all of that holder's pseudonyms, including ones collected earlier, forge credentials from issuer keys, and take over a `did:bsv` DID, whose control keys sit in its locking scripts. Passport signatures are RSA or ECDSA, so Tier-1 enrolment stays classical whatever proof system checks it. A hash-based successor credential suite is a research track, and post-quantum DID control needs a change to the `did:bsv` method. (Spec §8.12, §20.8, G.8.)

Because presentation authenticates cryptographic key control rather than a live biometric, the deepfake and injection attacks that plague biometric authentication never reach the presentation path; biometrics appear only at Tier-2/3 enrolment. That biometric proofing is 1:1 verification anchored on the document-derived nullifier, not 1:N face matching, so it stays in the EU AI Act's lower-risk lane (a deployment must not drift into 1:N identification or sensitive-trait categorisation). Unlinkability limits cross-service enforcement: the protocol cannot trace an abuser across services, so accountable linkage exists only through per-RP banning, Tier-2/3 eviction, or the regulated CDD-retrieval path, and any broader lawful traceability must be added explicitly, never assumed. (Spec §15.2, §20.5, §20.8.)

On data protection, the architecture keeps personal data off-chain and writes only accumulator states and blinded, **confidentiality-protected (pseudonymous, not proven anonymous)** hashes to the ledger, which is designed to support the argument that the chain's immutability does not conflict with the right to erasure. Whether such commitments are "personal data" is a contested legal question, since for a party that retains the record, witness, or account relationship a commitment may remain personal data even if a random observer cannot interpret it, so it must be confirmed with data-protection counsel; this is design rationale, not legal advice.

## 12. How it compares

| System | Verifiable KYC | Private (selective disclosure) | Unlinkable across services |
|---|---|---|---|
| Traditional KYC | Yes | No | No |
| EU Digital Identity Wallet (baseline SD-JWT / mdoc) | Yes | Partial | Partial, batch issuance only |
| Microsoft Entra Verified ID | Yes | Partial | No |
| SpruceID (mDL / state wallets) | Yes | Partial | No |
| Dock / Truvera | Yes | Yes | Partial (BBS+) |
| World ID | Personhood only | Partial | Yes (nullifiers) |
| Privado ID / iden3 toolkit | Depends on credential and issuer | Credential-query proofs | Private profiles supported; configuration matters |
| Billions PoU service | Person-deduplication policy, not a universal KYC profile | Service-specific | Not established by the policy alone |
| **This proposal** | Document authenticity / accountable proofing by tier | Target | Target after Phase-1 audit |

Privado ID / iden3 is a close framework comparator, with [credential-query circuits](https://docs.privado.id/docs/verifier/circuits/), [private profiles](https://docs.privado.id/docs/category/profile/) and [published-tree status retrieval](https://docs.iden3.io/services/rhs/). This proposal specifies additional BSV integration and conformance requirements, not an invention of those capabilities. The full profile requires authenticated RP scopes, hidden current-device authorization, isolated BRC contexts and exact-transition recovery. Stable `pid` values intentionally link repeat visits within an RP; identifying disclosures and transport metadata remain separate limits.

The [inspected V3 circuit](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/credentialAtomicQueryV3.circom) exposes `issuerID`. This is a circuit-specific issuer-visibility observation, not evidence of a globally identified holder. The BSV profile's issuer-set hiding is conditional and remains a `SHOULD`. Other outputs, optional checks and enclosing authentication need review before a privacy comparison. The [V3 beta documentation](https://docs.privado.id/docs/verifier/v3-circuit/) and [v2.0.0 release record](https://github.com/iden3/circuits/releases/tag/v2.0.0) also require version reconciliation; setup/key provenance and audit coverage for a chosen deployment are unverified here.

Billions' [PoU policy](https://billions.network/privacy-policy) describes liveness and biometric person deduplication. Its [July 2026 Stable.xyz announcement](https://billions.network/blog/billions-network-x-stable-xyz-verified-identity-for-the-agentic-economy) describes an agent-linked flow without biometrics. These service descriptions should not be generalized to every Privado deployment. A cryptographic repeat-use nullifier, document-level registration control and biometric deduplication provide different guarantees. Tier 1 authenticates document data; accountable holder matching requires higher-tier proofing, and cross-document person uniqueness requires a governed domain.

BSV supplies the proposed control and anchoring integration; RP proof verification remains off-chain and the accountable registry retains its trust assumptions. The optional CDD arrangement specifies recoverable relationship records and discloses provisioning to custodian and escrow. Format interoperability, RP trust acceptance, qualified issuance and national certification remain separate external gates. Competitor incapability or this proposal's acceptance cannot be inferred from the reviewed sources.

Checked on 11 September 2026; Spec §22 records the evidence limits. The full profile is *specified*; implementation, tests and independent review remain pending, and performance is *not measured*. The [reuse record](docs/adr/0001-private-credential-reuse.md) and [evidence plan](docs/identity-evidence-plan.md) track that work. Agent and organizational profiles remain deferred (Spec §3).

## 13. Roadmap and status

The delivery phases are separate from the assurance tiers (§7), proof layers (§9), and eIDAS stages (§10):

- **Phase 0** builds declared custody, DID control/resolution, isolated authentication contexts and baseline-format exchange.
- **Phase 1** adds the complete proof, supported-AA enrolment, current DID/device checks, exact-transition handover, realistic benchmarks and independent audit. Only then may the full unlinkability profile be claimed.
- **Phase 2** adds qualified interoperability; delegated CDD separately requires verified online packages with disclosed custodian observation.
- **Phase 3** requires national sponsorship and complete-scheme certification. (Spec §23.)

Implementation and national recognition have separate dependencies. Complete proving and recovery need measured implementation and audit; no partial benchmark settles their feasibility. National recognition also depends on acceptance of the public-ledger trust and data-protection model and the actual hardware/software custody profile. A software secret wrapped by a secure element remains a software secret during use. (Spec §8.11, §18.5.)

The near-term deliverable is an audited prototype of document-backed predicate proofs with explicit registry and hardware assumptions. Production unlinkability starts only after the complete Phase-1 gate. One active registration per document is useful but does not imply permanent ban resistance or per-person uniqueness. Qualified interoperability and national-scheme recognition have separate provider, certification and governance gates.

*For normative requirements, data schemas, the `did:bsv` profile, and conformance, see the companion standards proposal.*
