## ADDED Requirements

### Requirement: Transport of s encrypted under §8.12

Every movement of `s` between the holder's own devices or into a backup SHALL
be encrypted under §8.12: a pairing follows the device-management provisioning
channel rule, and a backup follows the recovery-and-migration backup
encryption rule (Spec §8.4, §8.9, §8.12).

#### Scenario: s moves only under the §8.12 rules

- **WHEN** `s` is transferred in a device pairing and written into a backup
- **THEN** the pairing channel and the backup each meet their §8.12 rule, and
  no capture or backup file holds `s` outside that encryption.
