## ADDED Requirements

### Requirement: Response and session encryption stay on the EU baselines

OID4VP response encryption SHALL follow HAIP 1.0 (ECDH-ES on P-256), and mdoc
sessions the ECDH that ISO/IEC 18013-5 proximity and ISO/IEC 18013-7 Annex C
define. Both stay classical because the EU and ISO baselines fix them; this
is a declared residual limit (§20.8), not a defect, and the wallet MUST NOT
describe either path as post-quantum (Spec §8.12, §19.2, §20.8).

#### Scenario: Classical baseline declared, not flagged

- **WHEN** a build's capability declaration and pinned-mode artefact are
  generated
- **THEN** response encryption lists HAIP's ECDH-ES on P-256, both paths are
  marked classical with a reference to the §20.8 residual limit, and the
  conformance run records no defect for them.
