# BSV Unified Identity: Private, Verifiable, Unlinkable KYC, from BRC-100 Wallets to eIDAS

**Status:** Draft v0.3 (working) · September 2026, EUDI regulatory refresh and BLS12-381/BBS suite alignment November 2026, post-quantum update December 2026. Proposed standard; production implementation, conformance vectors, and independent audits remain outstanding (§21, §23).
**Editors:** Siggi (BSV Association); additional editors TBD
**Type:** Standards proposal: a unified identity BRC plus an eIDAS interoperability profile

> Working draft. Section numbering is stable. Conformance keywords (MUST, MUST NOT, SHOULD, SHOULD NOT, MAY) are interpreted per RFC 2119 / RFC 8174 and apply only to sections marked *Normative*.

---

## Part I: Framing

### 1. Executive summary

Identity services commonly retain copies of identity documents and reuse identifiers across applications. Those practices expose documents to breaches and forgery and allow services to correlate a person's activity. Self-asserted claims avoid document disclosure but do not give a relying party independently verifiable evidence. Regulated KYC adds identification and retention requirements.

This document proposes a BSV-native identity composition and conformance profile for credential-backed predicates with minimal identity disclosure. It specifies relationship isolation, current-device authorization, recovery, tiered assurance and optional delegated CDD custody. The full §10 profile targets unlinkability across distinct authenticated RP scopes; it requires the Phase-1 implementation and audit gate. Tier 1 authenticates document data and, for supported AA, fresh chip participation, not the human presenting it. Its registry enforces one active registration per document in a declared domain, not lifetime account uniqueness. AML customer due diligence requires identification and retention; §10.10's optional custodian-verified profile retains records at the custodian and explicitly discloses relationship provisioning to it.

The layer binds existing primitives rather than inventing new ones: `did:bsv` (a UTXO-friendly DID method listed in the W3C DID extensions registry, §5.2) as the resolvable identifier; W3C Verifiable Credentials as the canonical credential and attestation format; BRC-42/43 key derivation and BRC-103 mutual authentication for keys and presentation; BRC-52/53 keyrings as an optional BSV-native selective-disclosure profile; and a zero-knowledge toolbox for predicate proofs, unlinkable pseudonyms, and proof of enrolment uniqueness (per-document at Tier 1; per-person only within a governed issuance domain, §10.7). Onboarding is tiered, beginning with a free, self-sovereign tier in which the holder reads their own passport chip with no issuer involved, and rising through issuer-verified and in-person tiers. The aim is to consolidate BSV's identity primitives into a single standard and raise them to national-scale, regulated use.

Two deliverables follow: (1) a new BRC specifying the binding layer normatively, and (2) an eIDAS interoperability profile defining a three-stage maturity path (interop bridge, Qualified attestation via a qualified trust service provider, and a notified eID scheme) aligned to the EU Digital Identity Wallet timeline.

### 2. Motivation and the eIDAS window

Centralised identity stores concentrate sensitive data that cannot be made private again after a breach. Paper and PDF credentials are forgeable and slow to verify. Reusing identifiers also lets services correlate a person's activity.

KYC typically requires a user to submit a full identity document to each counterparty. Each retained copy adds exposure for the user and a data-protection obligation for the service.

A UTXO blockchain can record identity-state changes. SPV verifies transaction inclusion against the header chain; authenticated current-state evidence and the finality and availability assumptions in §7.6 and §20.6 remain necessary. BSV supplies the proposed anchoring and control integration. Its transaction fees alone do not establish the cost or speed of identity verification (§13.8). Public anchors do not prove truthful registration or complete admission enforcement: F.5's baseline names an accountable controller. Block time provides approximate ordering, not a legally qualified electronic timestamp. `did:bsv` supplies the identifier layer.

eIDAS 2.0 (Regulation (EU) 2024/1183) requires every EU member state to make at least one government-backed EU Digital Identity Wallet available: the first implementing regulations were published on 4 December 2024, and the regulation's 24-month clock places national wallet availability at late December 2026. Private relying parties that must use strong user authentication by law or contract (transport, energy, banking, financial services, health, telecommunications and other listed sectors) have to accept the wallet no later than 36 months after the implementing acts entered into force on 24 December 2024, which is 24 December 2027. They must do so only when the user asks, and micro and small enterprises are exempt (Art. 5f(2)). Very large online platforms have a separate acceptance duty on user request (Art. 5f(3)).

In practice readiness is lagging. ENISA's draft candidate certification scheme for the wallets was still at v0.4.614 when its public review closed in April 2026, so the EU-wide certification scheme had not been adopted, and several national wallets are slipping into 2027. That leaves additional time for a standards-aligned entrant. The Architecture and Reference Framework is maintained on a structured, iterative release cycle. v3.0.0 (23 July 2026) added relying-party services, Lists of Trusted Entities (ETSI TS 119 602) alongside Trusted Lists, and a functional conformance framework, and it aligned the ARF with the July 2026 amending implementing regulations (§19.1). A BSV identity layer that is standards-aligned can interoperate with this infrastructure rather than compete with it.

The specific gap this work targets is unlinkability. The EUDI mainstream selective-disclosure formats (SD-JWT VC, mdoc) are linkable across colluding verifiers. The ARF has now taken up zero-knowledge proof as a first-class topic (high-level requirements for ZKP and for pseudonyms sit in its Annex 2, Topics 53 and 11 in v3.0.0; ETSI TR 119 476 surveys the candidate schemes), but support is explicitly expected only *after* the December 2026 launch, over credentials already issued in the linkable baseline formats. The launch formats remain linkable. This proposal targets **unlinkable presentation without issuer interaction, after the Phase-1 release gate**, the pattern in §10, delivered by the toolbox in §13. The advantage is realised on the BSV-native and zero-knowledge path; presentations made in the EU-baseline formats inherit those formats' linkability, exactly as the EU baseline does until its own ZKP track is deployed (§19.4).

### 3. Scope, terminology, and conformance

**In scope.** The binding layer (identifier, keys, credentials, presentation); the private-verifiable-unlinkable KYC pattern; the KYC tier and level-of-assurance model; the zero-knowledge toolbox; and the eIDAS interoperability profile.

