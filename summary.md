# BSV Unified Identity: Executive Summary

### Private, verifiable identity and a path to eIDAS

**Status:** v0.3 · September 2026. Proposed design; production implementation and independent audit remain outstanding.
**Editors:** Siggi (BSV Association); additional editors TBD

---

## The proposal

Identity checks often require people to send copies of their documents to multiple services. Each retained copy adds exposure to breaches, and reused identifiers let services connect a person's activity.

This proposal aims to let someone prove a fact, such as being over 18, without revealing their identity or date of birth. Their wallet gives each service a different identifier. The service can recognize a returning user, but distinct services cannot use those identifiers to connect their records.

![One person, a different identifier per service](diagrams/exec-figure-4-scoped-pseudonyms.svg)

This privacy property requires the complete zero-knowledge protocol, including controls that hide reusable authentication and device keys. It is not a deployed capability. Reading a genuine passport also does not, by itself, prove that the person operating the phone is its rightful holder.

## How it would work

1. A holder reads their passport with a wallet. The wallet checks the signed document data. Supported documents can also prove that their chip is participating in a fresh check; other documents receive a lower assurance label.
2. An accountable registry allows at most one active registration for that document. Its document tag stays off the public blockchain and is never shown to services.
3. A service requests a fact, such as whether the holder is over 18. The wallet produces a zero-knowledge proof linking the answer and the service-specific identifier to a valid registration and an authorized device.
4. If the holder needs stronger assurance, an accountable provider verifies that the document belongs to them. Higher tiers add this verification to the same identity.

The wallet's secret generates the service-specific identifiers. Replacing that secret or registering again can produce new identifiers, so one active registration does not mean one account forever or permanent enforcement of a ban. Uniqueness across a person's different documents requires providers to share a governed issuance system; stronger identity checks alone do not supply it.

The entry tier needs no third-party proofing issuer. Registry operation and blockchain anchoring still cost money, but a sponsor can make onboarding free to the holder. Fresh remote chip checks require supported Active Authentication; ordinary wallet-supplied Chip Authentication transcripts are insufficient. The technical paper explains the distinction.

The design combines `did:bsv` identifiers, W3C Verifiable Credentials, OpenID and ISO exchange protocols, and BSV's key and certificate standards with a zero-knowledge proof layer. That layer uses the same cryptography as the Mandala stablecoin's credential layer, so one wallet can hold both kinds of credential.

## Why now

eIDAS 2.0 requires every EU member state to make a digital identity wallet available by late December 2026, with mandatory acceptance on user request by regulated-sector relying parties from 24 December 2027 and a separate acceptance duty for very large online platforms. Most member states are behind schedule, leaving time for standards-aligned implementations.

Generated content and bots increase demand for evidence that a counterparty is a real person. Repeated breaches also increase the cost of retaining identity documents.

The EU's baseline credential formats can be correlated by services that pool their records. This proposal targets presentations that avoid that correlation without contacting the issuer. The complete implementation and audit milestone, called Phase 1 in the roadmap, is required before claiming that capability. The initial foundation phase and EU-format compatibility alone do not provide it.

## Comparison

| System | Verifiable KYC | Private (selective disclosure) | Unlinkable across services |
|---|---|---|---|
| Traditional KYC | Yes | No | No |
| EU Digital Identity Wallet (baseline formats) | Yes | Partial | Partial, only via batch issuance |
| Microsoft Entra Verified ID | Yes | Partial | No |
| SpruceID (mDL / state wallets) | Yes | Partial | No |
| Dock / Truvera | Yes | Yes | Partial (BBS+) |
| World ID | Personhood only; no attribute KYC | Partial | Yes (nullifiers) |
| Privado ID / iden3 toolkit | Depends on credential and issuer | Credential-query proofs | Private profiles supported; configuration matters |
| Billions PoU service | Person-deduplication policy, not a universal KYC profile | Service-specific | Not established by the policy alone |
| **This proposal** | **Document authenticity at Tier 1; accountable proofing at Tiers 2-3** | **Target** | **Target after Phase-1 gate** |

Privado ID / iden3 provides [credential proofs](https://docs.privado.id/docs/introduction/) and [private profiles](https://docs.privado.id/docs/category/profile/). Billions' [PoU policy](https://billions.network/privacy-policy) describes biometric person deduplication; its [July 2026 announcement](https://billions.network/blog/billions-network-x-stable-xyz-verified-identity-for-the-agentic-economy) describes an agent-linked flow without biometrics. Neither applies to every deployment. Checked on 11 September 2026; the main paper's §22 records the evidence limits.

This proposal integrates existing techniques with BSV, current-device checks, recovery and optional delegated CDD custody. A stable `pid` intentionally links repeat visits to one service; privacy across services retains disclosure and metadata limits. Tier 1 proves neither rightful holding nor cross-document person uniqueness. Public anchors retain registry-operator trust; proofs are verified off-chain.

Implementation, tests and independent audit remain outstanding. eIDAS interoperability and qualified/national recognition require separate external acceptance; provider announcements do not establish certification. Complete-flow performance is unmeasured. The demo does not establish passport freshness, safe recovery, device revocation or production privacy.

## Regulatory path

![eIDAS maturity path](diagrams/exec-figure-5-eidas-roadmap.svg)

- Stage 1 supports credential exchange with EU wallets under the applicable registration and trust requirements.
- Stage 2 adds qualified attestations through a qualified provider.
- Stage 3 requires Member State sponsorship and certification of the complete scheme, including custody and recovery.

Each stage has its own value and requirements. National recognition is not a near-term deployment claim.

## Trust and limitations

The entry tier checks a document, not its rightful owner. It can deter casual fraud and automated registrations, but not a determined impostor with a borrowed or stolen passport. Higher tiers add accountable holder verification.

Anonymous proofs do not replace legally required customer identification and record retention. An optional custody arrangement keeps the record with an accredited custodian, while each company holds a distinct, verified retrieval package. The custodian and escrow check and countersign each package, observe its provisioning, and the custodian can connect the holder's company relationships. A private offline variant remains experimental.

Cryptographic unlinkability does not hide IP addresses or device information. Network privacy requires separate measures.

The design is not yet quantum-safe. Encrypted data comes first, because recorded ciphertext could otherwise be decrypted later: the specification now requires a post-quantum key exchange alongside the classical one on its own encryption paths, though the exact construction is not yet pinned. Pseudonyms, DID control and passport signatures still rely on classical cryptography; their replacements are tracked as research and external dependencies.

Performance remains unmeasured for the complete design. Passport enrolment, device-authorization proofs, signature verification, recovery, and the retrieval of fresh registry evidence all need mobile latency and memory measurements and independent audit.

The baseline phone design encrypts software secrets using available hardware protections. Those secrets enter application memory during proving. Keeping them entirely inside hardware, or proving without reconstructing shared secrets, requires separately demonstrated implementations. A passkey or hardware wrapping alone does not establish EUDI certification.

## Next milestone

Build and test complete passport enrolment, presentation, device-revocation and account-recovery flows, including malicious-input tests and independent audit. Production unlinkability requires that milestone. Qualified interoperability and national recognition also require external providers, certification and governance decisions. See the technical white paper for architecture and rationale, and the standards proposal for normative requirements.