**Out of scope.** Defining a new blockchain or a new DID method; this adopts `did:bsv`. Specifying a consumer wallet product. Legal-person and organisational identity is deferred to a later profile (mirroring the EU's separate business wallet); delegation (§§9.4, 15.5) is the only organisational touchpoint in this version. When that profile is developed, organisational identity SHOULD anchor on ISO 17442 Legal Entity Identifiers (LEI) in their verifiable form (GLEIF vLEI).

**Conformance.** Normative sections use RFC 2119 / RFC 8174 keywords. The specification is modular: the core (identifier, keys, identity model, the KYC pattern, and presentation, §§7-14) can be adopted independently of the zero-knowledge toolbox (§13) and the eIDAS profile (Part IV), which are separable companion profiles. A conforming implementation declares which parts it implements; partial adoption of the core is valid.

**Terminology (selected).**

- *Holder / Subject*: the person controlling the identity and its keys.
- *Issuer*: a party asserting claims about a subject (Tier 2/3). At Tier 1 there is no third-party issuer: the credential is self-issued by the wallet, with the issuing state's document PKI (via passive authentication) as the verifiability anchor (§11.3).
- *Relying party (RP) / Verifier*: a party requesting proof.
- *qTSP*: qualified trust service provider (eIDAS).
- *Credential*: a W3C Verifiable Credential; an *attestation* is a credential.
- *Presentation secret `s`*: a uniform BLS12-381 scalar, wallet-generated, genuinely secret and never disclosed; the source of scoped pseudonyms and holder binding (§8.4, §10).
- *Personhood nullifier `n` (uniKey)*: a deterministic, one-way function of a person's passport identity (Tier 1); the basis for document-anchored uniqueness: precisely, at most one active enrolment per supported document (§10.7, §12). It is **not** secret (anyone who has read the passport chip can recompute it), so it is used exactly once, at enrolment, to derive the registry uniqueness tag; no `n`-derived value ever appears in a presentation, and pseudonyms are never derivable from it (§8.4, §10.7).
- *Personhood commitment*: the hidden `s` and `n` messages a BBS credential carries (§11.1, G.2).
- *Scoped pseudonym*: `pid = PRF(s, RP_scope)`; stable per RP, unlinkable across RPs (§10).
- *Selective disclosure*: revealing chosen fields only.
- *Predicate proof*: proving a statement about an attribute (e.g. age ≥ 18) without revealing the attribute.
- *Tier*: an onboarding assurance level (§12).
- *LoA*: eIDAS level of assurance: Low, Substantial, or High.
- *Passive authentication*: ICAO 9303 verification that a passport chip's data is genuine and unmodified, via the issuing state's signing PKI.

The document uses four independent classifications:

| Term | Classifies | Defined in |
|---|---|---|
| Tier 0-3 | Onboarding assurance | §12 |
| Layer A-D | Zero-knowledge and disclosure capabilities | §13 |
| Stage 1-3 | eIDAS interoperability and recognition | §§16-18 |
| Phase 0-3 | Implementation roadmap | §23 |

The phases inside §10.10 describe the CDD workflow, not the implementation roadmap.

### 4. Design goals and principles

- **P1, private by default.** A holder MUST be able to satisfy an RP's requirement without revealing any attribute beyond what that requirement entails.
- **P2, verifiable.** Every claim an RP relies on MUST be cryptographically verifiable and anchored to a trust source (issuer signature, document PKI, or DID status).
- **P3, unlinkable across contexts.** Distinct RPs MUST receive uncorrelated identifiers; correlation MUST remain infeasible even if RPs collude.
- **P4, deliberate uniqueness.** Uniqueness MUST state its registry/issuance domain, freshness and lifecycle limits. Tier 1 offers one active registration per supported document, subject to registry integrity and supported AA freshness. Tier 2/3 proofing alone does not establish per-person uniqueness across documents or issuers; that requires a governed issuance domain (§10.7). Fresh-secret resets can evade account bans. No person-derived value is exposed at presentation.
- **P5, free, self-sovereign onboarding.** A usable assurance tier MUST be reachable with no issuer dependency (self-read document, Tier 1); higher assurance adds accountable attestations.
- **P6, additive assurance.** Assurance accrues over the same identity and `s`/`n` binding. A higher tier adds an issuer credential over the same `s`, `n` and holder binding, linked to the current credential (G.R2), without changing `pid`; changing the registry's own record goes through the authorized registry transition (§12, C.4, G.2).
- **P7, non-custodial and recoverable.** Holders control their keys by default; recovery MUST NOT require surrendering custody to a trusted third party.
- **P8, current and revocable.** Credential and key status MUST be verifiable, and status checks SHOULD NOT reveal the holder's activity to the issuer.
- **P9, standards-aligned.** The layer MUST map to W3C VC/DID, support OpenID4VC/SIOP presentation, and profile cleanly onto eIDAS/ARF, ISO/IEC 18013-5, and SD-JWT.
- **P10, reuse over reinvention.** The layer MUST build on existing BSV primitives (`did:bsv`, BRC-42/43/52/53/100/103) rather than introduce a new mechanism wherever an established one already serves.
- **P11, SPV-verifiable and scalable.** Verification paths MUST be SPV-compatible and MUST NOT require a trusted full-index intermediary as the only option.
- **P12, consent and data minimisation.** Disclosures MUST be consented; on-chain data MUST be limited to commitments and hashes, never plaintext PII, to stay compatible with data-protection erasure expectations.

---

## Part II: Existing standards and architecture

### 5. Building blocks: the two BSV identity stacks

BSV already carries most of the machinery an identity system needs, but it has grown as two largely separate stacks that were never designed to interlock. The proposal connects their key, credential, and presentation interfaces.

#### 5.1 The wallet / attestation stack

This stack grew out of the BRC process around a non-custodial wallet.

- **Keys.** BRC-42 (the BSV Key Derivation Scheme, "type-42") derives per-protocol, per-counterparty keys from a root secret; BRC-43 fixes the security levels, protocol IDs, key IDs, and counterparties so derivation paths are well-defined and addressable. Every transaction output and identity proof rides on this.
- **Wallet interface.** BRC-100 is a vendor-neutral wallet-to-application API spanning action (transaction) management, key management, identity and certificate handling, and output management. It is what lets an application talk to any conforming wallet: extension, server, or library.
- **Authentication and presentation.** BRC-103 is a peer-to-peer mutual authentication and certificate-exchange protocol built on nonce challenges, BRC-42 derivation, and the BRC-100 signature mechanisms (DER-encoded ECDSA over secp256k1; BRC-103 itself is signature-scheme-agnostic and delegates to the wallet interface). It supports selective field disclosure through per-field keyrings, on-chain (UTXO outpoint) revocation, and interchangeable transports: HTTP (specified by BRC-104, which defines the `.well-known/auth` endpoint and `x-bsv-auth` header transport for BRC-103 messages), NFC, or WebSocket.
- **Credentials.** BRC-52 defines privacy-centric identity certificates with selective revelation and UTXO-based revocation: fields are individually encrypted (BRC-2) and signed (BRC-3), and disclosed to a verifier through a keyring that is not itself part of the signature. BRC-53 added the request, creation, and revelation methods over the BRC-1 messaging layer; it is now historical as an application-to-wallet method set; current wallet certificate behaviour is specified by BRC-100 (`acquireCertificate`, `listCertificates`, `proveCertificate`, `relinquishCertificate`) with BRC-52 defining the certificate structure. This document cites BRC-52/53 for the certificate and keyring model and BRC-100 for the live interface.
- **Compliance extension.** BRC-108 binds BRC-52/53 certificates to tokens (extending the BRC-107 Mandala token) to enforce KYC/AML and identity-gated asset rules with SPV-friendly proofs, evidence that the certificate model already reaches into regulated use.

#### 5.2 The VC / DID stack

This stack grew out of W3C self-sovereign-identity practice and was instantiated on BSV by TNG Identity.

- **Identifier.** `did:bsv` is a UTXO-friendly DID method registered in the W3C DID extensions registry, a discovery registry that the W3C explicitly does not operate as an endorsement. Its method specification and reference resolver are currently authored and operated by a single vendor (TNG / Teranode Group), a centralisation dependency deeper than the indexer question and addressed by the multi-vendor resolution requirement in §7.6. The method records DID creation, key rotation, status update, and revocation as immutable, timestamped transaction chains; uses the signatures already present in those transactions for authorisation; and supports multi-party control, for example a 1-of-2 multisig under which either the DID controller or the subject can revoke.

  A DID manager coordinates subject and controller signatures, and status checks are performed independently of the issuer and manager, so verifying a DID's status does not reveal the verifier's activity to the issuer.
- **Resolution.** A universal resolver validates a DID, loads its transaction history, reconstructs the current DID Document, caches it, and returns a W3C-compliant resolution result. The reference resolver loads history via WhatsOnChain; for a standards proposal this is the centralisation and latency point to address, so a Teranode/overlay-native resolution path is specified as the normative option, with WhatsOnChain as one permissible driver (§7).
- **Credentials and exchange.** W3C Verifiable Credentials and Presentations, served by an Issuer API, a Verifier API (including SIOP), a holder wallet, and an OAuth2/OIDC SSO bridge into Web2 stacks.

#### 5.3 External standards the layer must meet

The W3C VC and DID data models; SD-JWT VC and ISO/IEC 18013-5 (mdoc) as the selective-disclosure credential encodings used by EUDI, now binding through ETSI TS 119 472-1 V1.2.1 (§19.1); OpenID4VCI and OpenID4VP under HAIP, with SIOP, as the issuance and presentation protocols, and ISO/IEC 18013-7 Annex C for mdoc over a browser API (§19.2); and eIDAS 2.0 with its Architecture and Reference Framework (PID, QEAA, Trusted Lists and Lists of Trusted Entities, and the Low/Substantial/High levels of assurance). The implementing acts this profile tracks are CIRs 2024/2977-2982 (2977, 2979, 2980 and 2982 as amended by CIR 2026/1731), relying-party registration under CIR 2025/848 as amended by CIR 2026/1730 (both amending acts in force since 11 August 2026), and Commission Recommendation (EU) 2026/1035 on age verification. The EU AML Regulation (EU) 2024/1624 (AMLR) applies from 10 July 2027. Remote identity proofing for the accountable tiers follows **ETSI TS 119 461 v2.1.1 (2025-02)** (with the companion survey **ETSI TR 119 460**), the reference standard bound by **Commission Implementing Regulation (EU) 2026/798** (7 April 2026) for remote onboarding of EUDI Wallet users, with levels of assurance per Implementing Regulation (EU) 2015/1502 (§12, §18).

Biometric proofing additionally engages the **EU AI Act (Regulation (EU) 2024/1689)**, classified in §15.2. For assurance crosswalk and global (non-EU) alignment, the following are reference points mapped where relevant rather than dependencies: NIST SP 800-63-4 (the IAL/AAL/FAL model, §12), ICAO Digital Travel Credentials (the digital form of the eMRTD, §12), ISO/IEC 24760 (identity-management framework and vocabulary), and FIDO2/WebAuthn/CTAP (phishing-resistant authenticators, §8.8). Legal-person identity anchors on ISO 17442 LEI / GLEIF vLEI in future work (§3, §23).

#### 5.4 BAP as prior art

The Bitcoin Attestation Protocol pioneered, on BSV, several ideas this layer carries forward: multiple unlinkable identities per person, attestation chains of trust, signing-key rotation decoupled from the funding source, consent grants and revocation, delegation of a completed KYC between identities, and the uniKey, a deterministic personhood anchor derived from NFC passport attributes (the inspiration for the personhood nullifier `n`, §8.4). BAP is treated purely as inspiration; it informed this model but is not part of the standard, and no backwards compatibility with its on-chain AIP-signed attestation format is provided. The ideas it pioneered are re-expressed natively as W3C Verifiable Credentials bound to `did:bsv`, with no `did:bap` migration path in the normative core.

#### 5.5 External private-credential infrastructure

Privado ID, built on iden3, documents credential-query proofs and off-chain and on-chain verification. Its wallet API supports private profiles as well as a reusable general profile. iden3's Reverse Hash Service publishes tree data for constructing status proofs. These are existing building blocks, not inventions of this proposal. The BSV profile adds the integration requirements in §§7-14 and the optional CDD workflow in C.6; §22 compares their scope and evidence. [Privado introduction](https://docs.privado.id/docs/introduction/), [profiles](https://docs.privado.id/docs/category/profile/), [RHS](https://docs.iden3.io/services/rhs/).

The privacy layer itself uses the BLS12-381/BBS suite that the Mandala stablecoin proposal specifies for its Phase 2 credential layer, so one wallet can hold and prove both families of credentials under the same primitives (Appendix G). Production reuse of external components remains a component-level decision: the [reuse decision record](docs/adr/0001-private-credential-reuse.md) tracks compatibility, licensing and assurance evidence without changing this specification.

### 6. The unification thesis and layered architecture

The two stacks of §5 solve adjacent halves of the same problem and do not currently interlock. The wallet/attestation stack has excellent keys, authenticated sessions, and selective-disclosure certificates, but no resolvable, standards-registered identifier and no native bridge to the VC and eIDAS world. The VC/DID stack has a registered identifier (`did:bsv`), W3C credentials, and OIDC/SIOP reach, but treats the wallet as an issuance and holding endpoint rather than exploiting BRC-42 derivation, BRC-103 mutual authentication, or keyring selective disclosure, and it inherits SD-JWT's cross-verifier linkability. Neither stack, on its own, delivers KYC that is at once private, verifiable, and unlinkable.

The proposal is a single binding layer, the new BRC, that sits over both stacks and composes them into one coherent system: `did:bsv` as the resolvable identity; BRC-42/43 keys and BRC-103 sessions beneath it; W3C Verifiable Credentials as the canonical credential, with BRC-52/53 keyrings as an optional BSV-native selective-disclosure profile; and a zero-knowledge toolbox that turns selective disclosure into unlinkable, predicate-bearing, uniqueness-aware presentation. The presentation edge speaks both BRC-103 and OpenID4VP/SIOP, so the same identity serves a BSV-native application and an eIDAS relying party without re-issuance.

The architecture is a stack (Figure 1). At the base, the BSV ledger (UTXO, SPV, and overlay/Teranode services) is the data registry, and type-42 key derivation (BRC-42/43) the cryptographic substrate. Above it sit the two native stacks of §5 as parallel pillars. The binding layer spans both pillars: it is where the personhood commitment, scoped pseudonyms, KYC tiers, and zero-knowledge proofs live (§§9-13). The presentation edge exposes the binding layer over BRC-103 and OpenID4VP/SIOP. At the top, the eIDAS interoperability profile (Part IV) maps the whole system onto PID, QEAA, and Trusted Lists.

![Figure 1 - Layered architecture](diagrams/figure-1-architecture.svg)

*Figure 1. Layered architecture of the unified BSV identity system: the BSV ledger and type-42 derivation as foundation, the two native stacks of §5 as parallel pillars, the new binding layer spanning both, the dual-protocol presentation edge, and the eIDAS profile on top.*

---

## Part III: Normative core (the proposed BRC)

### 7. Identifier layer (`did:bsv`): *Normative*

This profile adopts `did:bsv` as the canonical identifier and does not redefine it; the method's identifier syntax and on-chain operations follow the registered `did:bsv` method specification. This section pins down how the binding layer uses the method and the additional requirements it places on control, status, and resolution.

**7.1 Adoption.** A subject's root identity MUST be a `did:bsv` DID. Control keys follow §8.2; independent presentation-device keys follow §8.3 and B.2. The root DID is a control/recovery anchor and stays hidden at presentation. Interoperability with other DID methods or national schemes operates through accepted credential formats and trust bridges (§19.3), not an assumption that a foreign ecosystem resolves `did:bsv`. A bridge issuer or cross-certification is needed where that ecosystem does not accept the source trust framework.

**7.2 Operations.** DID creation, key rotation, controller changes, and deactivation MUST be recorded as `did:bsv` transaction-chain operations. Because each operation spends the prior state, the chain is a unique, ordered, double-spend-protected, block-timestamped history of the identity, from which the current DID Document is deterministically reconstructed. Block timestamps give approximate ordering, not a qualified electronic timestamp (§7.6).

**7.3 Control model.** Each DID has a controller and a subject. This profile MUST support subject self-revocation via the method's 1-of-2 arrangement, under which either the controller or the subject can unilaterally **deactivate**; a DID Document **update** (including key rotation) requires both signatures (B.3). Where the controller is uncooperative, the subject's escape hatch is unilateral deactivation followed by creation of a successor DID and credential re-binding (§11.3), a heavier operation than rotation that provides the independent recovery path required by P7.

Control of the DID is independent of assurance tier: self-control (the subject is its own controller) is the default at every tier, including Tier 3. A deployment MAY name a distinct controller as an operational choice, but the subject MUST retain an independent ability to deactivate and, through the successor-DID escape hatch above, to re-establish control under keys it solely holds (P7), since a co-signed (2-of-2) update cannot be compelled from an uncooperative controller.

**7.4 Key rotation and continuity.** Signing keys MUST be rotatable without changing the DID. Superseded keys remain in the on-chain history with their validity window, so signatures made while a key was current stay verifiable after rotation. Rotation MUST preserve identity continuity: credentials bound to the DID remain valid, and, because scoped pseudonyms derive from the presentation secret `s` rather than from any signing key (§8.4, §10), a holder's relationships with relying parties survive key rotation and recovery unchanged.

**7.5 Status and revocation.** Resolution MUST return the current DID Document together with status (active / deactivated). Revocation is a deactivation operation recorded on-chain. Status determination MUST be performable by a verifier independently, without contacting the issuer or a DID manager, so that checking a DID's status does not disclose the verifier's activity (P8).

**7.6 Resolution.** A resolver MUST reconstruct the DID Document from the on-chain operation chain and MUST verify that chain under SPV. SPV establishes a transaction's inclusion under the header chain; it does not by itself establish that no later transaction has spent the current state, that the supplied operation history is complete, or a legally qualified time.

A resolver MUST therefore also obtain an authenticated current-state (unspent chain-tip) proof (B.5), rest on a stated data-availability assumption for discovering any later spend, and treat block time as approximate ordering evidence, not a qualified electronic timestamp; where legally qualified time is required, a qualified electronic timestamp or other accountable time source is needed.

The normative resolution path MUST be available over BSV-native infrastructure (overlay services / Teranode), so that resolution does not depend on a single third-party indexer. A public indexer such as WhatsOnChain MAY be used as a resolution driver but MUST NOT be the sole trust or availability dependency. Resolution results SHOULD be cacheable, with resolution metadata expressing freshness and the block height at which status was determined.

**7.7 The root DID is not a presentation identifier.** The root `did:bsv` is the control and recovery anchor. It MUST NOT be presented to relying parties for routine interactions; relying parties receive per-RP pairwise identifiers (§9) instead. Keeping the root identity out of routine presentations is required for unlinkability (§10).

### 8. Key management and signing: *Normative*

**8.1 Primitives.** All **chain-layer and BRC-103 authentication** keys are secp256k1 and their signatures are DER-encoded ECDSA: Bitcoin transaction signatures (DID operations, on-chain anchors) and the BRC-103 authentication handshake alike; BRC-103 delegates signing to the BRC-100 `createSignature`/`verifySignature` mechanisms, whose documented output is DER-encoded ECDSA.

This secp256k1 rule governs the chain and authentication layers only; it is **not** a claim that every key in the system is secp256k1.

Distinct suites, each with its own versioning and migration rules, apply elsewhere: (1) BSV transaction and `did:bsv` control keys; (2) BRC-42/BRC-103 application keys, both secp256k1/ECDSA as above; (3) credential securing keys, ES256K where the key is secp256k1, or a standardized boundary cryptosuite otherwise (§11.3); (4) the credential and proof suite of Appendix G: BLS12-381 with BBS signatures, Sigma-protocol proofs, pairing-based accumulators and hash-to-curve, including the BLS12-381 G1 device-authorization keys of §8.7, with a SNARK only for Tier-1 enrolment (F.2); (5) EU-boundary and authenticator algorithms, P-256 FIDO authenticators (§8.8), and the mdoc/HAIP algorithm profiles of the consuming ecosystem (§5.3, §19); (6) the hybrid key-agreement suite of §8.12. Implementations MUST pass the conformance test vectors (§21).

**8.2 Derivation and authentication identities.** BRC-42/43 MUST be used for chain and application operations within their declared wallet key context. BRC-42 child keys do **not** by themselves hide a common master public key from counterparties. Routine presentations MUST use an isolated per-device, per-RP BRC-100 wallet context whose `identityKey` is the relationship key `Q_RP`, never the root/control key or the public device-authorization key. The context MUST expose only its own identity and descendants; it MUST NOT release parent keys, root-linked certificates, or linkage proofs. BRC-103 messages, certificate requests, HTTP headers, and errors are all covered by this rule. The ZK statement binds this relationship key to a currently authorized device (§10.3(g)); it does not disclose that device's public key.

For the baseline software profile, each device generates an independent random 256-bit derivation seed `z_device`. Derive `k_RP` by HMAC-SHA-256 keyed by `z_device`, over `LP("bsv-rp-auth-v1") || LP(scope_RP) || uint32be(counter)`, starting at counter zero and taking the first big-endian integer in `[1, order(secp256k1)-1]`; `Q_RP = k_RP * G`. `LP(x)` is a four-byte big-endian byte length followed by the bytes; the label is UTF-8 and `scope_RP` is the canonical byte encoding of §14.2. The seed and this local derivation MUST NOT be exposed through BRC-42 counterparty APIs. BRC-42/43 operations for the session then use `k_RP` as their context master. Device changes may change `Q_RP`; account continuity rests on `pid`, not on a shared authentication key. These derivations require conformance vectors before release (§21).

**8.3 Hierarchy and control separation.** A holder controls a non-custodial recovery root secret. It derives the DID subject/controller keys and the presentation secret `s` under distinct domains. Routine presenting devices MUST NOT receive that recovery root or either DID control private key: they receive `s`, credential witnesses, and independent device secrets under §8.9. Device-authorization keys and the `z_device` seeds of §8.2 MUST be independently generated, not reconstructible from shared `s` or another device's secret. Control/recovery operations run in a separate holder-controlled context, with authorization distinct from routine presentation approval. No single external party may hold the recovery root. A device that also holds control authority is explicitly a controller device; compromising it is outside the device-only revocation guarantee (§8.10).

**8.4 The personhood commitment: two values, not one.** Personhood rests on two distinct values, both domain-separated from signing keys and both committed in the holder's credential (§11.1):

- the *presentation secret* `s`, a uniform BLS12-381 scalar (G.3) derived from the holder's root secret under a dedicated domain separator (§8.3), so it is reproduced by the same root-secret backup that protects the signing keys (§8.6) and need not be escrowed separately; it is never disclosed, and serves as the PRF input for scoped pseudonyms (§10) and holder binding (§11.6). It is recovered through the §8.6 backup, never by re-reading a document, and because it is independent of any individual signing key, pseudonyms are stable across key rotation and recovery (§7.4).
- the *personhood nullifier* `n` (the uniKey), a deterministic, one-way function of the holder's passport identity attributes at Tier 1: the document number, the MRZ fields, and the hash of the chip's Document Security Object (SOD). The SOD hash is included because it is high-entropy and readable only from the chip, so computing `n` requires having *read* the chip, not merely photographed the photo page, while contributing no biometric input: the DG2 facial-image hash is excluded, because deriving a uniqueness identifier from a facial image is special-category biometric processing (GDPR Art. 9) and adds no uniqueness beyond the document fields (§15.3). `n` anchors document-level uniqueness (§10.7), at most one active enrolment per document, not provably one per natural person (§12), and the same passport always yields the same `n`, even from a fresh wallet. `n` is **not** a secret (anyone who has read the passport chip can recompute it), so `n`-derived values MUST NOT appear in any presentation: `n` is used exactly once, at enrolment, to derive the registry uniqueness tag (§10.7), and scoped pseudonyms MUST NOT be derivable from `n`.

Conflating the two, using a passport-derived value as the presentation secret, would let anyone who has read the holder's passport recompute their pseudonyms and forge holder binding; the separation is therefore mandatory.

**8.5 Custody.** The default custody model is non-custodial. Custodial deployments MAY exist for specific markets but MUST be declared to the relying party as a property of the credential, since they change the trust model, and MUST NOT be the only option offered for a given assurance tier. Declaration is a weak control on its own: convenience pressure drives real deployments toward custody, and a custodial wallet can correlate a holder across relying parties internally, defeating the §10 unlinkability guarantee even when the on-the-wire identifiers remain pairwise. A custodial deployment MUST therefore additionally disclose that the custodian can correlate the holder's pseudonyms, and the non-custodial option MUST remain the default and stay available at every tier.

**8.6 Recovery.** Implementations MUST support at least one non-custodial recovery mechanism, such as M-of-N holder-selected recovery shares or a holder-controlled offline backup. Recovery of `s` preserves pseudonyms. Controller-authorized recovery MUST install fresh device keys by DID update; if a distinct controller refuses to cooperate, the successor-DID path in §7.3 applies. Recovery MUST NOT allow one external party to assume control. Shares MUST be reconstructed only on a holder-controlled device, never at a coordinator. The selected §8.11 custody profile MUST state whether secrets enter application memory; software reconstruction MUST NOT be described as secure-element reconstruction. The recovery root is erased from a routine device after provisioning, subject to that profile's actual memory and backup guarantees.

**8.7 Signing in use.** Presentation transport signatures MUST use the isolated relationship wallet context (§8.2). Each presentation additionally requires a fresh, hidden proof of knowledge of a currently authorized device-authorization secret, bound to the session (§10.3(g), G.R6). That secret `d` is a BLS12-381 scalar whose public key `D = d·g1` the controller lists in the DID Document next to the device's secp256k1 key, so each device holds two keys: secp256k1 for the BRC-100/BRC-103 ecosystem and BLS12-381 for hidden authorization. DID control keys authorize on-chain operations and MUST NOT be used for routine presentation. Because `d` is a witness of every presentation proof, it is materialized in prover memory; hardware wrapping at rest SHOULD be used where supported, with the actual custody boundary declared (§8.11).

**8.8 Authenticator binding (optional).** A wallet MAY require FIDO2/WebAuthn user verification before unlocking presentation secrets or approving control operations. This gates local access; it does not imply that secp256k1, BLS12-381 or HMAC operations, or ZK proving, run inside the authenticator. A P-256 passkey cannot directly substitute for a secp256k1 BRC signature. A deployment MUST assess its complete authenticator and recovery configuration before making an AAL claim; use of a passkey alone does not establish AAL3 or EUDI certification (§8.11).

**8.9 Multi-device.** Devices share the same `s` to preserve `pid`, but MUST have independent device-authorization private keys and independent `z_device` seeds (§8.2). Provisioning transfers only `s` and necessary credential witnesses through an authenticated channel, encrypted under §8.12 and approved by the holder's control context. It MUST NOT distribute the recovery root or DID control keys. The controller authorizes each new device key in the DID Document, and the DID-state updater issues the device credential only after that authorization (G.R6); a presenting device cannot authorize itself or another device.

Removing a device changes the authenticated DID/device state (§10.6) and invalidates its future presentation authorization after the verifier's stated freshness window, even if it retains `s` and old witnesses. The removed device may still derive `pid`s from retained `s`; removing that correlation capability requires `s`-migration.

A designated proving device is an alternative: client devices request presentations from it without receiving `s`, and the proving device must check the requesting client's current authorization. All transfer and proving boundaries MUST match §8.11.

**8.10 Compromise and `s`-migration.** Device-only compromise means disclosure or unauthorized use of a presenting device's secrets while control/recovery keys remain secure. Remove that device's authorization in the DID Document and its serial from the device allowlist (§10.6, G.R5); possession of `s` alone MUST NOT authorize a new presentation, device enrolment, registry replacement, or handover. Disclosure of `s` still permits correlation of that secret's past and future pseudonyms. Exposure of the recovery root or control keys is a broader compromise; DID rotation cannot make an attacker forget `s`, and recovery also depends on the document or accountable proofing path below.

- On suspected exposure of `s`, the holder generates a fresh recovery root and `s′`, obtains a replacement credential under the **same** tag through Appendix F, and MAY request account handover at an RP. Handover is an explicit operation accepted atomically by that RP, not an automatic account-reset or ban-transfer guarantee (§10.7).

*Handover proof.* A **pid-handover proof** MUST prove all of the following in one bound statement:

- (a) the old credential carries the `s` deriving the RP's stored `pid`;
- (b) the new credential carries `s′` deriving `pid′`;
- (c) both credentials carry the same hidden `n`, which is not the sentinel of G.2, and therefore the same document tag;
- (d) an authenticated, finalized registry transition receipt (G.R7) names those **exact** old and new credential serials, under an authorized `Replace` or accountable `EvictAndInstall` transition, and is bound to the finalized registry checkpoint;
- (e) the new credential is currently active and its DID and actual presenting device are authorized under §10.3(g);
- (f) the proof binds the RP scope, stored old `pid`, proposed `pid′`, destination relationship key, receipt epoch and the RP's fresh single-use challenge.

*Hidden values.* The tag, `n`, credentials, serials, receipt identifier and device key remain hidden.

*Rejection rules.* Membership of an unrelated new credential, or equality of document tags without an authorized transition, MUST be rejected.

*Deployment prerequisites.* A deployment MUST define the receipt credential encoding (G.R7), status/finality checks and conformance vectors before enabling handover. Receipts come only from the enrolment registry, so a holder with Tier-2/3 issuer credentials but no registry credential has no `s`-migration with account continuity and relies on each RP's recovery policy.

*Account update.* The RP MUST reject replay, a mismatched old account, and an already-occupied destination `pid`, and update its account mapping atomically. This baseline supports one replacement edge; skipped migrations require an explicitly verified contiguous transition chain, never an arbitrary membership shortcut.

- Self-service replacement or de-registration MUST require both current control authorization (separate from device presentation authority) and fresh remote-verifiable **Active Authentication** under F.2(b). A wallet-supplied Chip Authentication transcript is insufficient: the wallet knows its session keys and can simulate it. Documents without supported AA require accountable Tier-2/3 re-proofing for replacement or de-registration; ordinary CA may be used by that accountable reader but does not become attester-free remote evidence. An accountable eviction receipt alone does not give its winner access to the evicted party's accounts: handover additionally requires knowledge of the old `s`. Lost old secrets require each RP's separate recovery policy. Root/control compromise can still permit DID deactivation or a denial of service; the registry's AA gate is not a guarantee against those operations.
- **Threshold proving is experimental.** A deployment MAY research computation of presentations from secret shares, but MUST NOT claim that ordinary threshold backup supplies threshold proving or eliminates secret exposure. A production claim requires a concrete malicious-secure protocol covering witness generation, device authorization, PRF evaluation, proving, recovery, provider collusion, and abort/availability behaviour, plus an independent audit.

**8.11 Implementable custody profiles.** A deployment MUST declare one of these profiles and the operations performed inside each boundary:

- *Software with hardware wrapping (baseline).* `s`, device seeds, secp256k1 and BLS12-381 private keys, and ZK witnesses are encrypted at rest using available OS/hardware protections and are materialized in application memory during authorized use. Local user verification gates unwrapping. This profile supports ordinary phones, but malware active during use can extract secrets; it MUST NOT claim non-exportable in-hardware proving or control-key custody. Control/recovery secrets remain in a separate holder-controlled context (§8.3).
- *Hardware execution (capability-gated).* A deployment names its device/API and demonstrates every claimed in-boundary operation, including derivation, signing, witness generation and provisioning. Unsupported operations fall back only with an explicit software-profile declaration. Hardware-wrapped software secrets do not qualify as hardware execution. Apple's documented Secure Enclave key API supports P-256 and does not import pre-existing private keys; it does not provide a general secp256k1/BLS12-381/prover boundary ([Apple key-protection documentation](https://developer.apple.com/documentation/security/protecting-keys-with-the-secure-enclave)). The device-authorization secret is a presentation witness (§8.7), so a hardware-held device-authorization key requires a profile that demonstrates in-boundary BLS12-381 proving.
- *Threshold proving (experimental).* Subject to §8.10; no shipping or certification claim until its protocol and audit gates pass.

A hardware signer holding only a control key can protect that operation without upgrading software presentation custody. Backup, import/export, device replacement, memory exposure, and certification claims MUST be stated separately for control keys, device keys and `s`.

**8.12 Key agreement and encryption.** Encryption is where a future quantum computer does damage today: ciphertext recorded now can be decrypted once discrete logarithms can be computed, whereas a signature forged later cannot reach back in time. Each path the table below marks *Hybrid* MUST derive its key from **hybrid key agreement**: the path's classical elliptic-curve Diffie-Hellman (secp256k1 on BSV-native paths) together with **ML-KEM-768** (FIPS 203). The following rules apply to every hybrid path.

- *Combiner.* The derived key MUST bind both shared secrets, the sender's ECDH public key (ephemeral or static), the recipient's ECDH public key, the recipient's ML-KEM encapsulation key, the ML-KEM ciphertext, and a label naming the suite and the path. The ciphertext is bound even though ML-KEM already binds it internally, so the rule does not depend on that property. BRC-2 keeps its static-static ECDH leg; the ML-KEM leg is fresh per message, or one encapsulation per keyring, since a ciphertext is about 1 KB. IETF defines hybrids for X25519 (the X-Wing draft) and for TLS (RFC 10024), and the CFRG hybrid-KEM draft gives a group-generic framework, but no instance exists for secp256k1. The combiner and its encoding are therefore open (G.7) and MUST be pinned with vectors before a path claims this requirement.
- *Key scope.* ML-KEM keys follow the relationship isolation of §8.2. Each relationship context uses its own ML-KEM key pair, derived from `z_device` and `scope_RP` under its own domain, never the root DID's key or another context's. A reused encapsulation key would correlate relationships.
- *Authentication.* An ML-KEM encapsulation key is authenticated by the same signature that authenticates its ECDH partner key; a classical signature suffices against an attacker who only records traffic. Every artefact that names a recipient key names both keys.
- *Downgrade and retention.* The suite label enters the key derivation and the AEAD's associated data. Once a party has published a hybrid key for a path under the pinned suite, a sender MUST NOT fall back to classical-only encryption to that party; a key published before the suite is pinned carries no such commitment and is not used for hybrid encryption. A party that archives encrypted data (a company, custodian or escrow) keeps the matching decapsulation keys for as long as that data must stay readable, which for CDD shares is the retention period of §10.10. A holder's per-relationship keys are device-local, like `Q_RP` (§8.2): data encrypted to them is delivered, not archived, and a restored wallet derives fresh keys and asks for anything it still needs to be sent again.
- *Transition.* Until the combiner and the per-relationship key derivation, and for paths under the BRC-2 row (keyrings and BRC-103 payloads) the BRC-2 extension, are pinned, a path marked Hybrid MAY use classical encryption, and the deployment MUST declare that path as not post-quantum. CDD custody is the exception: it is not enabled until the combiner and the derivation are pinned (C.6). No other phase gate requires a construction that does not yet exist (§23).

Content keys for hybrid and symmetric paths are 256-bit AEAD keys. Data encrypted before a path adopts this rule stays exposed to a later quantum attacker.

| Path | Today | Requirement |
|---|---|---|
| BRC-2 field encryption and BRC-52/53 keyrings (§5.1, C.2) | secp256k1 ECDH, static-static | Hybrid. Recipients need an ML-KEM-768 key in their BRC-100 relationship context, which BRC-2 and BRC-100 do not carry, so this needs a new BRC (G.7). |
| BRC-103 over NFC, WebSocket or other transports without TLS (§14.4) | no channel encryption | Personal data on such a transport MUST be payload-encrypted under the BRC-2 row; the transport adds no confidentiality. |
| Device provisioning and designated-proving-device channels (§8.9) | not specified | Hybrid, with ML-KEM keys generated per pairing. |
| Recovery backup and share delivery (§8.6) | not specified | The backup uses a symmetric AEAD with a 256-bit key; a key derived from a passphrase is only as strong as the passphrase, so it needs a memory-hard KDF and a stated strength. M-of-N shares need no encryption to exist, but sending one to its holder follows the device-provisioning row. |
| CDD custody (§10.10, C.6) | not specified | Master-record, snapshot and screening-projection keys are random 256-bit AEAD keys. Hybrid applies to wrapping each 2-of-3 share to its holder (custodian, company or escrow) and to the resolution ciphertext to the custodian. First priority, because AML records are retained for years after the relationship ends (§10.9). |
| HTTPS transport (BRC-104, registry, custodian, escrow and issuer endpoints) | TLS | MUST negotiate the hybrid group `X25519MLKEM768` (RFC 10024) where both ends implement this profile; SHOULD elsewhere. |
| mdoc sessions (ISO/IEC 18013-5 proximity, ISO/IEC 18013-7 Annex C) | ECDH, as the ISO standards define | Stays classical: the ISO and EU baselines fix it. A residual limit (§20.8). |
| OpenID4VP response encryption (§19.2) | ECDH-ES on P-256 under HAIP 1.0 | Stays classical: the EU baseline fixes it, and post-quantum KEMs for JOSE and COSE are still IETF drafts. A residual limit (§20.8). |
| Data export to a destination the holder chooses (§15.7) | not specified | Hybrid when the destination publishes a hybrid key; otherwise classical, and declared as such to the holder, since the holder chose the destination. |
| Wrapping at rest (§8.11) | OS/hardware protection | Symmetric, 256-bit keys; no key agreement. |

### 9. Identity model: *Normative*

**9.1 Three levels.** The model has three levels:

1. *Root personhood identity*: one `did:bsv` per person as the intended wallet model (not a protocol-enforced property: nothing prevents a person from holding multiple root DIDs, especially at Tier 0, §12), the control and recovery anchor, carrying the personhood commitment (the secret `s` and nullifier `n`, §8.4). It is never presented directly to relying parties (§7.7).
2. *Per-RP pairwise identifiers*: for each relying party, a derived, unlinkable identifier: the scoped pseudonym `pid = PRF(s, scope_RP)` together with a per-RP presentation key (§8.2). These are what relying parties see and store.
3. *Personas (optional)*: a holder MAY maintain multiple context identities (for example professional vs personal), each its own `did:bsv` able to hold its own credentials, optionally provable as sharing the same personhood commitment when uniqueness is required.

**9.2 Unlinkability.** Distinct relying parties MUST receive uncorrelated identifiers (P3). Pseudonym derivation MUST be one-way: from a `pid` it MUST be infeasible to recover `s`, the root DID, or any other relying party's `pid`. Cross-RP correlation MUST remain infeasible even if relying parties pool their data (§10, §13).

**9.3 Uniqueness alongside unlinkability.** All of a holder's pseudonyms derive from the one presentation secret `s`, while uniqueness rests on the one personhood nullifier `n` (§8.4); together they allow proof of enrolment uniqueness (at Tier 1, one active enrolment per supported document, §10.7, §12) while keeping the pseudonyms themselves unlinkable. The scope of any uniqueness guarantee, per-RP or registry-wide, is a deliberate choice (P4) specified in §10; the identity model only requires that both be expressible.

**9.4 Delegation.** The model MUST allow a holder to delegate presentation rights or a completed KYC to another identity, for example an organisation acting for a person, or reusing one KYC across a holder's own personas. A delegation is a signed, revocable Verifiable Credential; its governance, scope, and revocation are specified in §15.

### 10. Private, verifiable, unlinkable KYC: *Normative*

**10.1 Goal.** A holder MUST be able to satisfy a relying party that they are a real, current, appropriately-assured person who meets stated conditions, while disclosing nothing beyond those conditions and presenting an identifier that cannot be correlated with the identifier they present to any other relying party. *Private* and *verifiable* are joint requirements here, not a trade-off.

**10.2 The pattern.** Three elements compose it:

- a *personhood commitment*: the presentation secret `s` and the personhood nullifier `n` (§8.4), carried as hidden messages of a BBS credential the issuer signs without learning them (G.2); `s` is generated in the wallet and never disclosed;
- a *scoped pseudonym*: `pid = PRF(s, scope_RP)`, computed per relying party (§9.1);
- a *presentation proof*: a zero-knowledge proof (§13) tying the pseudonym to a valid credential and to the disclosed conditions, without revealing `s`, the credential, or any undisclosed attribute.

![Figure 4 - Scoped pseudonyms](diagrams/figure-4-scoped-pseudonyms.svg)

*Figure 4. The core pattern. A single personhood commitment yields a different, stable pseudonym at each relying party; every presentation is verifiable, yet no set of relying parties can correlate them.*

**10.3 What the proof establishes.** For a relying party with scope `r`, required predicate set `P`, and minimum tier `t`, a conforming presentation proves, in zero knowledge, that the holder knows a secret `s` and a credential `C`, a BBS signature over the message vector of G.2, such that:

- (a) `C` carries `s` as a hidden message (and, where a uniqueness guarantee applies, the personhood nullifier `n`, §10.7);
- (b) `C` is validly attested by a source trusted at tier ≥ `t` (§10.5);
- (c) `C` is current, not revoked or expired (§10.6);
- (d) every predicate in `P` holds over the attributes in `C`;
- (e) `pid = PRF(s, r)`, instantiated as G.R3;
- (f) where a registry-enforced uniqueness guarantee applies (§10.7(i)), the holder's registry credential (`C` itself, or a registry credential with the same hidden `s` and `holderBinding` as `C`, G.2) has its serial in the enrolment registry's current active set (G.R5), proven without revealing which member; issuance-enforced uniqueness (§10.7(ii)) rests on the issuer allowlist of (c);
- (g) the same `C` carries `holderBinding`, a scalar encoding of the root DID (G.2); a device credential (G.R6) carrying the same hidden `holderBinding` has its serial in the current device allowlist, which holds only devices authorized by that active DID's **current** document version; the holder proves knowledge of that device credential's hidden device secret `d` in the same statement, whose Fiat-Shamir challenge binds `H_tag("bsv-device-presentation-v1", scope_RP, Q_RP, verifier_identity, predicate_policy, nonce, accepted_state_versions)`; and the transport authenticates control of the exact relationship key `Q_RP`. The encoding MUST be canonical, and `d` MUST be a witness of the same proof as `C`; transcript binding of a separately produced value is not proof of device authorization;


The proof reveals to the relying party `pid`, the truth of `P`, the satisfied assurance claims, the per-relationship transport key, and shared policy/challenge/accumulator-state inputs. The root DID, device key, device serial, credential `C` and its serial, and all `n`-derived values remain hidden. A deployment MUST document the anonymity sets exposed by proof-suite and public-policy choices; proof bytes are never an identity handle.

**10.4 What the relying party does and does not get.** An RP receives a stable `pid` while `s` is unchanged and can recognize or ban that pseudonym locally. Registry membership limits one document to one active registration in the declared registry, subject to freshness windows; it does not prevent sequential new accounts after replacement or re-registration (§10.7). Across distinct authenticated scopes, pseudonyms and relationship authentication keys are uncorrelated. The RP does not learn the root DID, hidden device key, credentials or their serials, other pseudonyms, or undisclosed attribute values.

**10.5 Attestation source and tier.** The source that attests `C` MAY be a Tier-1 self-read passport (in which case the enrolment proof verifies the ICAO 9303 passive-authentication chain to the issuing state's CSCA, F.2, and the enrolment registry blind-signs `C` without proofing the holder or seeing passport data, §12), or a Tier-2/3 issuer or qTSP. The tier MUST be a provable attribute of the proof, so a relying party can require a minimum (for example "tier ≥ 1 AND over-18") without learning anything further. Where revealing the specific attesting source would itself correlate the holder, the proof SHOULD instead prove that the source belongs to an accepted trust set (e.g. an EU Trusted List, §17) without revealing which member (§13.4).

**10.6 Currency and revocation.** The proof MUST bind to credential and DID status (§7.5) such that a revoked or expired credential cannot produce an accepted presentation. Status MUST be checkable by the relying party without contacting the issuer (P8); §13.5 specifies privacy-preserving revocation via membership of the credential's serial in the issuer's published allowlist accumulator (G.R5). DID status specifically MUST be proven the same way: the presentation carries a zero-knowledge proof, with a stated freshness bound, that the credential's root DID is bound and not deactivated (device-allowlist membership, G.R6); a verifier MUST NOT resolve the root DID per presentation, since a DID that is hidden by design (§7.7) cannot simultaneously be handed to every verifier for a status lookup without becoming the very correlation handle the design prohibits. Direct resolution remains a controller, issuer, and audit operation (§7.6), not a presentation-path one.

The mechanism reuses §13.5 but authenticates **DID state and device authorization**, not merely DID existence. `holderBinding` is the scalar encoding of `H_tag("bsv-holder-did-v1", canonical(root_DID))` (G.2). The DID-state updater issues each device the current document authorizes a device credential over `(holderBinding, d, deviceSerial, documentVersion, validity bounds)` and keeps those serials in the device allowlist. **Every** DID update deletes that DID's device serials and issues fresh credentials for the devices the new version authorizes; deactivation deletes them all. A presentation proves that the `holderBinding` in its credential equals that in a device credential whose serial is in the current device allowlist, and proves knowledge of that credential's device secret, without exposing either identity or device key (G.R6).

Control-key rotation leaves `holderBinding` unchanged; a successor DID requires explicit credential re-binding and an authorized registry transition. Verifiers MUST use common, authenticated current accumulator states with a bounded wall-clock age (G.R5) and MUST NOT accept a holder-selected historical state merely because it was once anchored. Device removal and DID deactivation take effect within that window, including for Tier 1.

Appendix C.3, G and §21 require the exact credential/accumulator encodings, authorized updater, update completeness, witness retrieval, finality and freshness rules, and negative vectors for stale or removed devices. These are Phase-1 release gates. Until implemented and verified, a deployment MUST NOT claim private DID/device-status enforcement, safe device revocation, or full §10 conformance. An anchored accumulator state authenticates what the accountable updater published; SPV alone does not prove completeness of its DID updates (§7.6).

**10.7 Uniqueness scope and lifecycle (P4).** A scoped pseudonym gives continuity for one `s` at one RP. By itself it gives no Sybil resistance: anyone able to create fresh secrets can create fresh pseudonyms. Registry membership adds **at most one active enrolment per document tag in a declared registry**; it does not add lifetime account uniqueness. Every uniqueness-bearing presentation MUST prove current registry membership under the RP's pinned registry identity and freshness policy. Choosing a different registry is a different uniqueness domain, not an equivalent proof.

- *(i) Registry-enforced (Tier 1).* The registry validates Appendix F registration proofs and admits one active credential per deterministic `tag = PRF_n("bsv-uniqueness-tag-v1")`. Presentations prove hidden membership. Supported AA supplies remote chip-freshness evidence; passive-only entries remain marked `uniqueness: none` for the combined assurance profile despite tag deduplication. The tag is personal data and MUST remain off-chain, access-controlled and rate-limited; erase its query index when no live record remains (§15.3, F.1). Only accumulator states, envelope hashes and opaque record hashes may be anchored. No `n`-derived value is disclosed to an RP.
- *(ii) Issuance-enforced (Tiers 2-3).* A provider MAY guarantee one active credential per person **within its declared issuance domain**, using accountable identity resolution across documents and renewals. A tier or qTSP designation alone establishes no such guarantee. An RP accepting several independent providers MUST NOT claim cross-provider per-person uniqueness unless they participate in a common, specified deduplication domain with governed identifiers, replacement rules, privacy/legal controls and auditable enforcement. Issuer-set privacy MUST preserve proof of membership in that same approved uniqueness domain.

A deployment MUST state its registry or issuance domain, freshness window, document coverage, reset policy and assurance claim. Replacing a credential with one over a fresh `s`, or revoking and re-registering, yields new `pid`s even for the same document. Handover (§8.10) preserves an account when voluntarily completed; the protocol cannot force a holder to disclose an earlier account or ban. An RP ban therefore attaches to a `pid`, not permanently to the document or person. A deployment MUST NOT advertise lifetime one-account-per-document, ban persistence, or one-person-one-account without an additional explicitly specified enforcement mechanism. Within a staleness window both old and new accumulator states may still be accepted; claims MUST include that temporal limit.

**10.8 Requirements summary.** A conforming implementation MUST: derive pseudonyms with a one-way PRF (§9.2); keep cross-scope correlation infeasible under collusion; disclose no attribute beyond the requested predicates; carry the tier as a provable attribute; bind every presentation to credential/DID status; never expose the root DID (§7.7); never reveal an `n`-derived value, the credential `C` or its serial at presentation (§8.4, §10.3); and limit any on-chain footprint to accumulator states, envelope and opaque record hashes, and status anchors, never the uniqueness tag itself (§10.7, §15.3).

**10.9 Regulatory scope of the pattern (informative).** The §10 pattern, predicate proof plus unlinkable pseudonym, legally serves age verification, Sybil resistance, and access gating. It does not, by itself, satisfy anti-money-laundering customer due diligence: under the EU AML framework (the 2024 AML package, whose Regulation (EU) 2024/1624 applies from 10 July 2027, and its predecessors), an obliged entity must *identify* the customer and *retain* identity data (name, date of birth, and more), not merely receive a predicate, however sound the cryptography behind it.

For AML-regulated onboarding, the layer's contribution is the full-disclosure mode (§14.3): verifiable, minimized, consented disclosure with strong provenance. This mode provides minimized, verifiable disclosure; it does not provide unlinkability. Deployments MUST NOT represent a predicate-only presentation as fulfilling customer-due-diligence obligations. Full disclosure at every obliged entity, however, recreates the honeypot this design exists to remove; §10.10 defines an optional profile that closes that gap: the obliged entity holds a verifiable proof of due diligence and a sealed retrieval right, while an accredited custodian holds the identity record.

**10.10 Delegated CDD custody: *Normative (optional profile)*.** An obliged company MAY keep its CDD identity record at an accredited custodian and retain a pseudonym, per-relationship record anchor and verified retrieval package. These remain personal data. The deployable profile is **custodian-verified relationship onboarding**: the custodian participates in each onboarding, checks the retrieval package and countersigns it before company acceptance. The custodian therefore learns the company relationship and can correlate its own records across companies. The profile MUST NOT claim custodian-unobservable onboarding or unlinkability against custodian-RP collusion. Company-to-company unlinkability assumes neither obtains the underlying identity record or colludes with the custodian/escrow. Offline, custodian-private package creation is experimental (C.6), not production-conformant. Implementations MUST satisfy all requirements below.

*Actors and accreditation.* The custodian MUST be a Tier-2/3 accredited issuer under the §15.6 trust framework, carrying the distinct accreditation class **CDD custodian**. qTSP status alone is **not** sufficient authorization: a qTSP is supervised for qualified *trust services*, which is not the same as authorization to perform CDD, ongoing monitoring, sanctions screening, or AML record custody. A CDD custodian MUST therefore additionally be subject to AML supervision in its own right, or act as the company's processor under a lawful AML-Regulation Article 18 outsourcing arrangement, with sector- and country-specific approval. Ultimate CDD responsibility remains with the company under both reliance and outsourcing regimes and cannot be contracted away; the profile changes where the record physically lives, not who answers for it.

A custodian that takes EUDI Wallet presentations during proofing does so as a registered relying party in its own right (§16.1). It MUST NOT act as an intermediary for the company in the same flow. eIDAS Art. 5b(10) deems an intermediary acting on behalf of a relying party to be a relying party that may not store data about the content of the transaction, which rules out exactly the record this profile has the custodian keep. This also holds in the outsourcing variant: acting as the company's AML processor does not make the custodian the company's wallet intermediary, so it registers and takes presentations as a relying party itself, and the company receives only the package defined below.

*Artifacts.*

- *Identity record `R`*: the versioned CDD file, including verified attributes, document evidence, screening and risk data. The custodian holds it encrypted at rest and provisions separately encrypted relationship snapshots. Plaintext is processed only under declared onboarding, monitoring or lawful-retrieval controls.
- *Per-relationship anchor*: `anchor_RP = Commit(digest(R_version); salt_RP)`, with a fresh salt, and a random 256-bit opaque locator `ref_RP` assigned by the custodian. Global record identifiers, raw digests, holder keys and reusable shares MUST NOT appear in company-visible artifacts. A countersigned provisioning receipt binds the anchor and locator to the exact attested record version (C.6).
- *CDD attestation*: a BBS credential issued over the holder's existing `s`, `holderBinding` and, where present, `n` through issuance-linking (G.R2), carrying proofing tier, jurisdiction, screening status and schema version. Its private record binding lets the custodian check that the relationship snapshot belongs to the same holder and diligence event. A generic valid CDD credential without the provisioning receipt is insufficient.
- *Retrieval grant*: a revocable delegation signed by a **per-relationship holder grant key**, naming the company, custodian, lawful triggers and exact versioned retrieval package. The stable enrolment-verification key is used only inside the holder-custodian session; it MUST NOT appear in the company-visible grant or verification chain. The custodian checks that the enrolled holder authorized the relationship key, stores the grant, and countersigns the complete package. This discloses the relationship to the custodian.
- *Consent receipt*: per §15.1, recording the arrangement, with the lawful-basis override of §15.3 encoded rather than implied.

*Phase 1, enrolment.* The holder completes accountable proofing with the custodian, which verifies attributes, screens, assembles `R`, privately registers the holder's enrolment binding, and issues the CDD attestation over the existing identity. The master record is stored under split-key encryption. The custodian necessarily sees plaintext at ingestion; encryption at rest does not protect against compromise during authorized processing.

*Phase 2, onboarding.* The company supplies its authenticated identity, encryption key and fresh challenge. With holder approval, the wallet proves possession of the CDD credential and current device authorization to the custodian, binding the company scope and an independently generated per-relationship grant key. The custodian checks the credential, holder enrolment binding and `R_version` refer to the same record, then provisions a fresh locator, anchor, sealed resolution payload and independent encrypted snapshot/key shares. The holder signs the grant body with the relationship key. Custodian and escrow verify the package and recovery path, then countersign the provisioning receipt in C.6. The company MUST verify accreditation, all signatures, scope, recipient-key binding, challenge, freshness and complete package digest before accepting; a predicate proof alone is insufficient.

The company stores `pid`, the §10.3 proof, package, countersigned receipt and holder-approval receipt. The presentation challenge MUST bind the exact package digest. After checking a holder proof in its onboarding session, the custodian's receipt binds the same `pid`, scope and holder relationship key. The record is pseudonymous personal data. Custodian and escrow observe provisioning; the company can prove which custodian countersigned it, so no custodian-hiding claim applies.

*Phase 3, monitoring.* Ongoing sanctions/PEP rescreening happens where the data lives, but rescreening MUST NOT require opening the full record `R` (which needs the 2-of-3 reconstruction below), or the split-key breach model collapses. The custodian rescreens against a **minimal screening projection** (only the identifiers screening actually needs: name, date of birth, nationality, and any sanctions/PEP list keys) held for monitoring under the custodian's own key, separate from `R`.

A deployment that cannot maintain a separate screening projection MUST instead use scheduled reconstruction under independent, audited authorization, or a certified trusted execution environment; it MUST NOT give the custodian standing unilateral access to `R`. On a hit, record expiry, or SLA breach, the custodian flips the attestation status; the company's periodic check of the attestation status entry named in its provisioning receipt (C.3 status list, C.6, G.6) surfaces the flag without the holder present. Fetching the whole list hides which entry was checked, but fetching it from the custodian reveals the timing of the check (C.3).

The status flag MUST be **generic** (e.g. `review-required`) and MUST NOT encode a screening or SAR reason, so status alone cannot tip off the customer (Phase 4). The company then escalates by invoking Phase 4 or exiting the customer.

*Phase 4, retrieval.* The company authenticates to the custodian and presents `ref_RP`, the complete countersigned package and lawful-trigger evidence. The custodian verifies signatures, stored relationship binding, audience and trigger. The company or escrow supplies an independently authorized second share; the selected relationship snapshot is reconstructed only in the declared processing boundary and released with its anchor salt to the company or authority. Grant status gates voluntary release but MUST NOT defeat compelled disclosure or statutory retention. The decision table is normative:

| Trigger | Grant active | Grant revoked / suspended / expired |
|---|---|---|
| Voluntary (holder-initiated access, ordinary access) | release | refuse |
| Compulsory (`regulatory-demand`, `statutory-production`, `sar-escalation` / FIU) | release | **release**; grant status cannot defeat a legally compelled disclosure; recorded to the confidential regulatory audit log (below) |

The recipient MUST verify `Open(anchor_RP, R, salt_RP)`; a mismatch is a custodian-integrity event. This gives the supervisor something conventional outsourced KYC cannot: cryptographic proof the record was neither altered nor substituted since the diligence was performed. **Logging is split to avoid tipping off.** Every disclosure MUST be recorded for audit, but a disclosure on a SAR/STR- or FIU-related trigger (`sar-escalation`, or any FIU report) MUST be written **only** to a separate confidential regulatory audit log held by the obliged entity, and MUST NOT be appended to the holder-visible consent receipt or surfaced to the holder's wallet: telling the customer that money-laundering analysis or FIU reporting is or may be under way is prohibited (AMLR Article 73).

Only non-tipping-off events (the holder's own access, or an ordinary trigger the law does not require kept confidential) MAY be appended to the consent receipt. Any log entry MAY be hash-anchored on-chain for non-repudiation (P12).

*Key splitting and its limits.* Each relationship snapshot MUST use an independent random encryption key and independent 2-of-3 shares held by the custodian, company and supervised escrow. Each share is wrapped to its holder, and the resolution ciphertext to the custodian, under hybrid key agreement (§8.12). Reusing plaintext shares, ciphertext or a global record identifier across companies is prohibited even if wrapped under different recipient keys: recipients can compare the unwrapped values. Provisioning/re-encryption is independently authorized and requires a second share when opening an existing encrypted master record. Temporary plaintext and reconstructed keys MUST be erased under a documented processing policy. No single stored share decrypts a snapshot; any two share holders can. Collusion and compromise during ingestion, provisioning or retrieval remain explicit limits. The Phase-3 screening projection is separately readable by the custodian, so a custodian breach does not yield only ciphertext.

*Custodian continuity.* Before acceptance the company MUST receive an escrow acknowledgement of an available encrypted copy of its exact relationship snapshot, an independent escrow share and a tested company-plus-escrow recovery path. A contract or future status flag alone is insufficient. Retention, key rotation and wind-down MUST preserve access to retained versions. Updating a record requires a new versioned package and countersignatures; an old anchor authenticates its old snapshot, not an immutable forever-current CDD record.

*Legal variants (informative, jurisdiction-gated).* The EU AML framework offers two hooks, and they are not interchangeable. Under **third-party reliance**, the company conventionally receives the identifying minimum dataset immediately, with document copies on request; that variant supports *minimized disclosure plus anchor*, not zero-PII. The zero-PII form fits an **outsourcing/agency arrangement**: the custodian acts as the company's processor, `R` legally forms part of the company's CDD file while physically held at the custodian, and the guaranteed immediate retrieval right (grant + anchor + continuity provisions) is what satisfies retention and production obligations. Whether a national supervisor accepts anchor-plus-guaranteed-retrieval as "holding" the record MUST be confirmed with counsel per jurisdiction; the profile supports both variants, with the disclosed attribute set a declared deployment parameter.

### 11. Credential and attestation layer: *Normative*

![Figure 3 - Credential lifecycle](diagrams/figure-3-credential-lifecycle.svg)

*Figure 3. Credential lifecycle. Enrolment binds the personhood commitment; issuance produces a W3C VC whose unlinkable form is a BBS credential (G.2), also issuable in SD-JWT / mdoc / keyring encodings by multi-format issuance, each signed in its own right (§19.1, never signature-preserving export); presentation is a zero-knowledge proof revealing only a pseudonym and predicates; status is checked privately. Only accumulator states, status anchors and opaque hashes touch the chain.*

**11.1 Canonical format.** The canonical credential and attestation type is the W3C Verifiable Credential. Its unlinkable form is a BBS signature over the message vector of G.2, whose hidden messages MUST include `s`, `n`, the attested attributes and `holderBinding`, a domain-separated encoding of the canonical root DID (§10.6). This stable binding survives control-key rotation. Presentation additionally requires a currently authorized device credential under that same DID (§10.3(g)); knowledge of `s` alone is insufficient. The root DID and device key MUST remain hidden at presentation, where only the scoped relationship identity is exposed.

**11.2 Data model.** Claims SHOULD use established vocabularies (W3C / schema.org). Each attribute MUST be individually addressable so it can be selectively disclosed, or proven by predicate, without revealing its neighbours. Every credential carries, as verifiable metadata: its tier / level of assurance (§12), its attesting source, a validity period, a status/revocation pointer (11.5), and the hidden messages `s`, `n`, attributes and `holderBinding` (G.2).

**11.3 Self-issued and issuer-issued credentials.** Two issuance modes correspond to the tiers (§12):

- *Registry-signed and self-issued (Tier 1).* The unlinkable Tier-1 credential is a BBS credential that the enrolment registry blind-signs after verifying the F.2 enrolment proof (G.R8). The registry receives the proof, the blind commitment and the uniqueness tag, never the passport data, and performs no holder proofing. For linkable disclosure (§13 Layer A) the wallet MAY also package the genuine passport data groups together with their ICAO 9303 passive-authentication evidence into a self-issued VC. One W3C-model point MUST be kept straight: the VC's `evidence` property is *not* a securing mechanism; the data model explicitly separates evidence from proof. The self-issued credential's securing mechanism is the holder's own signature: an enveloping **VC-JOSE-COSE** proof using **ES256K** (ECDSA over secp256k1, the holder key of §8.1).

  A Data Integrity proof is *not* usable here: the standardized W3C Data Integrity ECDSA cryptosuites (`ecdsa-rdfc-2019`, `ecdsa-jcs-2019`, `ecdsa-sd-2023`) are defined only for P-256/P-384, and no standardized Data Integrity cryptosuite covers secp256k1, so this profile fixes the enveloping ES256K JOSE proof as the securing mechanism for any credential secured under a secp256k1 key (self-issued Tier-1, and Tier-2/3 issuers whose signing key is their `did:bsv` key). The holder's signature attests only that the holder assembled the credential; the *assurance* comes from the verifier (or the F.2 enrolment proof) independently re-validating the passive-authentication chain carried in `evidence`.

  A verifier MUST NOT treat the holder's proof as attesting the attribute values; it MUST validate the evidence chain or a zero-knowledge proof over it (F.2). Its limitations are those of Tier 1: authentic document, self-asserted holder binding, no proofing issuer.
- *Issuer-issued (Tier 2/3).* An accountable issuer or qTSP issues a signed VC (for example over OpenID4VCI). An issuer MAY issue over the holder's *existing* `s`, `n` and `holderBinding` rather than mint a fresh identity, so an upgrade adds assurance without forking the holder's identity (P6). Such issuance MUST use the issuance-linking relation of G.R2: the holder proves that the blind commitment carries the same hidden values as a presented, currently active credential. A blind commitment without that proof yields a separate identity, never an upgrade.

**11.4 Selective-disclosure encodings.** A credential MUST be expressible in at least one selective-disclosure encoding. The layer defines three interoperable profiles: SD-JWT (EUDI interop; linkable, §13 Layer A); ISO/IEC 18013-5 mdoc (mDL-style and proximity use); and BRC-52/53 keyrings (the BSV-native profile: per-field encryption with keyring revelation and UTXO-outpoint revocation). Where a use requires §10 unlinkability, the credential MUST additionally be issuable as the BBS credential of G.2 (§13 Layers C/D); SD-JWT alone MUST NOT be relied on where unlinkability is required.

**11.5 Status, revocation, and source trust.** A credential's status MUST be checkable by a verifier privately, without contacting the issuer (§10.6), via a `did:bsv` status operation (§7.5) and/or membership of its serial in the issuer's published allowlist accumulator (§13.5, G.R5). For issuer-issued credentials the attesting source is itself identified by a `did:bsv` and trusted through accreditation (Trusted Lists, §17); a presentation SHOULD be able to prove the source belongs to an accepted set without naming it (§13.4). Tier-1 credentials carry registry lifecycle status (expiry, revocation, eviction, F.3) but no proofing-issuer revocation; reliance is limited to document validity, expiry, and any published lost/stolen signals, consistent with the Tier 1 assurance ceiling (§12).

**11.6 Holder binding and copy resistance.** Presentation MUST require, in one proof, both knowledge of the credential's `s` and knowledge of a currently authorized device secret under the credential's bound DID (§10.3(g)), with the transport key bound into that proof. Credential copying or possession of `s` alone is insufficient. This is copy resistance, not absolute non-transferability: a cooperating authorized holder can lend a device, export software secrets, or operate a proving service for someone else. Deployments MUST NOT claim that these proofs identify the human operating the device or prevent deliberate credential lending.

**11.7 On-chain footprint.** Only accumulator states, envelope and opaque record hashes, and status anchors are written on-chain; credential contents and any PII remain off-chain in the holder's custody (P11, P12).

### 12. KYC tiers and levels of assurance: *Normative*

Identity in this system is anchored to a single persistent `did:bsv` (§7). From Tier 1 upward it also carries a persistent **personhood commitment** (to the wallet-held presentation secret `s` and the passport-derived personhood nullifier `n`, §8.4) over which assurance then accrues as additive attestations. A holder MAY begin at any tier and upgrade; the `did:bsv` and, once established, the committed `s`, `n` and holder binding persist across upgrades through issuance-linking (G.R2), so scoped pseudonyms and existing relationships remain stable when assurance increases. A credential's tier MUST be expressible as a verifiable attribute, so that a relying party can require a minimum tier (§13) without learning anything further.

![Figure 2 - Tier progression](diagrams/figure-2-tiers.svg)

*Figure 2. Tiers are additive over a single persistent identity. A holder may start anywhere and upgrade; the rising boxes denote increasing assurance, while the base bar denotes the one identity and commitment that persist throughout.*

A central principle separates two ideas that are routinely conflated: **cryptographic authenticity is not identity assurance level.** A self-read passport can yield data that is provably genuine and provably from an un-cloned chip, yet still sit at the lowest assurance level, because no accountable party has verified that the person presenting it is its rightful holder.

**Tier 0, bare identity key.** A self-generated BRC identity key (a `did:bsv` controlled by a BRC-42-derived key, §§7-8) with no document check and no personhood commitment. It proves only control of the key, i.e. continuity of the same pseudonymous actor, not who that actor is. Optional control proofs over an email address or phone number MAY be recorded, but these are not identity proofing and do not raise the tier.
*Assurance:* below eIDAS Low (no identity proofing). Use: pseudonymous and key-based login, throwaway sessions.

**Tier 1, self-read document (no third-party proofing issuer).** The holder scans the MRZ, accesses the NFC chip using PACE or BAC, and verifies ICAO 9303 passive authentication against an accepted document-PKI trust set. For independently verifiable remote chip freshness, the wallet MUST provide a supported **Active Authentication** proof under Appendix F.2(b), with its public key bound to the same signed document. An ordinary wallet-run Chip Authentication transcript does not qualify: the wallet knows the secure-messaging keys and can simulate it.

A deployment MUST publish a document/algorithm capability matrix distinguishing supported AA, CA-only and passive-only documents. Documents without supported AA MAY be registered at the explicitly reduced `chipFreshness: none`, `uniqueness: none` profile, or declined for the combined Tier-1 uniqueness assurance. Registry tag deduplication still applies; the missing property is remote-verifiable live-chip possession. A local CA check MAY be performed as a wallet diagnostic, but MUST NOT be represented to RPs as independently verified chip freshness.

Optional on-device face matching remains self-asserted and MUST NOT be represented as identity proofing. The wallet derives `n` from the authenticated document and binds its existing `s` to the registration. No third-party proofing issuer is needed; registry operation, trust-list maintenance and anchoring still have costs, and a free-to-holder deployment MUST state who funds them.
*Proves:* authentic signed document data; additionally, fresh participation of the authenticated chip AA key only in the supported AA profile, subject to the no-relay and non-extraction assumptions.
*Does not prove:* that the presenter is the rightful holder (self-liveness, if performed, remains self-asserted), nor that the document has not been revoked or reported lost/stolen; passive authentication proves issuance integrity, not present status. A deployment claiming any currency property MUST name its lost/stolen signal, in practice INTERPOL's SLTD database (access is gated through national authorities, so most Tier-1 deployments will have none), and absent one MUST claim only "authentic at read time".
*Assurance:* comparable to eIDAS **Low** in document-authenticity terms, but not a formal eIDAS level absent an accountable provider. Use: commerce, age-gating, and unique-account / Sybil resistance.

| Tier-1 property | Holds? |
|---|---|
| Genuine passport document | Yes |
| Remote-verifiable fresh chip participation | Supported AA profile only; assumes non-extraction and no live relay |
| One active registration per document tag in the declared registry | Yes, subject to registry integrity and freshness; no lifetime account or ban guarantee |
| Verified that the presenter is the rightful holder | No |
| Accountable issuer / regulatory KYC | No |

Tier 1 establishes authentic document data, never the rightful identity of its presenter. The remote chip-freshness claim is additionally restricted to supported AA (F.2(b)); local CA observations by an untrusted wallet are not transferable evidence.

**Tier-1 enrolment, normatively.** The wallet submits the blind-BBS commitment, the off-chain uniqueness tag and the Appendix F.2 proof to the registry; the passport data never leaves the device. Operators verify the proof and its link to the commitment (G.R8) against the accepted document-PKI and algorithm policy, bind the assurance metadata, blind-sign the Tier-1 credential and execute Appendix F atomically. The submitted enrolment evidence (proof, commitment and tag) is available to operators and accredited auditors; public verification of anchored accumulator states and signatures does not prove the correctness of hidden registrations. A conforming registry MUST reject invalid proofs; a compromised quorum could publish an invalid state, so security depends on the declared controller/quorum and audit assumptions in F.5. The baseline is an accountable registry with multiparty authorization/audit, not trustless admission. Three obligations follow.

- *Trust-root governance.* A deployment MUST identify the curator, accepted DSC/CSCA set, certificate-validation/time policy, update cadence and anchoring. ICAO provides public validation-data downloads without requiring PKD membership ([ICAO validation guidance](https://www.icao.int/icao-pkd/epassport-validation)); completeness, licensing/operational conditions and algorithm coverage still need assessment. An independent audit SHOULD review trust-set changes.
- *Contested registrations.* A stolen or pre-read passport can be enrolled by the wrong party before the rightful holder, and Tier 1 cannot adjudicate rightful holding (§20.8). A Tier-2/3 accountable proofing event over the same document MUST therefore be able to **evict** a Tier-1 registration for the same tag and install the verified holder's credential; the evicted party's relying-party relationships (keyed to its own `s`) do not transfer.
- *Registration-time correlation.* The registration transaction's timing and funding are a linkage surface between the holder's wallet and their enrolment; deployments SHOULD mitigate with batched anchoring windows, randomized submission delay, and third-party broadcast.

**Tier 2, issuer-verified.** A trusted Issuer or qTSP performs identity proofing (a supervised or remote document read with liveness binding carried out by an accountable party) and issues a signed credential, and/or issues over the holder's existing personhood commitment through issuance-linking (G.R2). For remote proofing the operative EU standard is **ETSI TS 119 461 v2.1.1 (2025-02)**: passive authentication, chip/active authentication, a 1:1 face match against the chip's DG2 image, certified presentation-attack detection (ISO/IEC 30107-3), injection-attack detection, and a retained audit trail, assessed by a conformity-assessment body or national scheme (e.g. BSI TR-03147). Unlike the Tier-1 self-read, this biometric and liveness processing is performed by the accountable proofing service, not on-device (§15.2). This adds an accountable issuer and a verified holder-to-document binding, and supports issuer-side revocation and freshness.
*Assurance:* targets eIDAS **Substantial**, and reaches **High** *without physical presence* where the remote flow layers additional procedures on a substantial-level eID means so the combination meets the LoA-high requirements of Implementing Regulation (EU) 2015/1502, per **CIR (EU) 2026/798** (§18.1).

**Tier 3, in-person verified.** Identity proofing is performed in physical presence (or a supervised equivalent) by an accountable, ideally qualified, party. This gives the strongest holder binding and is the route toward a notified eID scheme and Qualified attestations.
*Assurance:* targets eIDAS **High**. In-person proofing is *one* route to High: since CIR (EU) 2026/798 (7 April 2026) a reinforced *remote* onboarding (a substantial-level eID means plus additional ETSI TS 119 461 v2.1.1 procedures, at Tier 2) reaches High as well, so High is no longer exclusively an in-person / Tier-3 property (§18.1).

| Tier | Who vouches | Holder binding | ≈ eIDAS LoA (indic.) | Typical use |
|---|---|---|---|---|
| 0, bare identity key | self (key only) | none | (none) | pseudonymous / key-based login |
| 1, self-read document | issuing state's document PKI | self-asserted | Low | commerce, age-gating, Sybil resistance |
| 2, issuer-verified | accountable issuer / qTSP | verified remotely | Substantial (→ High via reinforced remote, CIR 2026/798) | regulated services, finance onboarding |
| 3, in-person | accountable / qualified party | verified in person | High | high-value, notified eID, Qualified attestations |

Two consequences. First, an RP can require a minimum proofing tier as a verified predicate. Second, proofing tier and uniqueness are independent claims: Tier 1 supports the explicitly qualified per-document active-registration assurance; Tiers 2-3 add accountable holder binding but support per-person uniqueness only inside a declared, governed issuance domain (§10.7). Borrowed documents, fresh-secret resets, multiple documents and multiple issuance domains remain distinct limitations.

**Assurance crosswalk.** The tier is a *proofing* level; mapped across frameworks:

| This spec | eIDAS LoA | NIST 800-63-4 IAL (proofing) | ICAO DTC analogue |
|---|---|---|---|
| Tier 0 | below Low | IAL1 (no proofing) | (none) |
| Tier 1, self-read | ≈ Low (informal) | ≈ IAL1, document-authentic, self-asserted binding | DTC Type 1-analogous (eMRTD-bound, holder-generated; not an ICAO DTC unless the DTC-1 structure is implemented) |
| Tier 2, issuer-verified | Substantial | IAL2 (remote, accountable) | DTC Type 2 (issuer-generated) |
| Tier 3, in-person | High | IAL3 (in-person / supervised) | DTC Type 2/3 |

NIST SP 800-63-4 deliberately separates proofing (IAL) from authenticator strength (AAL, §8.8) and federation (FAL, §14.6); only IAL maps to the tier, which is why custody and presentation mode are independent axes: a Tier-1 holder on a FIDO secure element is IAL1/AAL2. ISO/IEC 24760 supplies the identity-management vocabulary: its *partial identity* is this spec's persona / scoped pseudonym (§9). ISO/IEC 29115 is the older single-ordinal assurance model that both eIDAS LoA and NIST xAL supersede, and which the authenticity-vs-assurance split above deliberately moves beyond; it is a background reference only. eIDAS remains the regulatory target (Part IV).

**ICAO DTC alignment.** The passport tiers map onto ICAO's Digital Travel Credential framework. A Tier-1 self-read is **analogous to a DTC Type 1 derivation flow**: the virtual component is generated by the holder from the eMRTD chip, with the passport booklet as the physical component, and ICAO treats a DTC-1 as deriving its authority from the passport-issuing authority. But the self-issued W3C VC of §11.3 is **not**, by itself, an ICAO DTC: DTC-1 has a defined ICAO data structure and validation model, and an arbitrary VC carrying passport evidence does not become a DTC merely by containing that evidence.

To claim DTC status (rather than analogy), a deployment MUST implement the actual ICAO DTC-1 data structure and validation requirements; otherwise it MUST describe Tier 1 as *DTC-1-analogous*, not as a DTC. Tier-2/3 issuer generation corresponds analogously to **DTC Type 2** (issuer-built, device-bound) and, where no physical book is carried, **Type 3**. Implemented to the ICAO structure, this gives the passport path a sanctioned international standard and a migration route into government-issued DTCs and border use (§16).

**Passport lifecycle: what `n` anchors.** The tag is per document: renewal, replacement or a second lawful passport yields a different `n`. Keeping `s` preserves `pid`s across document renewal; choosing a fresh `s` does not. Registries MUST expire document-backed entries according to authenticated expiry metadata. Overlap between lawful documents permits concurrent registrations, and replacement/re-registration under the same document permits sequential fresh pseudonyms. Neither registry deduplication nor higher assurance alone prevents those account resets. Cross-document or cross-provider per-person guarantees require §10.7(ii)'s explicitly governed issuance domain.

### 13. Zero-knowledge toolbox: *Normative (capabilities; instantiation in Appendix G)*

**13.1 The separation that makes this feasible on BSV.** The chain layer (DID operations, key derivation, signing, §§7-8) is fixed to secp256k1 by BSV. The credential and proof layer is *not* bound to that curve. This profile fixes it to one suite, specified in Appendix G: BBS signatures with blind issuance on BLS12-381, Sigma-protocol proofs made non-interactive by Fiat-Shamir, pairing-based allowlist accumulators, and hash-to-curve over SHA-256. The suite needs no trusted setup, and it is the suite of the Mandala stablecoin's Phase 2 credential layer, so the two share primitives and tag and DST formats (G.1, G.2). The only SNARK is the Tier-1 enrolment proof (F.2, G.R8), which verifies passport signatures that Sigma proofs cannot express. Conformance requires the capabilities in 13.2 under that suite; a different suite is a different profile, not a conforming variant.

**13.2 Capability layers.**

- *Layer A, selective disclosure (available now, secp256k1-native).* Reveal chosen fields, hide the rest. Instantiations: BRC-52/53 keyrings (BSV-native) and SD-JWT (EUDI interop). It hides unselected fields but reveals selected values in clear and shows a reusable issuer signature, so it is linkable across presentations: sufficient where linkability is acceptable, insufficient for §10.
- *Layer B, attribute predicates.* Prove statements about hidden attributes (age ≥ 18, residency ∈ set) without revealing the value. Instantiation (G.R4): the presentation exposes a fresh Pedersen commitment in G1 to the hidden credential message, proves it commits to that message, and proves a range or set statement over the commitment with a transparent proof such as Bulletproofs. An issuer MAY instead sign derived boolean claims (for example `age_over_18`) for selective disclosure. Range and set proofs extend the relations Mandala uses.
- *Layer C, unlinkable credential proof (implementation pending).* Randomized BBS proofs of possession (G.R1) avoid exposing reusable credential material. The complete §10 presentation still includes a stable per-RP `pid` and is intentionally linkable within that RP while `s` is unchanged. Cross-RP unlinkability concerns distinct authenticated scopes and remains subject to disclosure and metadata limits (§10, §20.2); identifying disclosed attributes can themselves correlate presentations.
- *Layer D, predicate + unlinkability + personhood (implementation pending).* One composed proof of the full §10 statement (G.R1-G.R6): the credential is validly signed and active, predicates hold, `pid` derives from its hidden `s` (G.R3), and a current device credential under the same holder binding is held. For Tier 1 the passport's ICAO 9303 signature chain is verified once, at enrolment, by the F.2 SNARK whose committed output the registry blind-signs (G.R8); presentations never re-verify the passport. As for Mandala, the composition route (one joint Fiat-Shamir proof or commitments linking sub-proofs) is open (G.7).

**13.3 The binding problem.** The central task is proving that a hidden attribute is the one an accountable source attested, without showing a reusable signature (which would be a linkage handle). Strategy (c) is the baseline for every presentation; (b) applies only to Tier-1 enrolment:

- (a) *Issuer-side commitment*: the source signs a commitment to the attribute; with Layers C/D the holder never shows the signature. In this profile the BBS message vector plays that role.
- (b) *Signature-in-circuit*: verify the passport's signature inside the F.2 enrolment SNARK. It is not used at presentation.
- (c) *ZK-native credential signature*: BBS on BLS12-381 (G.2); the credential-layer curve differs from secp256k1 by design (13.1).

**13.4 Issuer-set privacy.** Where naming the attesting source would itself correlate the holder, a proof SHOULD support proving the source's membership in an accepted trust set (e.g. an EU Trusted List, §17) without revealing which member. No issuer-hiding construction is pinned for this suite. Published BBS-based proposals ([Katz and Sefranek, ePrint 2025/2080](https://eprint.iacr.org/2025/2080); [Flamini, Friedrichs and Lehmann, ePrint 2026/369](https://eprint.iacr.org/2026/369)) are candidates, not adopted constructions. Until one is pinned and reviewed (G.7), a BBS presentation reveals its issuer key, and a deployment MUST state that each issuer bounds the holder's anonymity set.

**13.5 Revocation, privately.** Status (§7.5, §10.6) MUST be checkable without the issuer learning of the check. Instantiation (G.R5): each issuer keeps a pairing-based allowlist accumulator over the serials of its active credentials, and the holder proves membership of its hidden serial in zero knowledge against a current authenticated state; revocation deletes the serial. The published state MUST contain only accumulator values and opaque hashes, never identifying data (P12). Checks made without the holder present use the status lists of C.3 (G.6).

**13.6 Proving-system trade-offs (informative).** The suite trades proof size for transparency. A Sigma proof over BBS grows with the statement, whereas a Groth16 proof is constant-size but needs a per-circuit trusted setup. BBS gives native multi-show unlinkability; predicates need the Layer B extension. STARKs would be post-quantum; this suite is not (§20.8). The F.2 enrolment SNARK is the only place a setup ceremony appears (G.R8, §20.7).

**13.7 Where proofs are verified.** Presentation proofs are verified off-chain by the relying party. BSV anchors accumulator states (by the hash of their quorum-signed envelopes), credential status, and, for registry-wide per-document uniqueness, the enrolment registry's checkpoint history (§10.7); the registration records themselves, including the uniqueness tag, are held off-chain by the registry operator set (§10.7, §15.3). On-chain data MUST remain limited to accumulator values, envelope and checkpoint hashes, and opaque record hashes (P11, P12); the deterministic uniqueness tag, or any keyless/unsalted transform of it, MUST NOT be written on-chain; no proof or attribute is required to be verified in Bitcoin script.

**13.8 Feasibility and performance (informative).** Primitive availability does not establish the performance, security or certification of the complete composed profile. Deployment claims require measurements and the §21/§23 gates.
One distinction governs every maturity statement below: *library maturity* is not *EUDI-integration maturity*: the EU's own TS4 specification on ZKP holds that no evaluated approach is yet mature enough for direct EUDI Wallet integration (§19.4), so the assessments here describe what ships in this layer's own ecosystem, not EU conformance.

- *Layers A-B.* Selective-disclosure and range-proof libraries provide useful building blocks. A range proof alone does not authenticate its attribute or hide its issuer signature; the complete binding statement and transport must be tested.
- *Layer C.* Anonymous-credential libraries can support randomized proofs, but a stable `pid` intentionally links sessions within one RP. Device authorization, status and transport privacy are additional obligations.
- *Layer D.* The F.2 enrolment SNARK needs a heterogeneous circuit suite for passport PKI and AA signatures, over the BLS12-381 scalar field (G.R8). Existing passport-ZK work, mostly over BN254, is evidence for individual components, not a benchmark or audit of this proposal's complete enrolment, DID/device status and migration statements. Supported algorithms, proving memory, latency and failure rates MUST be measured on named target devices before performance claims are made.
- *Amortisation.* Heavy passport validation SHOULD occur at enrolment. Presentations still prove the credential, predicates, `pid`, registry and device-allowlist membership, and device-secret knowledge (§10.3(g)) in one composed proof whose size grows with the statement; their cost is not yet measured. Migration additionally proves the exact transition receipt. Benchmark accumulator witness refresh as well as proof generation.
- *Heterogeneity is a real cost.* States sign with different algorithms and key sizes (RSA, ECDSA, DSA, EdDSA; some legacy SHA-1), so a conforming enrolment circuit suite must cover several signature profiles; issuer coverage, not single-circuit speed, is the practical gating factor.
- *Proving location.* On-device proving preserves privacy; remote/server proving is faster but reveals inputs to the prover and MUST NOT be used for Tier-1 enrolment, whose privacy depends on local generation.
Concrete enrolment-circuit sizes, presentation proof sizes, proof/verify times per device class, and the registration-versus-presentation split are conformance-suite deliverables (§21), not assumed here.

Comparative measurements should separate enrolment, presentation, status refresh, recovery and CDD provisioning. A matched Privado configuration is a useful baseline where feasible; a predicate proof without this profile's device and registry checks is only a component comparison. Pin hardware, circuit/software versions, setup artifacts, proof statements and state policies; report cold/warm latency distributions, memory, proof sizes, witness traffic, publication delays, failures and total operating cost. Unmatched guarantees are *not comparable* and missing measurements are *not measured*. The [evidence plan](docs/identity-evidence-plan.md) defines the required artifacts.

### 14. Authentication and presentation: *Normative*

**14.1 Two protocols, one identity.** A conforming wallet MUST support both presentation protocols: BRC-103 for BSV-native peer-to-peer mutual authentication and certificate exchange (ECDSA handshake per §8.1, over HTTP, NFC, or WebSocket), and OpenID4VP with SIOP for the W3C/eIDAS world. The same identity and credentials serve both; only the presentation envelope differs, and no re-issuance is required to move between them.

**14.2 Presentation request.** A relying party states what it needs (the required predicate set `P`, the minimum tier `t`, and whether unlinkability is required) as a presentation request (DIF Presentation Exchange / OpenID4VP query, or a BRC-103 certificate request).

*Scope derivation.* The presentation scope is **not** part of the request: `scope_RP` MUST be derived by the wallet, never accepted from the caller. A relying party that could choose its own scope string could collude with another to share one and receive identical `pid`s, defeating unlinkability by construction, since verifier identity is not otherwise an input to `pid = PRF(s, scope)`. Normatively: the wallet MUST compute `scope_RP = H_tag("bsv-scope-v1", canonical authenticated RP identifier)` (G.1), where the identifier is a stable identity the relying party authenticates during the §14.5 handshake: its `did:bsv` for BRC-103, or the registered client identifier under its trust scheme for OpenID4VP.

*RP authentication and accreditation.* **No §15.6 accreditation is required to be a relying party:** an ordinary RP proves control of its own `did:bsv` in the handshake, and because each RP's `did:bsv` is self-authenticating and distinct, per-RP uniqueness needs no shared registry (§10.7); §15.6 governs who may *attest* (issuers, certifiers, CDD custodians), not who may *request* a presentation. The wallet MUST reject a request whose asserted identity does not match the authenticated one, and MUST key the scope to that stable identifier, not to the RP's current keys, so RP key rotation does not silently re-scope pseudonyms. Two distinct relying parties thus present two distinct authenticated identities and receive uncorrelated `pid`s; the only way to share a scope is to present the *same* authenticated identity, i.e. to be cryptographically the same entity.

*Sector scopes.* Deliberate scope sharing across legal entities (a corporate group operating one user base) is permitted only as a declared *sector scope*: a set of `did:bsv` identities bound to one scope key by a signed, wallet-authenticatable group declaration, disclosed to the holder at consent time (§15.1).

*Proof generation.* The wallet then computes the scoped pseudonym and the zero-knowledge presentation proof (§10, §13) that satisfies the request with the minimum disclosure consistent with it (P1).

Before establishing the holder's relationship context, the wallet MUST validate an RP-signed request/challenge bound to its advertised stable identity and endpoint, or the corresponding authenticated OpenID request. It MUST NOT send a global holder identity as a bootstrap step. Candidate identity strings alone do not authenticate an RP. After verification it selects `scope_RP` and the isolated §8.2 context. Ordinary BRC-103 exchanges `identityKey` ([BRC-103 message specification](https://raw.githubusercontent.com/bsv-blockchain/BRCs/master/peer-to-peer/0103.md)); the holder's value MUST be `Q_RP`. BRC-52 certificate requests on the unlinkable path MUST be refused if satisfying them would expose a root-linked certificate or stable holder key; ZK presentations travel as profiled general payloads.

**14.3 Varying detail.** Disclosure granularity is set by the request and ranges over: a bare pseudonymous login (Tier 0 key control only, §12); a predicate-only proof (e.g. over-18, no identity revealed); a delegated-custody onboarding in which the relying party receives no attribute values at all, only a due-diligence attestation, anchor, and retrieval grant (§10.10); and full attribute disclosure where the holder consents (e.g. regulated onboarding revealing name and date of birth). The wallet MUST default to the least disclosure that satisfies the request and MUST obtain holder consent for each disclosure (§15).

**14.4 Channels and replay protection.** Presentations run over web (same-device redirect or cross-device QR / deep link), WebSocket or HTTP (BRC-103 over BRC-104), and NFC for in-person/proximity use (mdoc proximity or BRC-103 over NFC).

Every presentation proof MUST be bound to a fresh verifier-supplied challenge (nonce), and the transport MUST be mutually authenticated. The challenge MUST be single-use, time-boxed, and **derived from a transcript that pins the presentation scope, the verifier's identity, and the holder's per-RP presentation key** (for BRC-103, the session identity keys; for OpenID4VP, the protocol's native binding mechanisms: `client_id`, `nonce`, audience-bound response, signed request object or verifier attestation, and response-URI binding; OpenID4VP does not define generic TLS channel binding and none is assumed).

A bare random nonce prevents replay to the same verifier but not relay: without transcript binding, a malicious application holding a victim's valid proof can present it over its own authenticated session, so the party proving must be cryptographically the party authenticated.

**14.5 Mutual authentication and anti-phishing.** BRC-103 authenticates the relying party to the holder as well as the holder to the relying party. Before any disclosure, the wallet MUST show the holder the verifier's identity and accreditation and the exact attributes or predicates requested, so the holder can refuse an over-broad or unaccredited request (§15.1).

**14.6 Sessions and SSO without a correlation honeypot.** After a successful presentation a relying party MAY open a session keyed to the scoped pseudonym. SSO is supported through the SIOP / OIDC bridge, but it MUST NOT become a central correlation point: the identifier exposed to each relying party MUST be the pairwise scoped pseudonym (§9.1), and the design MUST prevent any intermediary from correlating a holder across relying parties beyond what the holder explicitly consents to. Self-issued (SIOP) presentation or direct relying-party verification SHOULD be preferred over a hosted identity provider that observes every login; where a hosted bridge is used, it MUST NOT retain cross-RP correlation data.

### 15. Consent, data rights, and governance: *Normative*

**15.1 Holder authorization and consent.** Every disclosure requires explicit, informed, per-disclosure **holder authorization**. This is a wallet-UX and data-minimisation requirement (the holder sees and approves each disclosure and MUST be able to decline), and it MUST NOT be conflated with GDPR Article 6(1)(a) *consent* as the relying party's lawful basis: the recipient's processing may instead rest on contract, legal obligation, legitimate interests, or a public task (§15.3, C.5), and statutory (e.g. AML) processing continues regardless of any optional consent.

Before disclosing, the wallet MUST present the verifier's identity, the attributes or predicates requested, the stated purpose, and any retention period. The wallet MUST keep a consent record (a consent receipt) of what was shared, with whom, and when, recording the holder's approval **separately from** the relying party's actual lawful basis (C.5); this receipt MAY be hash-anchored on-chain for non-repudiation without recording its contents (P12).

**15.2 Data minimisation and purpose limitation.** Requests MUST be satisfiable with the minimum disclosure; relying parties SHOULD request predicates rather than attribute values wherever a predicate suffices (e.g. over-18 rather than date of birth). A wallet MAY warn the holder of, or refuse, a request broader than its stated purpose.

Biometric matching **in the Tier-1 self-read** (the optional on-device liveness/face check, §12) MUST be performed on-device only, and that biometric data MUST NOT leave the holder's device. This on-device constraint is specific to the self-sovereign Tier-1 flow; it does **not** govern Tier-2/3 accountable proofing, which, under ETSI TS 119 461 v2.1.1 (§12), necessarily processes the face match, presentation-attack detection, and injection-attack detection at the accountable proofing service, under that service's own LoA-high controls, retention schedule, and Article 9 basis.

On-device processing is a safeguard, not a dispensation: where biometric data is used to uniquely identify a person, GDPR requires both an Article 6 lawful basis and an Article 9(2) condition (in this self-sovereign context, ordinarily explicit consent), and a deployment performing the optional face match MUST document both.

**EU AI Act (Regulation (EU) 2024/1689).** Biometric processing here is engineered to stay in the Act's lower-risk lane, and a deployment MUST keep it there. The Tier-2/3 proofing face match is **1:1 biometric *verification*** (confirming the holder is the person the document describes), which Recital 15 and Annex III(1) expressly **exclude** from the high-risk category reserved for *remote biometric identification* (1:N matching of many people, typically without their active involvement). Uniqueness in this design is anchored on the document-derived nullifier `n`, **not** on biometric 1:N matching (§8.4), so the enrolment registry performs no biometric identification.

Two limits follow and are normative: a deployment MUST NOT add 1:N biometric identification (e.g. face-dedup against a gallery) or **biometric categorisation by sensitive traits** (Article 5 prohibits the latter outright) without accepting the high-risk or prohibited status that triggers; and where any AI system nonetheless falls in Annex III, its obligations (risk management, human oversight, event logging, accuracy and non-discrimination/bias testing, technical documentation, post-market monitoring) bind the proofing provider.

Each deployment MUST classify its biometric components under the Act and record the result alongside the GDPR analysis above. The purely cryptographic presentation path (§10, §14) uses no biometric AI and is outside the Act's scope.

**15.3 Erasure versus immutability.** On-chain data MUST be limited to accumulator values, commitments, hashes and status anchors, never plaintext PII (P12). Personal data lives off-chain: in the holder's wallet, and in a relying party's store only after a consented disclosure. This is designed to support the argument that the chain's immutability does not conflict with the right to erasure: erasure operates on the off-chain copies, while the on-chain commitments are salted, one-way, and openable only with the relevant opening material. Whether such commitments are "personal data" is a contested legal question: the EDPB and national authorities have argued that a hash of personal data can remain personal data where it is re-linkable, so this position MUST be confirmed with data-protection counsel and rests on the high-entropy blinding required in §20.4.

One value is deterministic by construction and needs its own analysis: the enrolment-registry uniqueness tag (§10.7) is unsalted because that determinism is what enforces one-registration-per-document. It is re-linkable by a party holding chip data and is therefore treated as personal data; the EDPB's Guidelines 02/2025 on blockchain (final version, July 2026) apply the re-linkability reasoning to hashes and similar pseudonymous values and disfavour public-chain storage of such data unless necessary. The tag is accordingly **never written on-chain**: it is held off-chain by the multi-party registry operator set, access-controlled and rate-limited, and ceases to be queryable when the registration reaches a terminal state (Appendix F.3), giving it an ordinary erasable-data lifecycle, while only accumulator states and opaque record hashes are anchored.

A deployment MUST still carry the tag, the registry, and any on-chain anchoring in a data-protection impact assessment covering rights handling, international transfers, and the **necessity and proportionality of a public permissionless chain for each anchored object** (including whether a permissioned alternative would suffice, and which transaction metadata (funding, broadcaster, timing) could single out a holder), per those guidelines, rather than subsuming them under the salted-commitment argument. (Design rationale, not legal advice.)

Withdrawal of consent MUST be supported: when a holder revokes a consent grant, the relying party MUST cease the consent-based processing, delete the disclosed data *where consent was the lawful basis and no other basis or Article 17(3) exception applies*, and the corresponding credential or grant status MUST be updatable so the withdrawal is verifiable (§13.5).

Consent is not the only lawful basis this architecture serves (C.5): contract, legal obligation, and legitimate interests are equally available under Article 6, and erasure follows Article 17's grounds and exceptions rather than a blanket delete-on-withdrawal rule.

The canonical override is statutory retention, AML record-keeping under §10.10, where withdrawal blocks any *new* voluntary use but does not defeat compelled disclosure or retention during the legally mandated window (typically five years past the relationship's end). The consent receipt MUST record the actual lawful basis and any override explicitly; promising the holder an erasure right they legally do not have is worse than stating the limit.

**15.4 Data-protection roles.** Controllership depends on who determines purposes and means. A deployment MUST analyse wallet/recovery providers, registry operators, trust-root curators, overlays, broadcasters, CDD custodians, escrow and RPs actor by actor, including international transfers. Direct §10 presentations and private status retrieval aim to hide use from issuers. Delegated CDD is an explicit exception: custodian and escrow observe relationship provisioning (§10.10), and the custodian can correlate the holder across companies. These observations and their retention policy MUST appear in holder notices and privacy claims.

**15.5 Delegation and power of attorney.** A delegation or power of attorney (§9.4) is expressed as a signed, scope-limited, revocable Verifiable Credential, for example granting a named party authority over a defined domain (finance, real-estate, business, family, or general) for a bounded period. Delegated authority MUST be presentable with the same privacy properties as any other credential, and its revocation MUST be effective and verifiable (§13.5).

One limit is legal, not technical: a delegation credential is cryptographic *evidence of an asserted mandate*, not automatically a legally effective power of attorney; legal effect depends on jurisdiction, subject matter, formality requirements (some acts require notarisation or a qualified electronic signature), and revocation-notice rules. A deployment relying on delegations for legally significant acts MUST validate those requirements per jurisdiction and MUST NOT represent the credential alone as conferring authority.

One delegation type is profiled normatively: the **CDD retrieval grant** (§10.10, C.6). It uses a per-relationship holder key, with enrolment authorization checked privately by the custodian and a provisioning receipt countersigned by custodian and escrow. It binds company identity/encryption key, lawful triggers and the exact versioned artifacts. Its key and status handle MUST NOT be reused across companies. Revocation blocks voluntary release but cannot defeat statutory access or retention, which the grant MUST state.

**15.6 Governance of the trust framework.** Accreditation of issuers and certifiers (who may attest at which tier, and how that accreditation is published, audited, and revoked) MUST be governed by a defined trust framework. The framework MUST distinguish accreditation classes where the role differs materially; **CDD custodian** (§10.10) is one such class, since holding regulated identity records under split-key custody is a different undertaking, with different supervision, than attesting. For the regulated path this maps onto eIDAS Trusted Lists and qTSP supervision (§17). For the BSV-native path, the accredited-issuer registry SHOULD be maintained as an overlay-discoverable, on-chain-anchored list whose entries are themselves `did:bsv` identities, so that accreditation status is resolvable and revocable by the same mechanisms as any other credential.

**15.7 Data-subject rights (operational).** A deployment claiming GDPR alignment MUST define, actor by actor (§15.4), which party exposes each data-subject-rights interface and how it operates over off-chain and distributed state: Articles 13/14 notices, Article 15 access, Article 16 rectification, Article 18 restriction, Article 20 portability, Article 21 objection, and Article 22 (automated decisions / human review). It MUST also specify: how a rights request is authenticated **without exposing the root DID** (§7.7), for example via a scope-limited proof of control rather than DID resolution; how erasure reaches backups and replicas, not only the primary store; breach handling under Articles 33/34; and, where applicable, DPO designation and records-of-processing. A standards proposal need not reproduce the GDPR, but a compliance claim requires these interfaces to be assigned, not assumed.

**15.8 Minors and age assurance.** Age verification is a headline use case (§10.9, §12) and will routinely involve children, so a deployment offering it MUST address, in a dedicated profile: the applicable national age-of-digital-consent where consent is the basis; guardian authority and child-appropriate notices; data minimisation for failed or underage presentations (no surplus retention); avoidance of any persistent underage-status or denial identifier that could follow the child; and relevant platform, audiovisual-media, gambling, and national age-assurance rules. The unlinkable predicate pattern (over-18 without identity) is well suited to this, but the minimisation and no-persistent-identifier obligations MUST be met explicitly, not assumed from the cryptography. The EU reference point is Commission Recommendation (EU) 2026/1035 (non-binding), which asks member states to make a privacy-preserving age-verification solution available by 31 December 2026; the Commission's age-verification blueprint is aligned with the EUDI Wallet. Mapping the §10 predicate presentation onto the blueprint's proof-of-age attestation is left to that dedicated profile.

---

## Part IV: eIDAS interoperability profile (the maturity path)

![Figure 5 - eIDAS maturity path](diagrams/figure-5-eidas-roadmap.svg)

*Figure 5. The three-stage eIDAS maturity path. Each stage is independently useful and has an explicit exit gate; ambition and political dependency rise left to right.*

### 16. Stage 1, interop bridge: *Normative*

The least-ambitious, fastest stage: the BSV identity layer interoperates with the EUDI ecosystem without claiming qualified status. For travel and border use, Tier-1 credentials are additionally expressible as ICAO DTC Type 1 (§12), so one identity serves both eIDAS relying parties and DTC verifiers.

**16.1 Bridge roles.** A deployment MAY act in any of these roles, subject to the restriction on the intermediary role:

- *Relying party.* A BSV-native service accepts EUDI Wallet presentations (PID, QEAA, or EAA) over OID4VP and verifies them against EU trust anchors. To do so it MUST register in the Member State where it is established (eIDAS Art. 5b(1); CIR 2025/848, applying from 24 December 2026) and obtain the access certificate that EUDI Wallet Units use to authenticate it. Registration certificates are a separate artefact: under CIR 2026/1730, Member States must have them issued automatically and without undue delay after registration.
- *Intermediary.* A deployment that relays presentations on behalf of other relying parties is itself deemed a relying party (eIDAS Art. 5b(10)), registers as one, and MUST NOT store data about the content of the transactions it relays. This role cannot be combined with delegated CDD custody (§10.10) for the same flow.
- *Non-qualified attribute provider.* The layer issues attributes consumable by EUDI wallets as non-qualified EAAs. It MUST register as a non-qualified EAA Provider and SHOULD publish an attestation rulebook in the EU catalogue so relying parties can interpret its attributes.

**16.2 Format and protocol at the boundary.** Three layers MUST be kept distinct at the EU boundary, because they do not say the same thing (§19.1): the **binding implementing acts**, which since CIR 2026/1731 fix the credential encodings to the SD-JWT VC and ISO/IEC mdoc profiles of ETSI TS 119 472-1 (CIR 2024/2977 Annex; CIR 2024/2979 Annex II) and the presentation protocols to the profiles of ETSI TS 119 472-2 (CIR 2024/2982 Annex II), with multi-format issuance per CIR 2024/2982; the **ARF**, which adds architecture, high-level requirements and conformance material on its own release cycle; and this layer's **internal canonical model** (W3C VCDM 2.0, §11). A conforming bridge issues and presents in the encodings and protocols the acts require (§19.1-19.2), and MUST NOT treat ARF-only choices as legal requirements or vice versa. The BSV-native BRC-103 and keyring path (§14) is used only inside the BSV ecosystem.

**16.3 Trust direction.** At Stage 1 the layer trusts EU anchors to consume EU credentials, and asks EU relying parties to trust it only at the non-qualified level. It issues no PID and makes no qualified claim.

**16.4 What it buys and what it does not.** Immediate two-way interoperability with the EUDI ecosystem; but BSV-issued attributes carry only non-qualified weight in the EU, and unlinkability at the boundary is bounded by the EUDI formats (§19.4).

### 17. Stage 2, QEAA via a qTSP: *Normative*

Mid stage: BSV-anchored attestations gain EU-wide qualified status by being issued through a Qualified Trust Service Provider.

**17.1 The qualified route.** A Qualified Electronic Attestation of Attributes (QEAA) is issued by a qTSP under eIDAS supervision and listed on a national Trusted List aggregated into the EU List of Trusted Lists. For a BSV-anchored attestation to be qualified, the issuing entity MUST be, or operate under, a supervised qTSP, and the attestation MUST carry the `attestation_legal_category` value `QEAA`. Where the qTSP also performs the identity proofing behind the attestation, that proofing is assessed against ETSI TS 119 461 v2.1.1 (§12).

**17.2 Mapping BSV certifiers to Trusted Lists.** The BSV-native accredited-issuer registry (§15.6) maps onto eIDAS Trusted Lists: an issuer that is also a qTSP appears on both, and its on-chain registry entry SHOULD reference its Trusted List entry, so a verifier can resolve qualified status by either path: the EU Trusted List or the on-chain anchor.

**17.3 Lifecycle and revocation.** QEAAs MUST follow the ARF revocation rules: an Attestation Status List or Attestation Revocation List per the Commission technical specifications, or short-lived attestations (validity ≤ 24 hours) such that revocation is unnecessary. The privacy-preserving accumulator of §13.5 MUST be reconciled with these, either serving as or backing the status list, or replaced by short-lived re-issuance, without weakening private status checks (§10.6).

**17.4 Format.** A QEAA MUST be issued in an encoding satisfying the format baseline of the binding acts (SD-JWT VC or ISO/IEC mdoc in the ETSI TS 119 472-1 profiles, CIR 2024/2979 Annex II as amended by CIR 2026/1731), and additionally in the other encoding where the consuming ecosystem requires it. Because signatures are format-specific, this is **multi-format issuance by the qTSP** (each encoding signed in its own right, per CIR 2024/2982), never conversion of an existing signed credential (§19.1).

**17.5 What it buys.** EU-wide qualified recognition of BSV-anchored attributes: the chain provides the tamper-evident, privately-verifiable status substrate, while the qTSP provides the legal accountability eIDAS requires.

### 18. Stage 3, notified eID scheme at LoA High: *Normative*

The most ambitious stage: a BSV-based wallet is the technical vehicle of a Member State-sponsored eID scheme notified at level of assurance High and recognised for cross-border authentication.

**18.1 What notification requires.** A Member State notifies an eID scheme, which then undergoes peer review. LoA High requires identity proofing at the highest assurance, **either** in-person / supervised proofing (our Tier 3, §12) **or**, since **Commission Implementing Regulation (EU) 2026/798** (7 April 2026), a reinforced *remote* onboarding in which a substantial-level eID means is combined with additional remote procedures (**ETSI TS 119 461 v2.1.1**) so the whole meets the LoA-high requirements of Implementing Regulation (EU) 2015/1502, together with key protection in a certified secure cryptographic device and conformity with the EUDI Wallet certification scheme defined by the implementing acts. The remote route means a notified High-assurance scheme need not force physical presence, which materially widens the wallet's onboarding design space (§12 Tier 2).

**18.2 BSV mapping.** Stage 3 requires EUDI Wallet certification, including applicable WSCD and Wallet Unit Attestation requirements, and PID issued under Member State authority. Identity proofing MUST satisfy High through Tier 3 or the reinforced Tier-2 remote path of §18.1; the complete scheme, including custody and recovery, must be assessed. Software-with-hardware-wrapping (§8.11) is not automatically a certified WSCD. A notified scheme requires Member State sponsorship.

**18.3 Assurance mapping.** Tier 0 sits below Low; Tier 1 is comparable to Low (informally, see §12); Tier 2 targets Substantial; Tier 3 targets High. A notified scheme carrying PID at LoA High corresponds to Tier 3 for in-person proofing, or to a CIR 2026/798-reinforced Tier-2 remote flow that reaches High without physical presence (§18.1).

**18.4 Sponsorship and timing.** Stage 3 is a long-term objective requiring Member State sponsorship and formal certification. This profile defines the technical conformance target; it does not assert a timeline. Stage 3 is the destination, not the entry point; most adoption begins at Stage 1.

**18.5 Open strategic risk (informative).** Acceptance of public-ledger anchoring within a certified, notified scheme remains an external governance and certification dependency. Accumulator states and one-way hashes limit disclosure but do not establish legal acceptance, data availability or secure hardware execution. A deployment must demonstrate its actual §8.11 custody boundary and complete recovery/proving path; the baseline software profile does not imply EUDI certification. Stages 1-2 have separate, narrower conformance gates.

### 19. Format and trust interoperability: *Normative*

Stages 1-3 require the following format, protocol, and trust mappings.

**19.1 Credential-format mapping.** The canonical internal model is the W3C VC, data model 2.0 (§11).

*Legal baseline.* CIR 2026/1731 (in force since 11 August 2026) replaced the format baseline. **PID** is now encoded in **SD-JWT VC** and **ISO/IEC mdoc**, per clauses 5 and 6 of ETSI TS 119 472-1 (CIR 2024/2977 Annex, section 4), and electronic attestations of attributes (EAA/QEAA) follow the same ETSI TS 119 472-1 profiles (CIR 2024/2979 Annex II). **W3C VCDM is no longer a binding encoding**: the amending act's recitals expect wallets to support it once W3C VCDM profiles are available, noting its role as a reference format in the education sector. Because the binding profiles cover both encodings, a conforming bridge MUST implement SD-JWT VC and mdoc in their ETSI TS 119 472-1 V1.2.1 profiles, whichever one a given counterparty or attestation uses. The earlier **VCDM 2.0 → 1.1 issuance profile** (down-conversion of the canonical model to a 1.1-conformant credential, issued and signed as such) is no longer needed at the EU boundary; a bridge MAY keep it for ecosystems that consume W3C VCDM until EU VCDM profiles exist.

*Issuance mechanics.* an issuer-signed credential cannot be "exported" between these formats with its signature intact; each format signs its own encoding. Cross-format availability is achieved by **multi-format issuance** (the issuer signs each required encoding, per CIR 2024/2982), by issuer-mediated re-issuance, or by a separately signed wrapper whose trust chain is stated; a bridge MUST NOT present a re-encoded credential under the original signature's authority.

**19.2 Protocols.** Issuance MUST use OpenID4VCI and presentation MUST support **OpenID4VP 1.0 under HAIP 1.0** (both now final specifications), pinning the supported client-identification, request-signing, DCQL query, response-encryption, and verifier-attestation modes rather than leaving them open. Since CIR 2026/1731 the presentation side is binding: CIR 2024/2982 Annex II adopts the two presentation profiles of ETSI TS 119 472-2 V1.2.1, OpenID4VP under HAIP and an ISO/IEC mdoc profile (ISO/IEC 18013-5 for proximity, ISO/IEC 18013-7 Annex C for API-mediated remote presentation). A bridge SHOULD also support the ISO/IEC mdoc profile. On the web, API-mediated presentation runs through the W3C Digital Credentials API, which Chrome 141 and Safari 26 ship; browser platforms reportedly differ in which of the two profiles they expose through it (Safari mdoc only, per developer documentation), so a web-facing verifier SHOULD implement both. Under the amended CIR 2024/2982 the wallet still authenticates the relying party's access certificate itself, without delegating that to an operating-system browser or other intermediary application. These are the EU-boundary mode of the dual-protocol presentation layer (§14); the BRC-103 mode is used only within the BSV ecosystem. Response encryption follows HAIP's ECDH-ES on P-256 and so stays classical (§8.12, §20.8).

Format and protocol conformance, even with a qTSP relationship, does **not** by itself establish EUDI Wallet conformity. A full conformance profile must additionally address, as applicable: wallet-relying-party registration and access certificates; Wallet Unit Attestation and WSCD binding; transaction logging; user erasure-request and per-presentation approval interfaces; reporting of relying parties to supervisory authorities; alternative access for users who do not adopt a wallet; data separation and unobservability; and certification and vulnerability-management duties (§18.2). These MAY be phase-gated (§23), but a deployment MUST NOT imply that format support, OID4VCI/OID4VP, and a qTSP relationship alone constitute EUDI conformity. ARF v3.0.0's functional conformance framework (conformance.eudi.dev) publishes test cases for wallet solutions; relying-party counterparts, once published, belong in the Phase-2 interoperability gate (§23).

**19.3 Trust anchoring.** EU trust is established through Registrar registration, access certificates, and trust lists: Trusted Lists (ETSI TS 119 612) and, since ARF v3.0.0, Lists of Trusted Entities (ETSI TS 119 602), both of which the ARF requires wallets, relying parties and issuers to support for retrieving trust anchors; BSV-native trust through the on-chain accredited-issuer registry (§15.6). The profile MUST let a verifier resolve an attestation's trust by either path, and an on-chain registry entry SHOULD reference the corresponding Trusted List entry where one exists. Interoperability is credential-and-trust-list-level, not DID-method-level: a verifier in another ecosystem (e.g. EBSI/`did:ebsi`, a national eID scheme) trusts a presented attestation via its Trusted List or a bridge issuer, not by resolving the holder's `did:bsv` root in that ecosystem's method (§7.1). A deployment targeting such an ecosystem MUST state which bridge or cross-certification carries trust across the boundary.

**19.4 Unlinkability reconciliation.** The Regulation mandates unlinkability in principle: Recital 14 calls for integrating privacy-preserving technologies such as zero-knowledge proof, and the technical framework forbids any party from obtaining data that lets transactions be tracked, linked, or correlated without the user's authorisation. The ARF's own definition of full unlinkability (no party, including a provider colluding with a relying party, can tell that disclosed attributes describe the same user) coincides with the §10 goal.

As of 2026 the ARF has acted on this: zero-knowledge proof is now a dedicated discussion topic (Topic G, which references ETSI TR 119 476 and names BBS+, the pairing-free ECDSA-compatible BBS#, zk-SNARKs, and ECDSA-based anonymous credentials), with high-level requirements consolidated into Annex 2 (Topic 53, alongside the pseudonyms Topic 11). Two of those requirements are directly germane: a ZKP scheme is expected to generate proofs over PIDs and attestations *already issued* in ISO/IEC 18013-5 or SD-JWT VC form, and ZKP interactions MUST NOT enable tracking or linkability.

Deployment has three limitations. First, deployment is deferred: ZKP support is expected only *after* the December 2026 launch, so the live baseline (SD-JWT VC, mdoc) is linkable and reaches verifier-unlinkability only by issuing single-use credentials in batches, at operational cost. Second, the ARF's leading ECDSA-compatible candidate, BBS#, requires per-presentation interaction with the issuer (linear scaling), whereas the §13 path supports offline, non-interactive unlinkable presentation. Third, the recent relaxation of device binding from mandatory to recommended eases anonymous-credential deployment but does not change the launch baseline.

This profile therefore: (a) for the EU baseline path, emits act-baseline SD-JWT VC / mdoc, accepting their linkability or using batch issuance; and (b) offers the §13 Layer C/D zero-knowledge path, on the BBS suite of Appendix G, as the privacy-preserving option aligned with Recital 14 and the Annex 2 ZKP requirements.

Those requirements describe proving over PIDs and attestations *already issued* as SD-JWT VC or mdoc (SHA-256 salted-disclosure structures under ECDSA signatures). This profile's suite cannot do that: Sigma proofs over BBS do not verify ECDSA signatures or SHA-256 digests, and the only SNARK in the profile is the passport enrolment circuit (F.2). The EUDI bridge is therefore **re-issuance**. The holder presents the PID or attestation in its linkable baseline form to an accountable issuer acting as a registered relying party (§16.1), which issues a BBS credential over the holder's existing `s`, `holderBinding` and, where applicable, `n` through issuance-linking (G.R2). Later presentations of that credential are unlinkable across relying parties; the re-issuance itself is visible to that issuer. Zero-knowledge presentation directly over ARF-issued formats is left to the ARF's own track (Topic G, BBS#), and this profile does not claim to be a ZK presentation layer for ARF-issued credentials.

The EU's own technical specification on ZKP (TS4) states that *no existing ZKP approach can be deemed fully suitable or mature enough for direct integration into the EUDI Wallet*, citing standardisation gaps, absent HSM/secure-element support for pairing-friendly curves, and issuer-interaction burdens. The pairing-curve objection applies to this suite directly: BLS12-381 secrets and proofs run in application memory on current phones (§8.11). The re-issued BBS path targets issuer-independent unlinkability after Phase 1; Phase 0 and baseline-format presentations do not provide it. No current production-conformance claim is made (§23).

**19.5 Revocation reconciliation.** The privacy-preserving accumulator (§13.5) MUST map onto the ARF Attestation Status List / Attestation Revocation List, or be replaced by short-lived (≤ 24-hour) attestations; unlinkable revocation under collusion remains an active research area and a candidate contribution.

**19.6 Trust model (informative).** Public-chain anchoring provides shared checkpoint evidence. Enrolment, trust-list curation and DID/device-state completeness still depend on accountable operators. Appendix F's baseline is a named controller with multiparty authorization/audit, not decentralized consensus. At the EU boundary, registration, access certificates and Trusted Lists supply their own trust framework.

**19.7 Pseudonym reconciliation (CIR 2024/2979 / ARF Topic 11): *Normative*.** The EU gives wallet pseudonyms a specific legal-technical meaning: Commission Implementing Regulation (EU) 2024/2979 Annex V designates W3C WebAuthn (Level 2) as the technical specification for pseudonym generation, and the ARF handles pseudonyms as Annex 2 Topic 11, which also develops scope-rate-limited pseudonyms whose cryptography is expected to be standardized by a recognised standardisation body.

The scoped pseudonym `pid` (§10) is not a WebAuthn pseudonym, so a Stage-1/2 bridge MUST NOT claim that `pid` implements the CIR 2024/2979 pseudonym requirement. A conforming bridge runs dual-stack: WebAuthn-based pseudonyms for the EU legal obligation (aligning naturally with the §8.8 authenticator binding), and `pid` for the zero-knowledge path. Topic 11's scope-rate-limited-pseudonym track is the potential convergence point for `pid` and SHOULD be tracked, noting that its standardisation-body requirement is not satisfied by a BRC alone.

---

## Part V: Closing

### 20. Security and privacy considerations: *Normative (requirements); Informative (analysis)*

**20.1 Threat model.** The adversaries of concern are: colluding relying parties seeking to correlate a user; an issuer or attestation source colluding with relying parties; a network observer; a thief of a holder's keys or device; a holder attempting to present a stolen or copied credential; and a compromised trust anchor (a CSCA, an issuer/qTSP, an accumulator manager, or the enrolment circuit's setup).

**20.2 Correlation and linkability.** The §10 privacy target requires hidden credential/device identifiers and isolated relationship authentication contexts across the **whole** transcript. A stable wallet `identityKey`, grant key or status handle defeats it even when `pid` differs. Phase-1 tests MUST pool BRC-103/BRC-104 and presentation transcripts from colluding RPs, including failures and certificate responses. The guarantee is scoped to distinct authenticated RP identities; colluders sharing an identity, or obtaining identifying disclosures, are outside it. Network metadata remains exposed unless mitigated by appropriate relays, timing controls and witness-retrieval privacy. EU baseline formats retain their own linkability. The CDD custodian observes relationship provisioning and can correlate companies (§10.10), so that profile has no privacy guarantee against custodian-RP collusion.

**20.3 Key and device compromise.** Device-only compromise is contained for future authentication by removal from the current DID/device state and enforcement of §10.3(g), within the accepted freshness window. It is not contained if the verifier checks only DID status without device-allowlist membership, if the device can re-authorize itself, or if control keys were also compromised. Retained `s` still permits pseudonym correlation. Root/control-secret exposure requires the separate §8.10 recovery and migration path and may cause DID deactivation or service disruption. Custody claims MUST name a §8.11 profile; hardware wrapping and local biometric approval do not imply that software proving keeps secrets out of application memory.

**20.4 Commitment confidentiality.** Any on-chain commitment MUST be blinded with high-entropy salt so it cannot be brute-forced or dictionary-attacked back to its inputs. This matters most for the personhood nullifier `n`, which is recomputable by anyone who has read the passport chip and therefore MUST never be committed or published on-chain except as a salted, one-way value. The one value derived from `n` that is deliberately unsalted, the enrolment-registry uniqueness tag (§10.7), is for exactly that reason held **off-chain** by the registry operator set and never anchored (§15.3); it is a confidentially-held record field, not an exception to the on-chain blinding rule.

The SOD-hash input to `n` (§8.4) makes it infeasible to dictionary-attack from photo-page data alone, but chip readers recompute it trivially; genuine entropy comes only from the presentation secret `s` (§8.4). Treating `n` as if it were secret is the failure mode to avoid.

**20.5 Replay and transfer.** Presentations MUST bind the fresh, single-use verifier challenge, authenticated scope, relationship key and accepted accumulator states, and prove current device authorization (§10.3(g), §14.4). Verifiers MUST enforce those bindings and expiration/replay rules; a nonce without device authorization is insufficient. Credential copying alone cannot authorize presentation, but deliberate lending and live forwarding by a cooperating authorized holder remain possible (§11.6). Presentation uses cryptographic control rather than a live biometric; this does not repair fraudulent enrolment or a compromised device. Proofs may be re-randomizable, so proof bytes MUST NOT be used as an identifier, deduplication key or anti-replay handle.

**20.6 Revocation freshness.** Status checks have latency bounded by resolver/accumulator synchronisation; a revoked credential could be accepted within that window. Deployments MUST state an acceptable freshness window and SHOULD prefer short-lived attestations where the window must be tight (§17.3, §19.5).

**20.7 Trust-anchor compromise.** A compromised CSCA or issuer undermines the credentials it authenticated. Containment requires explicit invalidation of affected credentials or enrolment entries and propagation into accepted accumulator states; removing a trust-list entry alone does not automatically invalidate an amortized registration proof. A deployment MUST define that propagation and its latency. A compromised setup for the enrolment SNARK (F.2, G.R8) can permit forged enrolments; where that circuit uses a trusted setup it MUST have a multiparty ceremony and an audited lifecycle. Presentation proofs need no setup. A compromised issuer key or accumulator trapdoor permits forged credentials or membership without a published trace (G.5).

**20.8 Residual limits.** Tier-1 binding is self-asserted: a lost or stolen passport could be self-read by another party, so Tier-1 personhood and uniqueness resist casual abuse, not determined impersonation (§§10.7, 12). The enrolment race is the sharp instance: whoever enrols a document first holds its registration, and Tier 1 cannot distinguish the rightful holder from a thief; the normative remedy is accountable eviction by a Tier-2/3 proofing event (§12), not adjudication at Tier 1.

A party holding chip data can also test whether a document has enrolled at all, by recomputing the deterministic tag and querying the registry for it, but only with registry query access, since the tag is held off-chain, access-controlled and rate-limited (§10.7, §15.3); the residual leak is gated on that access, not open to any chip reader.

*Post-quantum limits.* A party able to compute discrete logarithms breaks the following. Only the first two can use data recorded before the break:

- *Encrypted data.* Ciphertext recorded before a path adopts hybrid key agreement (§8.12) can be decrypted later. OpenID4VP responses and mdoc sessions stay on the EU and ISO baselines' classical encryption until those baselines change.
- *Pseudonyms.* BBS signatures, accumulators and the `pid` construction rest on discrete-log and pairing assumptions over BLS12-381. Such a party recovers `s` from any stored `pid` (G.R3) and can then link every pseudonym of that holder, including those collected before the break: relying-party databases are a harvest-now, link-later exposure. Mandala's archived tracing ciphertexts carry the same exposure (its open item C-5). Migration is by epoch re-issuance onto a successor suite with a fresh `s` (G.8); it protects future pseudonyms, not stored ones.
- *Credentials and devices.* Such a party can forge BBS credentials from an issuer's public key and recover each device secret `d` from the `D` the DID Document publishes (B.2). Together with `s`, that is full impersonation of the holder.
- *DID control.* `did:bsv` puts the subject's and controller's secp256k1 keys in the locking script of every chain output except revocation, so the keys are public from creation and such a party could forge control signatures and take over a DID. Key rotation (§7.4) does not help while every successor key is also secp256k1. Hash-based control locks need a change to the `did:bsv` method itself; a draft for the method's owner is in [docs/proposals/did-bsv-pq-control.md](docs/proposals/did-bsv-pq-control.md).
- *Document and issuer signatures.* Passport CSCA and Document Signer keys are RSA or ECDSA, so such a party could forge passport data, and Tier-1 enrolment would accept it whatever proof system checks it. ICAO is specifying post-quantum algorithms for Doc 9303 but has published no migration timeline. Tier-2/3 issuers that sign with ECDSA, and the EU baseline formats (§19.1), are classical in the same way until their own baselines move.
- *Relationship and transaction keys.* BRC-103 relationship keys and BSV transaction keys are secp256k1 and as public as the DID keys. Forging one impersonates one relationship or spends one output, a smaller impact than DID takeover.

*Accountability limits.* Cross-relying-party unlinkability (§10) is deliberate, and it means the protocol cannot trace a malicious actor *across* services: within one relying party a `pid` is stable and bannable, and Tier-1 registry uniqueness bounds a person to one active enrolment per document, but a determined abuser can reset `s` through permitted replacement/re-registration and present a fresh `pid` even at the same service, and a second lawful document (renewal or dual citizenship, §12) yields a fresh `n`.

Accountable linkage exists only through explicit, scoped channels: per-RP `pid` banning, accountable Tier-2/3 eviction (§12, F.6), and, for regulated contexts, the delegated-CDD retrieval path (§10.10). The design deliberately provides **no** general cross-service de-anonymization. A deployment that needs lawful traceability for abuse outside the AML path (fraud rings, coordinated abuse, court-ordered disclosure) MUST add it explicitly as an *optional* mechanism (for example a linking key escrowed under a threshold of independent parties and openable only on documented due-process authorization), MUST disclose it to holders, and MUST NOT make it a silent default; equally, the *absence* of such a mechanism MUST NOT be represented as making the system immune to abuse. This tradeoff is one regulators will weigh directly (§18.5).

### 21. Reference implementation and conformance: *Normative*

**21.1 Reference stack.** A reference implementation SHOULD build on the existing BSV TypeScript stack: the SDK wallet client and BRC-103 authentication, BRC-52/53 certificates, the `did:bsv` resolver (overlay/Teranode-native, with WhatsOnChain as a driver, §7.6), and a zero-knowledge module exposing the §13 layers on the Appendix G suite (BBS with blind issuance, Sigma composition, pairing accumulators and range proofs over BLS12-381) plus a commit-and-prove SNARK toolchain over the BLS12-381 scalar field for the ICAO enrolment circuit.

**21.2 Conformance vectors and negative cases.** Before release, each profile MUST pin its suites, domain tags, serialization and policy inputs with positive and negative vectors. These are deliverables; this repo does not contain a production conformance implementation. Coverage MUST include:

- ECDSA/BRC-42 and isolated §8.2 derivation; pooled BRC-103/BRC-104 transcripts must expose no common parent identity key, hidden device key or root-linked certificate.
- The G.2 credential types: message layout, headers, generators, blind issuance, issuance-linking (G.R2), holder-DID binding, attributes/expiry, `pid` (G.R3), canonical scalars, date and domain-tag edge cases. Reject mismatched holder bindings, cross-type substitution, zero and out-of-range scalars, and blind commitments not linked to an active credential.
- Current device authorization: reject removed, expired or unlisted devices, stale accumulator states, deactivated DIDs, wrong relationship keys, altered nonce/predicate/state bindings, `s` alone and attempted device self-authorization.
- F.2 enrolment: accept supported AA; reject forged CA-only transcripts, wrong AA keys/documents, reused or colliding truncated challenges under the pinned AA policy, wrong operations/tags/commitments, a blind commitment not linked to the enrolment proof (G.R8), expired documents and unsupported algorithms. Reduced-assurance records must fail requests requiring AA.
- Registry concurrency, atomic replacement, crash/fork recovery and freshness. Duplicate live tags fail in one domain. Test that permitted fresh-secret replacement/re-registration changes `pid`; ban persistence/lifetime uniqueness is not implied. Independent issuers cannot satisfy a cross-provider uniqueness claim without an approved common domain.
- Handover: accept the exact finalized transition and current destination; reject unrelated valid credentials, same-tag commitments without an authorized transition, wrong old accounts, stale/forged receipts, replay, occupied destinations and unauthorized destination devices. Skipped transitions require a verified contiguous chain if that extension is implemented.
- Hybrid key agreement (§8.12): combiner vectors, per-relationship ML-KEM key derivation, and rejection of classical-only encryption to a party with a published hybrid key, substituted ML-KEM keys and mismatched suite labels.
- CDD: relationship key/status/share separation and complete receipt binding; reject invalid signatures, substituted record versions/anchors/locators, malformed resolution payloads, wrong recipient keys/shares, a substituted ML-KEM key or ciphertext, expired/replayed receipts and unavailable escrow. Test company-plus-escrow recovery and trigger/status semantics. Custodian observation is expected and disclosed.
- Custody: actual import/export, memory exposure, provisioning, control separation and recovery boundaries; software fallback changes the declared profile. Threshold proving needs its separate audited suite.
- ES256K VC-JOSE-COSE, private credential status, SD-JWT VC and mdoc in their ETSI TS 119 472-1 profiles, VCDM 2.0→1.1 issuance where a deployment keeps it (§19.1), and EU-boundary interoperability. No component may index or deduplicate by proof bytes.

**21.3 Conformance suite.** A multi-language conformance runner (at minimum TypeScript and Go, mirroring the existing BSV conformance framework) MUST validate an implementation against the vector corpus, and MUST include EU-boundary interoperability tests for OID4VCI/OID4VP under HAIP, and for the ISO/IEC mdoc presentation profile where implemented, against the EUDI reference implementation and, where possible, a Large-Scale Pilot.

**21.4 Reference flows.** The implementation SHOULD demonstrate, end to end: Tier-1 self-read passport onboarding; a predicate-only presentation (over-18) with an unlinkable pseudonym; a Tier-2 issuer/QEAA issuance; and a Stage-1 bridge presentation to an EU relying party.

**21.5 Openness.** The specification, vectors, and reference implementation SHOULD be published openly within the BSV open-source ecosystem so that conformance is independently checkable.

**21.6 Evidence plan (informative).** The [identity evidence plan](docs/identity-evidence-plan.md) maps the existing requirements to observable inputs/outputs, lifecycle failures and three acceptance scenarios: cross-RP age predicates, removal of a device retaining `s`, and recoverable CDD provisioning. These scenarios supplement §21.2; all are unexecuted. The [reuse decision record](docs/adr/0001-private-credential-reuse.md) tracks pending component choices. Neither document substitutes for the normative proof statement or release gates.

### 22. Comparison: *Informative*

This proposal combines established private-credential techniques with BSV control, authentication and anchoring. Its contribution is a specified conformance profile: isolated relationships, tiered assurance, current-device authorization, receipt-bound recovery and optional delegated CDD custody. This is a description of the proposed integration, not a claim to have invented private credentials or demonstrated superiority. The full private profile remains subject to the Phase-1 gate.

#### 22.1 Comparison scope and evidence

Credential frameworks, identifier methods and operated verification services solve different parts of the problem. EUDI is the interoperability target in Part IV; its baseline-format and ZK paths retain the separate limitations in §19.4. AnonCreds already supplies unlinkable selective disclosure and predicates in the Indy ecosystem. ION/Sidetree supplies Bitcoin-anchored identifiers with off-chain data; credentials and KYC are application layers above that method. In online federated login, an identity provider observes the authentications it mediates (§14.6); verified KYC and credential portability depend on the deployment, not simply on whether the provider is centralized.

Evidence labels apply to a named capability and configuration:

| Label | Evidence required |
|---|---|
| Specified | A defined requirement; implementation is not implied. |
| Implemented | Identifiable code and revision covering the capability. |
| Tested | Reproducible results for the named cases and configuration. |
| Independently reviewed | A report identifying the protocol/code revision and review scope. |
| Externally accepted | Applicable agreements, certification or supervisory acceptance. |
| Experimental / deferred | Outside production claims, with prerequisites stated. |

The full BSV profile is specified; composed implementation, testing and independent review remain outstanding. Evidence for a primitive does not satisfy §21 or establish external acceptance. Performance is not measured for the complete profile (§13.8).

#### 22.2 Privado ID / iden3

The following observations were checked on 11 September 2026. Privado ID is a toolkit built on iden3; the Billions services in §22.3 are separately scoped. Documentation supports capability claims, not an audit of every application or its defaults. [Privado introduction](https://docs.privado.id/docs/introduction/).

| Dimension | Proposed BSV profile | Privado ID / iden3 evidence |
|---|---|---|
| Credential queries | Credential-backed predicates within the complete §10 statement; specified. | Published credential-query circuits and tooling. |
| Relationship privacy | Authenticated RP scopes, hidden root/device identifiers and isolated BRC contexts required. | Private profiles supported; the wallet API also describes a reusable general profile. |
| Same-RP continuity | Stable `pid` while `s` is unchanged. | Profile reuse and optional link/nullifier scopes depend on configuration. |
| Issuer visibility | Conditional issuer-set hiding is a `SHOULD` (§§10.5, 13.4). | The inspected V3 entry point has public `issuerID`; this is not itself a global holder identifier. |
| Status | Private current credential and DID/device checks required, with updater and freshness assumptions. | RHS publishes tree data for status proofs; availability and retrieval privacy need deployment analysis. |
| Uniqueness | One active registration per document/domain at Tier 1, with reset and renewal limits. | Scoped nullifiers can identify repeat use; they do not by themselves deduplicate people or documents. |
| Verification | RP verifies off-chain; BSV anchors state evidence. | Documented off-chain and on-chain verification paths. |
| Devices and recovery | Separate control/device authority and exact-transition handover specified. | Identity/profile tooling exists; equivalence to these requirements is not established here. |
| Delegated CDD | Optional countersigned custody and recoverable-record workflow (§10.10, C.6). | An equivalent complete public workflow was not identified in the sources reviewed. |

Sources: [circuits](https://docs.privado.id/docs/verifier/circuits/), [wallet profiles](https://docs.privado.id/docs/category/profile/), [identity-wallet API](https://docs.privado.id/docs/js-sdk/js-sdk-components/identity-wallet/), [RHS](https://docs.iden3.io/services/rhs/), and [pinned V3 entry point](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/credentialAtomicQueryV3.circom).

The inspected [off-chain V3 circuit](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/offchain/credentialAtomicQueryV3OffChain.circom) also outputs `userID`, `merklized`, `issuerState`, `linkID`, `nullifier` and `operatorOutput`. Their lifetimes and scopes, optional revocation checks, enclosing authentication and state validation matter to a deployment comparison. A verifier must enforce any repeated-use policy; a nullifier alone does not prevent reuse. Neither toolkit capability nor this paper's requirements prove full-transcript privacy.

Version evidence also needs care. The [V3 beta page](https://docs.privado.id/docs/verifier/v3-circuit/) carries a setup warning, while [circuits v2.0.0](https://github.com/iden3/circuits/releases/tag/v2.0.0), published 15 January 2026, is described as the "V3 trusted setup version" and notes outstanding Universal-circuit work. The release commit is `62b65d3cca3c07efc8269f8da56b21fa7dec650a`; source observations above use `360715607a240041f49eb46c543fc450051c4cb7`. Neither the warning nor the release establishes the setup/key provenance, audit coverage or deployment status of a selected application. Those evidence items remain unverified here.

#### 22.3 Billions services and regulated use

Billions' [privacy policy](https://billions.network/privacy-policy), version 2.1.0 dated 28 April 2026, describes PoU liveness and 1:N facial-template comparison through idOS. Its template-retention provisions refer to credential validity up to five years, with withdrawal and deletion conditions. This is a service-policy declaration, not a measured deduplication guarantee. Its [July 2026 Stable.xyz announcement](https://billions.network/blog/billions-network-x-stable-xyz-verified-identity-for-the-agentic-economy) also markets an agent-linked identity flow without biometrics. The sources do not settle whether different service scope or inconsistent descriptions explain that tension; neither property should be generalized to the whole framework.

This proposal separates authentic document data, accountable holder-to-document matching and duplicate-enrolment control (§§10.7, 12). Tier 1 does not match the human to the document. Higher tiers add proofing, but cross-document/person uniqueness needs a governed issuance domain. Renewals, multiple documents, deletion and fresh-secret resets prevent a permanent one-person/one-account or ban-continuity claim. A scoped cryptographic nullifier and a provider's biometric deduplication process are different mechanisms.

The optional CDD profile specifies relationship anchors, grants, countersigned provisioning and independently recoverable snapshots. Custodian and escrow observe provisioning; full identity disclosure and the stated collusion cases limit unlinkability. The company's responsibilities and external acceptance conditions remain those in §§10.9-10.10 and C.6. Failure to identify an equivalent public competitor workflow is not evidence that one cannot be built.

Both projects describe European integration work. The [Telefónica Tech partnership announcement](https://billions.network/blog/telefonica-tech-partners-with-privado-id-to-drive-adoption-of-private-compliant-digital-identities) is evidence of activity, not blanket certification. For this proposal, format/protocol interoperability, RP trust acceptance, qualified issuance and national-scheme certification are separate targets with the external gates in Part IV. No new legal validation follows from this comparison.

Billions also advertises [agent identity](https://billions.network/blog/billions-know-your-agent). This revision retains §3's narrower scope. Agent and organizational profiles remain future work requiring their own authorization, delegation, revocation and governance rules.

#### 22.4 Ledger and application boundaries

BSV integration uses publicly anchored state with declared controller, updater, availability and audit assumptions. SPV establishes transaction inclusion, not latest-state completeness or truthful admission; F.5's accountable controller is the baseline, and a BFT deployment needs a separate specification. Credential proofs remain off-chain (§13.7). An application claiming identity-gated asset enforcement needs a specified component that binds the verification result to the exact transaction/action, with freshness, replay policy and any additional authority identified. This comparison supplies no such adapter and makes no claim that the full §10 proof executes in Bitcoin Script.

#### 22.5 EUDI relying-party services

§§22.2-22.3 compare private-credential stacks. The Stage-1 relying-party role (§16.1) faces a different set of providers: services that let a relying party accept EUDI Wallets, often alongside national eIDs, through one integration. The following observations were checked on 2 November 2026 from vendor pages and trade press; they describe announced offerings, not audited capabilities.

| Provider | EUDI offering | Evidence |
|---|---|---|
| Signicat | eID and Wallet Hub, launched 22 April 2026: one API for 35+ national eIDs and the EUDI Wallet, on a network reporting 500M+ transactions a year | [launch coverage](https://www.biometricupdate.com/202604/signicat-digital-id-wallet-hub-aims-to-ease-organized-chaos-of-eu-transition) |
| IDnow | Trust Platform, launched June 2026: identity-verification orchestration with EUDI Wallet onboarding through one integration; qualified trust services through a QTSP subsidiary | [launch coverage](https://www.biometricupdate.com/202606/idnow-launches-trust-your-customer-platform-for-eus-regulated-businesses), [product page](https://idnow.io/solutions/identity-verification/eudi-identity-wallets/) |
| eID Easy | eID and Wallet Hub: OpenID Connect access to national eIDs and EUDI wallets; documented as beta, sandbox only | [documentation](https://docs.eideasy.com/oidc) |
| walt.id | Open-source (Apache 2.0) verifier for eIDAS 2 relying parties, covering registration and access certificates | [eIDAS 2 verifier](https://walt.id/eidas2/verifier) |
| sproof | Credible middleware, a single interface to the member states' wallets, offered through an Austrian EUDI consortium; sandbox from autumn 2026 | [consortium announcement](https://www.trendingtopics.eu/sproof-startet-eudi-konsortium-fuer-digitale-identitaeten/) |

Between them, these services target what the Stage-1 bridge needs in the baseline formats: registration, access certificates, SD-JWT VC and mdoc verification, and protocol handling. Some are in production and some still in sandbox. For that plumbing this proposal adds nothing. What it adds at the EU boundary is the §10/§13 unlinkable path, which sits outside the baseline formats these services verify (§19.4). A provider that relays presentations for its customers is an intermediary under eIDAS Art. 5b(10), with the storage restriction in §16.1.

### 23. Roadmap and phasing: *Informative*

Delivery is phase-gated and aligned to the eIDAS calendar: national EU Digital Identity Wallets are due by late December 2026, with real-world rollout lagging into 2027, and relying-party registration applies from 24 December 2026. The AMLR applies from 10 July 2027, which matters for the Phase-2 CDD gate. Private relying parties that use strong authentication must accept wallets on user request from 24 December 2027 (§2). Each phase has an explicit exit gate.

**Phase 0, foundations.** Implement DID control/resolution, declared software custody, isolated BRC-103 relationship contexts, baseline-format credential exchange and document-authenticity self-read. This phase does not implement the full §10 proof, safe private device revocation, registry-backed freshness or unlinkability. *Gate:* derivation/transport vectors and key-handling review, with explicit capability declarations. It is preparatory work for Stage 1, not evidence of full bridge conformance.

**Phase 1, predicates and unlinkability.** Implement the complete §10.3 statement, including current DID/device authorization, the accountable registry, supported-AA enrolment, replacement receipts and pid handover. Define hardware/software boundaries and benchmark the **complete** flow on named devices, including witness refresh and recovery. Zero-knowledge proving over ARF-issued SD-JWT/mdoc is out of scope; the EUDI path is re-issuance (§19.4). *Gate:* exact suites and vectors, the G.R2, G.R6 and G.R8 constructions pinned and reviewed, supported-document matrix, independent ZK/protocol audit, pooled full-transcript privacy tests, malicious-reader enrolment negatives, revoked-device rejection, unrelated-credential handover rejection and registry concurrency/failure tests. Unlinkability claims begin only after this gate.

**Phase 2, qualified interoperability.** Implement Stage 2 multi-format QEAA via a qTSP, Trusted Lists and Lists of Trusted Entities, the ISO/IEC mdoc profile (ISO 18013-7 Annex C) and OID4VCI/VP HAIP interoperability. Delegated CDD additionally requires the online countersigned package and recovery checks in C.6, with its custodian-observation limit disclosed. *Gate:* EU interoperability tests, provider agreements and legal/operational acceptance of the selected custody arrangement; no calendar promise substitutes for these gates.

**Phase 3, national scale.** Stage 3 (notified eID at LoA High, Tier 3, PID under Member State authority) and EUDI Wallet certification. Long-horizon and politically gated. *Gate:* certification and Member State sponsorship.

**Post-quantum track.** It runs beside the phases, not as one of them. Once the combiner and the per-relationship key derivation (and, for paths under the BRC-2 row, the BRC-2 extension) are pinned, each phase's gate includes hybrid key agreement (§8.12) for the encryption paths that phase ships; until then those paths ship classical and declared as not post-quantum. The CDD path of Phase 2 does not ship until they are pinned. The successor credential suite (G.8) and post-quantum DID control (§20.8) are research items with no calendar date; G.8 lists the successor suite's entry criteria.

**Beyond: organisational identity.** Legal-person and organisational identity (out of scope here, §3) is future work, anchored on ISO 17442 LEI / GLEIF vLEI and bridged through the delegation model (§§9.4, 15.5).

### 24. Conclusion and appendices

**Conclusion.** The proposal specifies a BSV-native composition of established credential techniques with relationship isolation, tiered proofing, current-device authorization and recovery. The complete protocol remains to be implemented, measured and independently audited; available primitives do not establish production feasibility or superiority over existing frameworks. Phase 0 provides foundations; Phase 1 gates unlinkable presentation, private current-device checks, AA-backed enrolment and safe handover. Uniqueness means one active registration in a declared domain, not a permanent one-account or ban guarantee. The optional CDD profile keeps records at a custodian while disclosing company relationships to that custodian. Qualified and national-scheme claims depend on the external conformance and governance gates in Part IV.

**Appendix A: BRC reference.**

| BRC | Subject | Role here |
|---|---|---|
| 1 | Abstract messaging layer | carried certificate requests (BRC-53, historical) |
| 2 | Encryption | field encryption for keyrings |
| 3 | Digital signatures | certificate field signatures |
| 42 | Key derivation (type-42) | per-counterparty keys (§8) |
| 43 | Security levels, protocol/key IDs, counterparties | derivation addressing (§8) |
| 52 | Identity certificates | selective-disclosure certificates (§11) |
| 53 | Certificate creation and revelation | historical; superseded by the BRC-100 certificate methods (`acquireCertificate`, `listCertificates`, `proveCertificate`, `relinquishCertificate`), cited for lifecycle concepts (§11) |
| 100 | Wallet-to-application interface | wallet API substrate and the live certificate interface (§5.1, §11) |
| 103 | P2P mutual authentication & certificate exchange | BSV-native presentation (§14) |
| 104 | HTTP transport for BRC-103 | `.well-known/auth` endpoint and `x-bsv-auth` headers; the web transport of §14 |
| 107 | Mandala token protocol | base for identity-linked tokens |
| 108 | Identity-linked tokens | KYC/AML-gated assets (§5.1) |

**Appendix B: `did:bsv` profile, *Normative*.**

This appendix consolidates §7 into a concrete profile over the registered `did:bsv` method [DID-BSV], W3C DID Core [DID-CORE], and W3C DID Resolution [DID-RES]. It adds requirements to the method; it does not redefine it.

**B.1 Identifier syntax.** A DID is `did:bsv:<method-specific-id>`, where the method-specific identifier is the hex-encoded transaction ID of the DID issuance transaction. Resolution decodes it from hex to the binary txid and follows the on-chain operation chain (B.5).

**B.2 DID Document profile.** The default is self-sovereign (subject is its own controller, §7.3). The document distinguishes presentation-device methods from the keys authorizing method-level control transactions. A device method's presence does not confer control authority (§8.3). The illustration is a document containing one presentation-device method; subject/controller transaction keys are managed separately under B.3:

```json
{
  "@context": ["https://www.w3.org/ns/did/v1"],
  "id": "did:bsv:<txid-hex>",
  "verificationMethod": [{
    "id": "did:bsv:<txid-hex>#subject-key",
    "type": "JsonWebKey2020",
    "controller": "did:bsv:<txid-hex>",
    "publicKeyJwk": { "kty": "EC", "crv": "secp256k1", "x": "...", "y": "..." }
  }],
  "authentication": ["did:bsv:<txid-hex>#subject-key"],
  "assertionMethod": ["did:bsv:<txid-hex>#subject-key"]
}
```

Requirements:

- Each presentation device has two `verificationMethod` entries (§8.7): a secp256k1 `JsonWebKey2020` key for the BRC-100/BRC-103 ecosystem and a BLS12-381 G1 device-authorization key `D` (multicodec `bls12_381-g1-pub`; the verification-method type is still to be pinned, G.7), both independently generated under §8.3; chain/control keys follow §8.2. A hardware P-256 wrapping or authenticator key does not substitute for these methods and MUST NOT be presented as a secp256k1 signing key.
- `authentication` MUST be present (BRC-103 handshake and presentation control). `assertionMethod` SHOULD be present where the DID acts as a credential issuer (Tier 2/3). `capabilityInvocation` / `capabilityDelegation` MAY express delegation (§9.4); `keyAgreement` MAY be present for keyring key-wrap in an issuer's or service's DID Document; under §8.12 it lists a secp256k1 key and an ML-KEM-768 encapsulation key, whose verification-method type is still to be pinned (G.7). A holder's root DID never serves as a recipient for relationship data: holders receive keyrings under per-relationship keys (§8.12).
- The root DID Document MUST NOT carry attributes or services that identify the natural person: it is a control and recovery anchor, never a presentation identifier (§7.7, P12). `service` entries SHOULD be limited to control/recovery endpoints (e.g. `LinkedDomains`).
- Device-authorization keys appear as separate `verificationMethod` entries authorized for `authentication`; the DID operation/control keys remain a distinct set. A presentation device MUST NOT hold control authority merely because its method appears in the document. Adding/removing device methods is controller-authorized, and every DID update deletes and re-issues that DID's device credentials (§10.6, G.R6). Device keys MUST remain hidden in presentation proofs; the public relationship key is not listed in the root DID Document.
- In the non-SSI case a `controller` property names the controller's `did:bsv`, and the subject document lists the subject key while the controller is resolved separately, per [DID-BSV].

**B.3 Control and the 1-of-2 / 2-of-2 arrangement (§7.3).** Subject and controller each hold secp256k1 keys that sign DID transactions. Either party MAY unilaterally **deactivate** (1-of-2), and either MAY sign the preceding funding transaction of an update; but a new DID Document version, **including any key rotation**, MUST be signed by **both** subject and controller (2-of-2 update). There is no unilateral rotation: where the controller will not co-sign, the subject's only independent path is deactivation followed by a successor DID (§7.3). In SSI use the holder is both, holding both key pairs, so the 2-of-2 update is satisfied by one party.

**B.4 Operations (§7.2, §7.4).**

- *Create*: two transactions: a DID issuance transaction and the first DID Document transaction. The issuance txid becomes the method-specific identifier.
- *Update / rotate*: a funding transaction (either party) followed by a DID Document transaction (both parties). The DID is unchanged; superseded keys remain in history with their validity windows, so prior signatures stay verifiable (§7.4). Adding or removing a single device's `verificationMethod` (per-device authorization / de-authorization, §8.10) is an update of this form.
- *Deactivate / revoke*: a revocation transaction spending the chain-tip UTXO, by either party.
Each operation spends the prior state's UTXO-0, yielding an ordered, double-spend-protected, timestamped chain from which the current document is deterministically reconstructed.

**B.5 Resolution (§7.6).** Per [DID-BSV]: decode the method-specific id to a txid and make it current; fetch the transaction spending its UTXO-0; if that is a DID Document transaction whose own UTXO-0 is unspent, return it; if spent, make it current and repeat; a funding transaction is skipped (made current, repeat); a revocation transaction returns the last document with metadata `deactivated:true`. A `versionId` query selects a specific DID Document transaction by txid. Profile additions:

- The resolver MUST verify the operation chain under SPV (§7.6, P11).
- The normative resolution path MUST run over BSV-native infrastructure (overlay / Teranode). A public indexer (e.g. WhatsOnChain) MAY be a driver but MUST NOT be the sole trust or availability dependency.
- Resolution metadata MUST express the block height at which status was determined, and SHOULD support caching with a freshness indicator.

**B.6 Status (§7.5).** `active` / `deactivated` is derived from the chain (a revocation transaction sets `deactivated`). A verifier MUST be able to determine status independently, without contacting the issuer or a DID manager (P8). DID status complements credential status (Appendix C.3): a deactivated root DID invalidates any presentation bound to it. On the presentation path this is enforced through the §10.6 device allowlist (the root DID is not resolved per presentation), not by direct resolution.

**B.7 Resolution result.** A resolver returns a standard W3C result: `didDocument`; `didResolutionMetadata` (content type, any `error`, and the block height at which the chain was read); `didDocumentMetadata` (`created`, `updated`, `deactivated`, `versionId`, and, where known, `nextUpdate`).

**B.8 §7 conformance map.** 7.1 Adoption → B.1-B.2; 7.2 Operations → B.4; 7.3 Control → B.3; 7.4 Rotation/continuity → B.4; 7.5 Status/revocation → B.6; 7.6 Resolution → B.5, B.7; 7.7 Root-not-a-presentation-identifier → B.2 (no person-identifying data in the document).

*References:* [DID-BSV] the registered `did:bsv` method specification (TNG/Teranode); [DID-CORE] W3C Decentralized Identifiers (DIDs) v1.0; [DID-RES] W3C DID Resolution.

**Appendix C: data schemas, *Normative (structure); Informative (examples)*.**

These are interoperability profiles over existing standards; exact wire encodings are finalised with the reference implementation (§21). References are listed at the end.

**C.1 Credential / attestation (W3C VCDM 2.0 [VCDM2]).** A credential is a W3C Verifiable Credential:

```json
{
  "@context": [
    "https://www.w3.org/ns/credentials/v2",
    "https://bsvblockchain.org/ns/unified-identity/v1"
  ],
  "type": ["VerifiableCredential", "BsvIdentityCredential"],
  "issuer": "did:bsv:<issuer>",
  "validFrom": "2026-01-01T00:00:00Z",
  "validUntil": "2031-01-01T00:00:00Z",
  "credentialSubject": {
    "personhoodCommitment": {
      "credentialType": "tier23-issuer (G.2)",
      "suite": "BLS12381G1-SHA256",
      "signature": "<BBS signature over id, s, serial, holderBinding, n, metadata and attributes; s, n and holderBinding hidden>"
    },
    "assurance": { "tier": 2, "loa": "substantial-indicative" },
    "claims": { "given_name": "...", "family_name": "...", "birthdate": "...",
                "age_over_18": true, "nationality": "..." }
  },
  "credentialSchema": { "id": "https://bsvblockchain.org/schema/identity/v1", "type": "JsonSchema" },
  "credentialStatus": { "...": "see C.3" },
  "evidence": [ { "...": "Tier-1 passive-auth record or Tier-2/3 proofing record" } ],
  "proof": { "...": "enveloping VC-JOSE-COSE proof (ES256K) where secured under a secp256k1 key — including self-issued Tier-1; a Data Integrity proof only where the securing key matches a standardized cryptosuite (e.g. a P-256 boundary key); or carried in an SD encoding (C.2)" }
}
```

Requirements: a credential's BBS form MUST carry `s`, `n`, attributes and `holderBinding` as messages of one signature (§8.4, §11.1, G.2); the tier/LoA MUST be a provable, verifiable attribute (§12); each claim MUST be individually addressable for selective disclosure or predicate proof (§11.2); `issuer` is a `did:bsv` for Tier 2/3; the Tier-1 BBS credential is blind-signed by the enrolment registry (§11.3, G.R8), while the optional linkable self-issued Tier-1 VC carries the ICAO 9303 passive-authentication record (DSC→CSCA chain, data-group hashes, the Document Security Object) in `evidence` in place of a third-party signature; for that self-issued VC `credentialStatus` reduces to document validity, expiry, and any lost/stolen signal (no issuer revocation, §11.5).

**C.2 Selective-disclosure encodings (§11.4).** A credential MUST be expressible in at least one of:

- *SD-JWT VC* [SD-JWT-VC] over SD-JWT [SD-JWT / RFC 9901]: media type `application/dc+sd-jwt`; `vct` carries the type (it is **not** selectively disclosable, so choose a value that leaks nothing, per the spec's data-minimisation note); `cnf` carries the holder key for Key Binding (KB-JWT); `status` points to a Token Status List (C.3); selectively-disclosable claims are salted digests (≥128-bit salt). This profile is linkable across colluding verifiers (§13 Layer A) and MUST NOT be the sole encoding where §10 unlinkability is required.
- *ISO/IEC 18013-5 mdoc* [MDOC]: CBOR, namespaced data elements, a Mobile Security Object; proximity over NFC/BLE and remote over ISO/IEC 18013-7.
- *BRC-52/53 keyrings*: per-field BRC-2 encryption and BRC-3 signatures revealed through a keyring, with UTXO-outpoint revocation (the BSV-native profile).
Where §10 unlinkability is required, the credential MUST additionally be issuable as the BBS credential of G.2 (Layers C/D).

**C.3 Status and revocation.** Two complementary layers.

- *Interoperable status pointer.* Either a W3C Bitstring Status List entry [BSL], namely a `credentialStatus` of type `BitstringStatusListEntry` with `statusPurpose` (`revocation`/`suspension`), `statusListIndex`, and `statusListCredential`, or, for SD-JWT/mdoc, a `status` claim referencing an IETF Token Status List [TSL]: a compressed bit array published as a signed Status List Token (JWT/CWT), giving herd anonymity (a verifier retrieves many statuses, so the issuer does not learn which credential was checked). Both reveal the issuer's aggregate revocations, and if fetched from the issuer they leak the timing of the check. This layer serves checks a verifier makes without the holder present, including §10.10 Phase 3 (G.6).
- *Privacy-preserving accumulator (§13.5),* REQUIRED where the no-issuer-contact property (P8) and unlinkability are both needed:

```json
{
  "accumulator": "did:bsv:<issuer-or-registry>#active-2026",
  "anchorOutpoint": "<txid>:<vout>",
  "scheme": "pairing-allowlist-v1 (G.R5)",
  "stateEnvelope": "<quorum-signed: value, sequence, previous-envelope hash, timestamp>",
  "membershipProof": "<zero-knowledge proof for the hidden serial — presented, never stored>"
}
```

The published state MUST contain only accumulator values and opaque hashes, never identifying attributes. The current state is authenticated under the declared updater, its quorum-signed envelope and the anchor policy. For DID/device status the device allowlist holds the serials of the device credentials issued for each active DID's **current** document version, not timeless control-key membership: every document update deletes and re-issues them and deactivation deletes them (§10.6, G.R6). A hidden device-serial membership proof and proof of device-secret knowledge are mandatory. The updater's completeness, proof suites, encoding, privacy-preserving witness refresh and finality/freshness parameters are Phase-1 release gates (§21.2). Merely adding another JSON status pointer does not implement this relation.

**C.4 Personhood commitment, uniqueness tag, and pseudonym (§8.4, §10).**

- *Presentation secret* `s`: a uniform BLS12-381 scalar in `[1, r)` (G.3), wallet-generated, domain-separated; recovered via §8.6, never from a document.
- *Personhood nullifier* `n` (the uniKey): `n = H_n(canonical(passport_identity))`, with `H_n` and its mapping to a BLS12-381 scalar to be pinned with the enrolment circuit (G.R8, G.7), a one-way hash over the canonicalised passport identity: document number, MRZ fields, and SOD hash (§8.4; deliberately no biometric data group). Deterministic, **not** secret, and never used at presentation.
- *Credential messages*: the BBS message vector of G.2 carries `id`, `s`, `serial`, `holderBinding` (defined in §10.6), `n` and authenticated `attrs`, which include proofing/uniqueness metadata and document expiry. The registry tracks the Tier-1 credential by its `serial`, hidden at presentation. Credentials omitting `holderBinding` are not production-conformant. Exact message order, encodings, headers, generators and update authorization MUST be pinned and tested before release (G.2, G.7).

  A tier upgrade adds an issuer credential over the same `s`, `n` and holder binding through issuance-linking (G.R2); the registry credential changes only when its own metadata does, through F.3 `Replace` (G.2). Control-key rotation alone leaves the credential's DID binding unchanged. A successor DID changes `holderBinding` and requires authorized re-binding. New domain tags MUST be allocated without reusing retired ones.
- *Scoped pseudonym*: `pid = PRF_s(scope_RP)`. Exactly **one** instantiation is canonical for `pid`: `pid = s·H2C(DST_pid, scope_RP)` in G1 (G.R3), used identically whether or not the presentation is proven in zero knowledge, with its hash-to-curve DST fixed in G.2 and its input and output encodings to be pinned in the conformance vectors (§21.2, G.7). A single fixed instantiation is mandatory: `pid` must be reproducible across proof modes and across wallet implementations provisioned from the same root secret (§8.9), and must be provable in the same composed proof as the credential for the §8.10 pid-handover proof and the §10.3 statement.

  A wallet MUST NOT derive `pid` for one (`s`, `scope_RP`) pair by two different functions; the earlier Poseidon and HMAC-SHA-256 instantiations are withdrawn as non-conformant, since a second function forks the account identifier. `scope_RP` is the verifier's stable scope (§14.2).
- *Enrolment uniqueness tag* (§10.7): `tag = PRF_n("bsv-uniqueness-tag-v1")`, computed in the enrolment proof with the function to be pinned with the enrolment circuit (G.R8, G.7), recorded once in the off-chain registration record held by the registry operator set (§10.7, §15.3); never anchored on-chain and never revealed at presentation. Deterministic and unsalted by construction (§15.3, §20.4). The `gnull` global-set nullifier is prohibited because chip readers could recompute it (§8.4).
- *Domain-separation registry*: every PRF/hash use MUST take its tag from the single registry of G.2, formatted per G.1. The field-constant tags of the withdrawn Poseidon suite (`DS_COMMIT` = 0, `DS_PID` = 1, `DS_TAG` = 3, and value 2 of the v0.2 presentation nullifier) are retired with that suite. Each PRF/hash primitive, for `n`, for `tag`, and for `pid`, MUST be a **single fixed instantiation** (function, field, input canonicalisation, output encoding), so identical inputs yield byte-identical values across every conforming wallet and proof mode; cross-wallet uniqueness and pseudonym stability depend on it. Tags MUST keep `s`-derived pseudonyms and `n`-derived values in disjoint spaces, so pseudonyms are never derivable from `n` (§8.4). A retired tag MUST never be reassigned.

**C.5 Consent receipt (ISO/IEC TS 27560:2023 [27560], building on ISO/IEC 29184 [29184] and Kantara CR v1.1 [KCR]; §15.1).**

```json
{
  "header": { "receiptId": "...", "timestamp": "...",
              "schema": "iso-27560:2023+dpv", "version": "1" },
  "parties": {
    "controller": { "id": "did:bsv:<rp>", "name": "...",
                    "accreditation": "<Trusted List reference>" },
    "principal": { "pseudonym": "<pid>" }
  },
  "consent": {
    "purposes": ["age-verification"],
    "disclosed": ["age_over_18"],
    "holderApproval": true,
    "legalBasis": "consent | contract | legal-obligation | legitimate-interests | public-task | vital-interests",
    "article9Condition": "explicit-consent | ... | none",
    "processing": ["use"],
    "retention": "P0D",
    "rightsAndExceptions": "<Art. 17(3) / statutory-retention notes, where applicable>",
    "collectionMethod": "oid4vp | brc-103"
  },
  "status": { "state": "active | withdrawn", "updated": "..." }
}
```

The principal is identified **only** by the scoped pseudonym `pid`, never the root identity (§7.7). The receipt MAY be hash-anchored on-chain for non-repudiation, recording only a salted commitment to the receipt and never its contents (§15.1, P12). Withdrawal sets `status.state` to `withdrawn` and triggers the deletion obligation (§15.3), subject, where §10.10 applies, to the lawful-basis override, which the receipt encodes as a `legalHold` entry (C.6). Field semantics SHOULD use the Data Privacy Vocabulary [DPV] for interoperability.

**C.6 Delegated CDD custody: anchor derivation and retrieval grant (§10.10, §15.5).**

*Relationship provisioning and trust.* The baseline uses online accountable provisioning, not holder-created opaque capabilities. The holder authenticates its enrolment binding privately to the custodian and authorizes an independent per-relationship grant key. The global enrolment-verification key MUST NOT appear in company-visible artifacts. The custodian stores the mapping between the relationship locator, record version and company. Company scope follows §14.2, and its recipient encryption key, a secp256k1 and ML-KEM-768 pair under §8.12, MUST be authenticated as a pair.

- `ref_RP`: a fresh random 256-bit locator. The custodian MUST check that the sealed payload, stored mapping and signed receipt resolve to the same relationship and record version.
- `anchor_RP = Commit(digest(R_version); salt_RP)`: a hiding commitment with fresh relationship salt. Canonical record serialization, digest and commitment suite MUST be pinned. The raw digest and salt stay private until authorized retrieval.
- `snapshot_RP`: an independently encrypted record snapshot and fresh 2-of-3 shares (§10.10), giving distinct ciphertext hashes and shares across companies. Escrow stores an available copy and verifies recovery before acknowledging provisioning. The authenticated resolution ciphertext to the custodian binds the record version, locator, scope, company, anchor salt and relationship grant key.
- `packageDigest`: SHA-256 of the canonical versioned grant body below plus holder signature, excluding the separate provisioning receipt to avoid recursive hashing. The **provisioning receipt** binds this digest, relationship `pid`, company/scope, the fingerprints of both recipient keys, holder grant key, enrolment-check result, version, validity times, the company's single-use challenge and a fresh per-relationship attestation status entry (an index in the custodian's C.3 status list, used for §10.10 Phase 3). Both custodian and escrow sign with accredited keys. A deployment MUST pin canonicalization, encryption (hybrid key agreement, §8.12) and signature suites and publish vectors before enabling this profile.
- The company MUST verify both receipt signatures, the holder grant signature, all body/receipt bindings, freshness and the challenge, and decrypt/validate its wrapped share's format and relationship binding. Custodian and escrow MUST check and attest that the snapshot matches the attested record and anchor, the resolution payload opens correctly, and the independent shares recover that snapshot. This is accountable verification by those providers, not a ZK proof of their honesty. Unsigned, mismatched, replayed or unprovisioned packages MUST fail. Acceptance MUST include a test of company-plus-escrow recovery, performed in an authorized custodian/escrow processing boundary so the company need not receive plaintext.

*Retrieval grant.* A delegation credential (§15.5):

```json
{
  "@context": [
    "https://www.w3.org/ns/credentials/v2",
    "https://bsvblockchain.org/ns/unified-identity/v1"
  ],
  "type": ["VerifiableCredential", "CddRetrievalGrant"],
  "issuer": "<per-relationship holder grant-key URI>",
  "validFrom": "...",
  "credentialSubject": {
    "audience": "<authenticated company identity and verifier key>",
    "scope": "<canonical scope_RP>",
    "companyEncryptionKey": "<authenticated secp256k1 and ML-KEM-768 recipient key pair (§8.12)>",
    "recordVersion": "<per-relationship opaque version>",
    "ref": "<ref_RP>",
    "anchor": "<anchor_RP>",
    "custodian": { "endpoint": "...", "key": "<custodian signing key and secp256k1 and ML-KEM-768 encryption key pair (§8.12)>" },
    "resolution": "<authenticated ciphertext to custodian under hybrid key agreement (§8.12): relationship-bound payload>",
    "triggers": ["regulatory-demand", "sar-escalation", "statutory-production"],
    "legalHold": { "basis": "aml-record-keeping",
                   "retention": "P5Y-post-relationship",
                   "note": "revocation blocks new voluntary release only (§15.3, §15.5)" },
    "snapshotHash": "<hash of independently encrypted relationship snapshot>",
    "keyShare": "<independent 2-of-3 share wrapped to the company key pair under §8.12>"
  },
  "credentialStatus": { "...": "grant revocation, checkable by the custodian at retrieval (C.3)" },
  "proof": { "...": "signature by the per-relationship holder grant key" }
}
```

The grant MUST NOT expose the root DID, global enrolment-verification key, raw record digest, global record ID or another company's artifacts. Its status uses a fresh per-relationship handle. The separate provisioning receipt travels with the grant, and the onboarding proof binds its package digest to the scope and authenticated company challenge. The receipt's `pid` is relationship-specific and MUST NOT be used as a cross-company record locator. At retrieval the custodian enforces audience, package integrity, trigger evidence and voluntary/compelled semantics (§10.10); SAR/FIU logs stay confidential. Countersignatures identify the custodian and escrow, so issuer-set privacy does not extend to this package.

*Experimental private variant.* Offline onboarding without custodian observation requires a separate proof that the locator, record anchor, grant authorization, ciphertext and wrapped share all bind to the same valid CDD attestation and recoverable record, with no stable holder handles. Verifiable encryption/share correctness, private status and malicious-holder tests require an independent audit. This paper defines no production-conformant offline variant.

*References:* [VCDM2] W3C Verifiable Credentials Data Model 2.0 (Recommendation, 2025-05-15); [SD-JWT-VC] IETF SD-JWT VC (draft-ietf-oauth-sd-jwt-vc); [SD-JWT] RFC 9901 (Selective Disclosure for JWTs); [MDOC] ISO/IEC 18013-5 and 18013-7; [BSL] W3C Bitstring Status List v1.0 (Recommendation, 2025-05-15); [TSL] IETF OAuth Token Status List (draft-ietf-oauth-status-list); [27560] ISO/IEC TS 27560:2023; [29184] ISO/IEC 29184:2020; [KCR] Kantara Consent Receipt v1.1; [DPV] Data Privacy Vocabulary. Credential, pseudonym and accumulator constructions are those of Appendix G and its references.

**Appendix D: glossary.**

- *Accumulator*: a compact set representation supporting membership proofs; here a pairing-based allowlist of active credential serials, used for privacy-preserving revocation, registry membership and device authorization (§13.5, G.R5).
- *BBS / BBS#*: anonymous-credential signature schemes giving multi-show unlinkable selective disclosure. BBS (the IRTF CFRG draft, successor to BBS+) needs a pairing-friendly curve and is this profile's credential signature on BLS12-381 (G.1); BBS# is pairing-free and ECDSA-compatible.
- *CDD custodian*: an accredited Tier-2/3 entity holding customer-due-diligence records under split-key custody on behalf of AML-obliged relying parties; a distinct accreditation class (§10.10, §15.6).
- *CDD retrieval grant*: a holder-signed, audience-bound, revocable delegation credential authorizing a custodian to release the CDD record to a specific relying party on lawful triggers; carries a custodian-sealed resolution capability and the §15.3 lawful-basis override (§10.10, §15.5, C.6).
- *Per-relationship anchor*: a salted commitment to a versioned CDD snapshot, paired with a random relationship locator and countersigned provisioning receipt (§10.10, C.6).
- *DTC (ICAO Digital Travel Credential)*: the digital form of an eMRTD; Type 1 is holder-generated from the chip (≈ Tier 1), Type 2/3 are issuer-generated (≈ Tier 2/3) (§12).
- *FIDO2 / WebAuthn / CTAP*: phishing-resistant authenticator standards; an optional custody layer that raises NIST AAL independently of the proofing tier (§8.8).
- *HAIP*: High Assurance Interoperability Profile for OID4VCI/OID4VP.
- *IAL / AAL / FAL*: NIST SP 800-63-4 assurance dimensions (identity proofing, authenticator strength, federation), selected independently; only IAL maps to the tier (§12).
- *ICAO 9303 / passive authentication*: the electronic-passport standard, and the verification that chip data is genuine via the issuing state's PKI.
- *LEI / vLEI*: ISO 17442 Legal Entity Identifier and its GLEIF verifiable-credential form; the intended anchor for future organisational identity (§3, §23).
- *LoA*: eIDAS level of assurance: Low, Substantial, High.
- *LoTE*: List of Trusted Entities (ETSI TS 119 602), the trust-anchor list format the ARF uses alongside Trusted Lists.
- *mdoc*: the ISO/IEC 18013-5 mobile-document credential format (CBOR).
- *Scoped pseudonym*: `pid = PRF(s, scope)`; stable per scope, unlinkable across scopes (§10).
- *Personhood nullifier `n` (uniKey)*: a deterministic, one-way, passport-derived value (document number, MRZ, SOD hash) anchoring registry-wide per-document uniqueness at enrolment; not a secret, and never surfaced at presentation (§8.4, §10.7).
- *Enrolment registry / uniqueness tag*: the multi-party registry of active Tier-1 credentials, admitting one active registration per deterministic tag `PRF_n(dst)`; the tag is held off-chain (only accumulator states and opaque hashes are anchored, §10.7, §15.3), the state machine is Appendix F, and presentations prove membership without revealing the entry.
- *OID4VCI / OID4VP*: OpenID for Verifiable Credential Issuance / Presentation.
- *PID / QEAA / EAA*: Person Identification Data; Qualified Electronic Attestation of Attributes; Electronic Attestation of Attributes.
- *Personhood commitment*: the hidden messages `s`, document-derived `n`, authenticated attributes and `holderBinding` of a BBS credential (G.2). Current device authorization is proven with a device credential under the same bound DID (§10.3(g), G.R6).
- *qTSP*: qualified trust service provider.
- *SD-JWT VC*: the selective-disclosure JWT verifiable-credential format.
- *Trusted List*: the eIDAS register of supervised and qualified providers.

**Appendix E: conformance vectors.** Reserved index for the production conformance vectors required by §21.2, to accompany the reference implementation. These vectors remain a deliverable and none has been produced. The families are: BBS credential types and headers (G.2), issuance-linking (G.R2), `pid` (G.R3), predicates (G.R4), accumulator states and witnesses (G.R5), device credentials (G.R6), transition receipts (G.R7) and the enrolment link (G.R8). Test scenarios and evidence requirements are tracked in the [identity evidence plan](docs/identity-evidence-plan.md).

**Appendix F: enrolment-registry state machine, *Normative*.**

The registry of §10.7 is not a passive index: it is where document-level uniqueness is enforced, and its behaviour under concurrency, disputes, and failure is part of the security argument. This appendix specifies it. One state machine exists per uniqueness tag.

**F.1 States and what is retained.** A record moves `unregistered` → `pending` → `active`, with terminal states `superseded`, `evicted`, `expired`, `revoked`. At most one `pending`-or-`active` record exists per tag at any time. A `superseded` (or `evicted`) record is retired **only as part of the same atomic transition that installs its successor** (F.3, F.4), so a supersession or eviction never leaves the tag without a live registration. Two structures must be distinguished:

- The audit log uses opaque record identifiers. It authenticates operation order and signatures; opaque identifiers alone do **not** prove absence of duplicate document tags after tag erasure. The accountable registry validates equality/collision constraints while it holds the live index and private evidence. Auditors access that evidence under the declared retention/access policy. Public log readers cannot independently reconstruct erased tag state.
- A separate tag→record **index**, the queryable structure that enforces one-active-registration-per-tag, exists only while the tag has a `pending` or `active` record.

When a tag reaches a state with no `pending` or `active` record (its last live record having `expired`, or gone `revoked` with no re-registration; eviction is atomic with winner-install per F.3 and so never empties the tag), the tag index entry is erased and only opaque record hashes and transition entries remain for auditability; the tag itself ceases to be queryable (§10.7, §15.3). A tag with a live successor stays queryable, because a successor record still occupies it; this is why a registry-metadata update or `s`-migration (both `superseded` transitions) does not erase the tag.

**F.2 The registration statement (enrolment SNARK, G.R8).** A registration proof MUST bind, in a single sound statement:

- (a) *passive authentication*: the Document Security Object signature and data-group hashes verify against the accepted DSC/CSCA set expressed as the published trust root (§12), under an explicit **algorithm policy** (accepted signature suites and hash functions, including the legacy-algorithm cut-off) and **time policy** (certificate validity evaluated at an enrolment time carried as a public input);
- (b) *chip freshness*: the baseline remote-verifiable profile accepts a fresh **Active Authentication signature**, under an AA public key authenticated by the same document's signed data groups, over the registry challenge binding in (f). The signature, message-recovery rules, hash and chip challenge length MUST follow the supported ICAO AA algorithm profile; any truncation from the session binding to the chip challenge MUST be specified and its effective security and attempt limits assessed.

  The enrolment circuit MUST verify the AA response and its link to the document. Ordinary Chip Authentication establishes shared secure-messaging keys with the reader; that reader can simulate its transcript. A wallet-supplied CA transcript, even inside ZK, MUST NOT be accepted as independent remote chip-possession evidence ([BSI CA description](https://www.bsi.bund.de/EN/Themen/Oeffentliche-Verwaltung/Elektronische-Identitaeten/Elektronische-Ausweisdokumente/Sicherheitsmechanismen/EAC/sicherCA/ca_node.html)). A CA-based remote proof would require a separately specified and audited protocol and is outside this baseline.

  Where supported AA is absent, registration MAY use passive authentication with `chipFreshness: none` and `uniqueness: none`; the registry still deduplicates the document tag, but no live-chip or theft-resistant self-service recovery claim attaches. AA proves key participation under non-extraction and no-live-relay assumptions; it does not establish physical proximity or rightful holding;
- (c) *canonical derivation*: `n` derived from the chip data exactly per §8.4/C.4, and `tag = PRF_n("bsv-uniqueness-tag-v1")`;
- (d) *commitment consistency*: the blind-BBS commitment submitted for issuance carries `s`, the same `n`, `holderBinding` and the passport attributes validated in (a), linked to the SNARK witness by the commit-and-prove equality of G.R8, with `holderBinding` tied to an active DID and the registrant's current controller authorization. Authenticated metadata MUST bind document expiry, proofing tier, AA capability/profile and freshness result; a wallet MUST NOT select a stronger assurance flag than the verified evidence supports;
- (e) *record binding*: the `tag` and the blind commitment in the submitted registration record are the values constrained in (c) and (d);
- (f) *registration challenge*: a fresh, single-use, time-boxed registry challenge bound to the operation type, registry/domain/epoch, incumbent record and proposed successor where applicable, submitted commitment and submitting wallet session. AA signs the specified challenge encoding and the circuit checks the same binding. Authorization from `Register` MUST NOT be reusable for `Replace`, `Revoke` or another record. Current controller authorization of the bound DID is checked separately from routine device authority.

A passive-only statement can authenticate document data and its deterministic deduplication tag; it cannot establish remote live-chip participation. The combined Tier-1 assurance and self-service anti-theft claims require supported AA, with the explicit fallback and limits above (§12).

**F.3 Transitions and authorization.**

| From → To | Trigger | Authorized by |
|---|---|---|
| `unregistered` → `pending` | registration submission | holder wallet: valid F.2 proof + live challenge |
| `pending` → `active` | operator-set validation and log append | registry operator quorum, **execution only**; operators MUST NOT originate registrations |
| `pending` → `unregistered` | proof invalid, challenge expired, or tag collision with an existing `pending`/`active` record | automatic |
| `active` → `superseded` *(atomic with successor activation)* | `Replace` under the same tag, including registry-metadata update, DID re-binding or `s`-migration | fresh F.2 proof with supported AA, proof of possession of the incumbent credential linked to the successor (G.R2), and current holder control authorization; otherwise accountable re-proofing and `EvictAndInstall` |
| `active` → `evicted` *(atomic with install of the winner's `active` record)* | accountable Tier-2/3 proofing over the same document (§12) | the evicting accredited issuer/qTSP, with an evidence reference logged; the verified holder's registry credential is installed in the **same** transition (G.2) |
| `active` → `expired` | document validity end (expiry from record metadata) | automatic |
| `active` → `revoked` | holder-initiated de-registration | proof of possession of the incumbent credential, current holder control authorization and fresh supported AA; without supported AA, accountable Tier-2/3 verification authorizes the holder's request |
| `revoked` → `pending` | re-registration of the same document after voluntary de-registration | holder wallet: valid F.2 proof + live challenge |

The transition table has three required properties:

- *No displacement by bare possession.* Self-service `Replace` requires proof of possession of the incumbent credential, current holder control authorization and supported fresh AA over the same tag and operation. A presentation device's `s` or device key alone cannot replace the registration. A copied CA transcript is not accepted. Accountable replacement verifies the claimant and installs its credential atomically; that path depends on the issuer's integrity.
- *De-registration is separately authorized.* A routine device cannot revoke a registration with `s` alone. Self-service revocation needs control authority and fresh AA; documents without supported AA use accountable verification. An authorized `revoked` record may re-register under F.2, creating a fresh `pid` if it uses a new `s` (§10.7). These controls do not prevent a compromised DID controller from deactivating its DID.
- *Winner-install has a path.* Eviction and the winner's activation are a **single atomic transition**: `active` → `evicted` retires the squatter's record while the Tier-2/3-verified holder's credential is installed as the new `active` record, so §12's "evict and install" is realisable and the tag is never left unregistered for the rightful holder. An evicted party cannot re-enter the tag: the only entry into an evicted tag is the winner-install carried inside the eviction transition itself (there is no `evicted` → `pending`).

Accountable eviction, and accountable approval of holder-requested de-registration where AA is unavailable, MUST include an evidence reference and accreditation identity. Those references remain private to authorized auditors; public records MUST NOT expose the claimant's identity.

**F.4 Concurrency and atomicity.** The registry serializes valid attempts under its declared commit protocol and enforces one pending/active entry per tag. `Replace` and `EvictAndInstall` retire the old and activate the new credential in one atomic operation, deleting the old serial from and adding the new serial to the registry's active set in one state update; the challenge alone does not supply atomicity. Each committed replacement MUST also create an authenticated **transition receipt**: a registry-signed BBS credential (G.R7) over registry identity, epoch/sequence, operation, the old and new credential serials and a reference to the checkpoint that finalizes them. The same-tag binding is proven as same-`n` equality between the old and new credentials. The receipt is delivered privately to the holder and retained for the published handover period; its authentication is covered by the registry's finalized checkpoint. Handover proves this receipt relation in ZK (§8.10) without exposing the tag or receipt identifier. Implementations MUST test crash recovery, concurrent updates and mismatched-old-credential rejection. Off-chain audit and receipt retention are subject to F.1; no unsalted document tag is anchored.

**F.5 Log, checkpoints, rollback, and forks.** The accountable controller maintains live tag state and an operation log authorized by its declared multiparty quorum. Public signatures prove attribution/order, not correctness of hidden registration evidence or erased tag equality. Auditors can check admission while the private evidence is retained; after erasure, that auditability is bounded accordingly. A claim of permanently publicly verifiable transitions would require a specified ZK state-transition proof over a committed private index; this baseline does not provide one. The pairing accumulator weakens a further audit property: its manager holds a trapdoor that can produce a valid membership witness for any value without a visible state change. Correct membership therefore rests on trapdoor custody and on the credential-state fold as source of truth (G.5), not on published states alone.

Checkpoints bind the registry's current accumulator state envelope and log head and are anchored at a stated cadence. Chain reorganization rolls back the anchor, not automatically the controller's state; re-anchoring and verifier rejection of provisional/stale states follow a published policy. Conflicting quorum certificates MUST suspend acceptance of the affected registry until its declared recovery procedure establishes a single authoritative checkpoint; choosing the longer fork alone is not sufficient.

This is an accountable-registry profile, not a complete Byzantine consensus protocol. A deployment MUST either **(a)** specify a named BFT construction with operator population, fault bound, quorum intersection, view/epoch changes, key rotation, equivocation handling, finality and availability/censorship assumptions, or **(b)** name a single accountable controller, treating multiparty signatures as authorization and audit controls. Option (b) is the baseline. Both require explicit commit, backup, rollback and conflict-recovery procedures. Anchoring does not remove that trust assumption, and a compromised authorized updater can publish invalid state; conformance rules describe required behaviour, not cryptographic impossibility of operator misbehaviour.

**F.6 Appeals and malicious first enrolment.** A dispute references the current private registry record. Accountable Tier-2/3 proofing adjudicates rightful holding; the registry records the outcome and evidence reference, with holder data restricted to authorized parties. Eviction installs the winner and issues F.4's transition receipt. It transfers no RP accounts by itself: §8.10 additionally requires knowledge of the old `s`, an authorized exact transition, a currently active destination and RP acceptance. A winner lacking the old secret uses separate RP recovery procedures. Account bans do not automatically follow any replacement (§10.7).

**F.7 Witness maintenance.** Every transition changes the registry accumulator and invalidates cached membership witnesses. Wallets update witnesses from published batch-update data where the scheme supports it (G.R5). Where a witness must be fetched, wallets refresh without identifying their own entry: they SHOULD fetch through anonymous transport, request batches rather than single witnesses, or maintain witnesses incrementally from published updates. Verifier staleness policy bounds how long a superseded state is accepted, within the wall-clock bound of G.R5, trading revocation latency against refresh traffic (§20.6).

**Appendix G: BLS12-381/BBS credential suite, *Normative*.**

This appendix fixes the privacy-layer suite of §13. It is the suite of the Mandala stablecoin proposal's Phase 2 credential layer, so one wallet can hold identity and Mandala credentials under the same primitives. Where a construction is marked open, this appendix states the relation it must satisfy, not a finished protocol; the open items in G.7 are release gates.

**G.1 Suite and pins.** The following are adopted from the Mandala specification and restated here so they can be checked without it:

- *Ciphersuite.* `BLS12381G1-SHA256`: BLS12-381, with BBS signatures, Pedersen commitments, pseudonyms and device keys in G1 (BBS public keys in G2), and SHA-256 for hashing. Mandala's closed set has one other identifier, `BLS12381G1-SHAKE256`, which this profile does not use. An unknown or empty ciphersuite identifier is an encoding error.
- *Hash-to-curve.* RFC 9380 with `expand_message_xmd` over SHA-256. DSTs have the form `BLS12381G1_XMD:SHA-256_SSWU_RO_<tag>_` (`NU` in place of `RO` for non-uniform encodings): at most 255 printable ASCII bytes, `_`-terminated, unique per use, never shared between `RO` and `NU`.
- *Tagged hashing.* `H_tag(tag, m) = SHA-256(SHA-256(tag) ‖ SHA-256(tag) ‖ m)`, with every variable-length field framed as a four-byte big-endian length followed by its bytes.
- *Hash to scalar.* "The scalar encoding of `H_tag(tag, m)`" means RFC 9380 `hash_to_field` into the scalar field applied to the 32-byte digest `H_tag(tag, m)`: a 48-byte `expand_message_xmd` output over SHA-256 under the fixed DST `BSV-SCALAR-V1_`, reduced modulo `r`. Domain separation comes from the tag inside `H_tag`. A zero result is rejected and the digest re-hashed with a one-byte counter appended.
- *Scalars.* 32-byte big-endian encodings with `0 < v < r`, where `r` is the BLS12-381 group order; zero is rejected. A secp256k1 scalar converted into this field is rejected if it lies in `[r, n)`; modular reduction is not used where injectivity matters.
- *Signatures.* BBS and blind BBS per the IRTF CFRG drafts `draft-irtf-cfrg-bbs-signatures` and `draft-irtf-cfrg-bbs-blind-signatures`. Mandala has not pinned draft versions and neither does this profile; every relation below is carried against whatever version is pinned (G.7).
- *Proofs.* Sigma protocols made non-interactive by Fiat-Shamir in the random-oracle model. They are transparent: presentation needs no setup.
- *Accumulators.* A pairing-based dynamic accumulator of the Nguyen class with batched witness updates in the ALLOSAUR family. The concrete scheme is open, as it is in Mandala (its item C-3).

The Mandala sources are its technical companion §§4-8 and its specification §§0.1, 0.2, 13 and 15.6-15.8, read from the November 2026 working draft; the changelog records their content hashes.

**G.2 Credential types, layout and tags.** Every BBS credential in this profile has a declared type. Each type has its own issuer key, and its BBS header binds the type identifier and the message count `L`, so a credential of one type cannot verify as another even where two types share `L`.

| Type | Issuer | Messages, in logical order | Allowlist (G.R5) |
|---|---|---|---|
| `tier1-registry` | enrolment registry (F) | `id`, `s`, `serial`, `holderBinding`, `n`, metadata, attributes | registry active set |
| `tier23-issuer` | Tier-2/3 issuer or qTSP | as above; `n` carries the sentinel where no document-bound uniqueness applies | issuer allowlist |
| `cdd-attestation` | CDD custodian (§10.10) | as above, with the §10.10 attributes | custodian allowlist |
| `device-auth` | DID-state updater (§10.6) | `deviceSerial`, `holderBinding`, `d`, `documentVersion`, `validFrom`, `validUntil` | device allowlist |
| `transition-receipt` | enrolment registry (F.4) | `receiptSerial`, `oldSerial`, `newSerial`, `operation`, `epoch`, `checkpointRef` | none: valid for the published handover period, bound to a checkpoint |
| `mandala-member` | Mandala issuer | `id`, `s`, `serial` (`L` = 3) | Mandala eligible set |

The first three positions of the identity types follow Mandala's layout. `id` is an issuer-assigned record identifier, the scalar encoding of `H_tag("bsv-id-record-v1", salt ‖ recordIndex)` with the salt held by the issuer, as in Mandala companion §4.3. In identity types `id` is never disclosed, and this profile defines no opening table, tracing key or escrow relation for it. `serial` is a random issuer-assigned instance identifier of at least 128 bits. `holderBinding` is the scalar encoding of `H_tag("bsv-holder-did-v1", canonical(root_DID))`. A position a credential does not use carries the sentinel `H_tag("bsv-absent-v1", type ‖ position)` as a scalar, never zero.

*Registry and issuer credentials.* The `tier1-registry` credential is the only credential whose serial sits in the registry active set, so it alone carries document-level uniqueness (§10.7). Higher-tier issuers do not replace it: an upgrade adds a `tier23-issuer` credential issued through G.R2 against the registry credential where one exists, with the same `s`, `holderBinding` and `n`. A presentation that needs uniqueness and a higher tier proves both credentials and the equality of their `s` (§10.3(b), (f)). The registry re-issues its own credential only through F.3: `Replace` against the incumbent registry credential, or `EvictAndInstall`, where the winner first obtains the evicting issuer's credential and the registry blind-signs the winner's registry credential through G.R2 against it. In that issuer credential `n` is a signer-known message, set by the evicting issuer from its own accountable chip read, and the issuer separately signs the pair (`tag`, evidence reference); the registry installs only if that `tag` matches the incumbent's tag index entry. This binds the installed `n` to the evicted tag without an F.2 proof.

After an `s`-migration or DID re-binding, linked issuer and CDD credentials still carry the old value, so presentations that join them to the registry credential fail. The holder obtains fresh ones through G.R2 against the new registry credential and asks the issuers to revoke the old ones. An `s`-migration and a DID re-binding are separate `Replace` operations; a holder needing both performs them in sequence, or falls back to accountable re-proofing and `EvictAndInstall`.

Positions are logical. The blind-BBS draft keeps holder-committed messages separate from signer-known ones; the mapping of these positions onto the draft's two message sets is pinned with the draft version (G.7).

Generators are derived per type and position by hash-to-curve with the DST `BLS12381G1_XMD:SHA-256_SSWU_RO_BSV-CRED-V1-<TYPE>-H<i>_`. This table is the single registry of tags and DSTs for the profile:

| Tag or DST suffix | Use |
|---|---|
| `bsv-id-record-v1` | `id` encoding |
| `bsv-holder-did-v1` | `holderBinding` |
| `bsv-absent-v1` | sentinel for unused positions |
| `BSV-CRED-V1-<TYPE>-H<i>` | message generators |
| `BSV-PID-V1` | `pid` base point (G.R3) |
| `BSV-PEDERSEN-V1` | Pedersen generators for predicates (G.R4) |
| `BSV-SCALAR-V1` | hash to scalar (G.1) |
| `bsv-device-presentation-v1` | §10.3(g) session binding |
| `bsv-personhood-n-v1`, `bsv-uniqueness-tag-v1` | `n` and `tag`; functions to be pinned with the enrolment circuit (G.R8) |
| `bsv-rp-auth-v1` | relationship-key derivation (§8.2) |
| `bsv-scope-v1` | canonical relying-party scope (§14.2) |

A changed layout takes a new tag. Retired tags are never reissued; the field-constant tags of the withdrawn Poseidon suite (C.4) are retired. Mandala's provisional generator DSTs (`MANDALA-V1-H1_` to `MANDALA-V1-H3_`) differ from the `mandala-member` row; until Mandala adopts it, a Mandala credential uses the same suite but is not byte-compatible with this table.

**G.3 Secrets.** `s`, `d` and every other hidden discrete-log secret MUST be uniform in `[1, r)`, produced by wide expansion (RFC 9380 §5.2: 48 bytes reduced modulo `r`, rejecting zero). `s` is derived from the holder's root under its own domain (§8.3); each device secret `d` is sampled on its device from fresh randomness and never derived from the root or from `s` (§8.3, §8.9). A secret drawn from a 128-bit range would let anyone holding a `pid` search for `s` in about 2^64 group operations. Unlinkability of `pid` across scopes rests on the decisional Diffie-Hellman assumption in G1. A Mandala credential's `s` MUST be a distinct secret from the identity `s`: Mandala's `BOUND_TRACEABLE_MEMBER` profile derives spending keys from its `s`, and the identity `s` is exposed through `pid` to any future discrete-log break (§20.8).

**G.4 Relations.** Each relation states what a composed proof or issuance protocol must establish. Constructions are open unless stated otherwise.

- **G.R1 Possession.** Knowledge of a valid BBS signature of a stated type under a stated issuer key, over hidden and disclosed messages, freshly randomized per presentation.
- **G.R2 Issuance-linking.** In blind issuance over existing secrets, the holder proves, in one statement bound to the issuance session, that its blind commitment carries values equal to hidden messages of a presented credential that is currently active (G.R5). Which values must be equal depends on the use:
  - Tier-2/3 issuance and upgrade (§11.3, §12), the CDD attestation (§10.10), EUDI re-issuance where the holder already has a credential (§19.4) and the eviction install (G.2): the same `s`, `holderBinding` and `n`;
  - F.3 `Replace`: the same non-sentinel `n` in every case; for a registry-metadata update also the same `s` and `holderBinding`; for `s`-migration the same `holderBinding` and a new `s′` (§8.10); for DID re-binding the same `s` and a new `holderBinding` (§10.6).

  Without it, a blind commitment yields a separate identity. Open; the blind-BBS draft's committed-message proof is the expected route.

  *Mandala bridge.* This is session binding, not issuance-linking. A Mandala issuer acts as a relying party. It takes an identity presentation (full disclosure, §14.3, or a §10.10 package) and binds that presentation's transcript into its blind-issuance session, which is the session binding Mandala's companion §4.2 requires. It then issues a `mandala-member` credential over a distinct `s` (G.3). The two credentials share a suite, not secrets; the link between them exists only in the Mandala issuer's records.
- **G.R3 Pseudonym.** `pid = s·P_RP`, where `P_RP = H2C(scope_RP)` in G1 under the DST `BLS12381G1_XMD:SHA-256_SSWU_RO_BSV-PID-V1_`, and the same hidden `s` is the credential's message. This follows the per-verifier pseudonym construction of `draft-irtf-cfrg-bbs-per-verifier-linkability` (-03, June 2026, cited informatively) with one deliberate difference. That draft adds signer-chosen entropy to the prover's secret, which would make `pid` depend on the issuer; here `pid` MUST stay stable across issuers, tier upgrades and re-issuance (P6). The draft adds that entropy to guard against reuse of a stolen secret or commitment and to make each issuance's pseudonym secret unique. Here a stolen `s` alone cannot present without a current device credential (G.R6, §8.10), and pseudonym continuity across issuers needs a holder-only secret. The holder's choice of `s` at first enrolment is unconstrained beyond G.3.
- **G.R4 Predicates.** For a hidden message `m`: a fresh Pedersen commitment `V = m·g + rho·h` in G1, a proof that `V` commits to the credential's `m`, and a range or set-membership proof over `V`, for example Bulletproofs (IEEE S&P 2018). The route is neutral: whether `V` comes from the blind draft's committed disclosure or from a separate equality proof follows the composition choice in G.7. Range and set proofs extend the relations Mandala uses.
- **G.R5 Membership.** A hidden serial is a member of a named allowlist accumulator in a stated state. States are published in quorum-signed envelopes carrying the accumulator value, sequence number, previous-envelope hash and timestamp, as in Mandala companion §7. A verifier MUST accept only a state whose authenticated age is within the deployment's stated wall-clock bound, and MUST NOT accept a holder-selected historical state. Each manager MUST re-sign its current state at a cadence shorter than that bound, even when nothing changed, so that honest holders always have an acceptable state. Mandala's offline predicate bounds version lag and the recipient's state age, but not the time from revocation to rejection (its companion §7.4), so this profile requires the wall-clock bound in addition. Witnesses are updated from published batch data (F.7). The allowlists are the registry active set (§10.7), each issuer's allowlist (§13.5) and the device allowlist (§10.6).
- **G.R6 Device authorization.** The DID Document lists `D = d·g1` for each device (B.2). The DID-state updater issues a `device-auth` credential, blind over `d`, only after a controller-authorized DID update listing `D` and a proof that the committed `d` is the discrete logarithm of `D`. The updater sets `holderBinding` itself, from the DID whose current document lists `D`; the holder never supplies it, so a stolen identity credential cannot obtain a device credential under its binding. At presentation the holder proves, in the same statement as G.R1 for its identity credential: possession of a `device-auth` credential; equality of its hidden `holderBinding` with the identity credential's; membership of its `deviceSerial` in the current device allowlist (G.R5); validity at the verifier's time (a G.R4 range statement over `validFrom` and `validUntil`); and knowledge of `d`, with the Fiat-Shamir challenge bound to the §10.3(g) session binding. `D` is never shown to a relying party. Every DID update deletes the DID's device serials and issues fresh credentials; deactivation deletes them all (§10.6).
- **G.R7 Transition receipt.** A `transition-receipt` credential, signed by the registry, whose `checkpointRef` identifies the finalized registry checkpoint (F.5). The handover proof (§8.10) shows possession of the receipt; that its `oldSerial` and `newSerial` are the serials of the old and new credentials it opens; same-`n` equality between those credentials; each `pid` under G.R3; and the referenced checkpoint's finality under the verifier's policy.
- **G.R8 Enrolment link.** The F.2 statement is proven by a commit-and-prove SNARK over the BLS12-381 scalar field, of the LegoSNARK class (Campanelli, Fiore and Querol, ACM CCS 2019; IACR ePrint 2019/142). The SNARK exposes a Pedersen commitment to `s`, `n`, `holderBinding` and the attributes under its own CRS bases, and a Sigma proof of equality across bases links that commitment to the blind-BBS commitment the registry signs. `H_n` (for `n`) and `PRF_n` (for `tag`) are to be pinned with the circuit as hashes efficient over the BLS12-381 scalar field; they belong to this profile, not to Mandala. Open release gate; the enrolment circuit keeps its own setup (§20.7).

**G.5 Keys, trapdoors and custody.** The enrolment registry's signing key, the DID-state updater's signing key, each issuer key and each accumulator manager's trapdoor MUST be held under threshold custody with an audited lifecycle. A manager holding the trapdoor can produce a valid membership witness for any value without a visible state change, and an issuer key can sign arbitrary credentials; neither leaves a published trace. The authoritative record is therefore the credential-state fold: the ordered, authenticated log of issuance, revocation, replacement and device events from which each accumulator state is recomputed, the rule Mandala companion §7.2 also adopts. A published state attests what its manager committed to, not that no out-of-band witness exists (F.5).

**G.6 Verifier-driven status.** Accumulators serve proofs the holder presents. A check made without the holder present, such as a company's periodic check of a CDD attestation (§10.10 Phase 3), uses the status lists of C.3 or a per-relationship status entry. Those reveal aggregate revocation counts and, if fetched from the issuer, the timing of the check (C.3).

**G.7 Open items.** These release gates apply to this appendix:

- BBS and blind-BBS draft version pins, the mapping of G.2's logical positions onto the blind draft's message sets, and whether G.2's per-type, per-position generator DSTs replace or parameterize the drafts' own generator procedure;
- the composition route for G.R1-G.R6, one joint Fiat-Shamir proof or committed disclosure, with its extraction and zero-knowledge arguments (Mandala's item C-1 is the same question);
- the constructions for G.R2, G.R6 and G.R8, including the cross-base equality proof;
- the registry/issuer credential split and the eviction install path of G.2, including the issuer-signed (`tag`, evidence reference) binding, which this revision introduces and which need review with G.R2;
- the concrete accumulator scheme and its witness-update protocol (Mandala C-3);
- issuer hiding (§13.4);
- the DID verification-method type for BLS12-381 G1 keys (B.2);
- Mandala's adoption of the `mandala-member` generator row and type header (G.2);
- `H_n`, `PRF_n` and the `pid` input and output encodings (C.4, G.R3, G.R8);
Outside the credential suite, these items also gate the claims that depend on them:

- the secp256k1 and ML-KEM-768 hybrid combiner and its encoding, and the per-relationship ML-KEM key derivation (§8.12);
- a hybrid extension of BRC-2 and an ML-KEM-768 key in BRC-100 identity contexts, which needs a new BRC (§8.12);
- the DID verification-method type for ML-KEM-768 `keyAgreement` entries (B.2);
- post-quantum DID control, an external dependency on the `did:bsv` method (§20.8).

The post-quantum successor suite (G.8, Mandala C-5) is a research track, not a release gate.

**G.8 Post-quantum successor suite (research track, informative).** The suite above is not post-quantum (§20.8). A successor is a research track, run alongside this suite rather than replacing it, and it changes no requirement of G.1-G.7. Before a successor can become a profile it needs to meet these requirements:

- `pid` comes from a hash-based PRF keyed by a secret of at least 256 bits. SHA-256 or SHAKE is the conservative baseline. An algebraic hash such as Poseidon2 is acceptable only with its cryptanalysis status stated, because reduced-round instances have been broken in public bounty work and the full permutation has a short analysis record. A secret spread over small-field elements still needs 256 bits in total: four 31-bit elements give only 124.
- Credentials are signed under a single issuer-wide root, for example one signed Merkle root over every credential the issuer has issued. Per-batch roots are never shown in the clear: a batch root in a presentation narrows the anonymity set to that batch and links the holder's presentations across relying parties.
- Allowlists are Merkle trees. A forged membership then needs a visible change of the published root, which an append-only log can audit, unlike the pairing accumulator's trapdoor (G.5).
- Proofs are transparent and hash-based, and the device key is committed by a hash rather than as a group element.
- Enrolment keeps the passport-PKI limit: no proof system makes RSA or ECDSA document signatures post-quantum (§20.8).
- Migration happens only by re-issuance onto a fresh `s`; pseudonyms stored under this suite stay exposed.
- Mandala moves with it (its item C-5): the shared-suite profile of G.2 ends if either side moves alone.

Entry criteria are proving time, memory and proof size measured on named phones for the complete §10.3 statement; the cryptanalysis status of the chosen hash; and a design for running both suites during migration.

*References:* IRTF CFRG `draft-irtf-cfrg-bbs-signatures`, `draft-irtf-cfrg-bbs-blind-signatures` and `draft-irtf-cfrg-bbs-per-verifier-linkability`; RFC 9380, Hashing to Elliptic Curves; Campanelli, Fiore and Querol, LegoSNARK (ACM CCS 2019); Bulletproofs (IEEE S&P 2018); Nguyen, accumulators from bilinear pairings (CT-RSA 2005); Jaques, Lodder and Montgomery, ALLOSAUR (IACR ePrint 2022/1362); Mandala technical companion §§4-8 and specification §§0.1, 0.2, 13, 15.6-15.8.
