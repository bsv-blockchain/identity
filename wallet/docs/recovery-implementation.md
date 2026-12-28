# Restoring Assert on a new phone

## Moving the same wallet

1. On the old phone, open **Settings → Recovery → Move to a new phone → Save identity records**. Check the date and certificate count. Use a private folder accessible from the new phone. A folder grant can cover other documents in that folder.
2. Keep the 24 words offline, separate from the file. On the new phone choose **Restore or help → My identity file and 24 words**. Select the file before entering the words. If possible compare the phones using the temporary code shown on the old phone.
3. Review the matching key, date and count before restoring. This installs the key first. Choose **Review identity file**, check what will be added or repaired and authorize the import separately. If interrupted after setup, choose **Finish restoring your ID** on Home or **Settings → Recovery → Identity backup → Open a file**. Choose **Done** to check a copy without importing.
4. Open **Settings → Recovery**. Check the expected documents and access to each service before retiring the old phone. A working old copy still has access to the key. Make another file when credentials change.

The words alone restore the wallet key. An identity file alone cannot restore it. Anyone with both can open the saved records. A matching pair from a different wallet will also match each other. Compare with a trusted phone when one is available.

## What the app verifies

- The versioned file has a random identifier and SDK ciphertext. The wallet encrypts to itself under the Assert identity file protocol with a network-specific key ID. The encrypted contents bind the network, subject, date, certificates, field keyrings, completed issuance receipts and optional completed DID transaction pair. Only ciphertext goes to the chosen provider. The provider can still see file metadata. Export checks the bytes read back.
- Before activation, a temporary wallet opens the file with the supplied words. Assert checks certificate signatures, subject, readable fields and the expected local or network identifier. For a network ID it checks the transaction IDs, derived scripts, amounts and signed document spend. This is offline consistency evidence. It does not prove current control, chain inclusion, issuer trust, expiry or revocation status.
- Before activating the wallet, Assert saves a device-only reminder for this wallet and network. It records the setup operation and fingerprints of the checked file, expected ID, certificates and request references. It contains no words, document fields or file path. Closing the review keeps the reminder. Missing evidence of a known prior identity pauses first-ID creation.
- The installed wallet repeats validation. The app compares the saved ID, sealed copy, signed transaction history, imported evidence and surviving issuer records. Conflicting histories pause recovery. If only evidence is missing, a verified file can supply it after review.
- The preview reports additions, existing certificates and repairs. After fresh authorization, Assert checks the plan again and commits compatible changes in one SQLCipher transaction. It keeps matching certificates, fills absent fields, proof or receipts and refuses conflicting or deliberately removed records. It verifies the complete result through the wallet before clearing the reminder. A retry works with a new export of the same records or a compatible later file.
- Completed backups remain version 1. Version 2 marks incomplete backups so older builds reject them. An unresolved request leaves its exact retry material on the original phone. A protected reference travels with the completed records and pauses duplicate issuance. Keep the original phone and check the outcome with the issuer. A later matching receipt can complete a pending reference. The format supports up to 100 passport certificates and 512 KiB per file.
- **Recovery** compares current records with the last file saved and read back, checked or imported on this phone. A match cannot establish that the external file is still accessible. Use **Check my recovery options** to compare your written words and open a saved file. Deleting the wallet removes local records and any trial helper key. It leaves external files and other phones usable.

The file excludes the wallet root, words, payment balances, general transaction history, pending requests, photos, face checks, device authorization and service logins. A digital ID transaction pair includes its original public transaction data. Restoring certificates leaves the configured issuer and verification policy unchanged. For an issuer this phone does not recognize, Home and certificate details show **Issuer unchecked** and omit the chip assurance level.

## Loss and exposure

If the words may have been copied, use **Someone may have my words** from a safe device. Ask services to block the old key and close sessions. Ask issuers about suspension and replacement. Prepare a separate wallet and check its new backup before relying on it. The on-screen notes record the holder’s own follow-up and disappear on leaving. They send no requests.

If no working wallet or words remain, **I’ve lost everything → How to replace credentials** explains how to seek re-verification. A fresh wallet has a separate identity. Only the issuer or service can confirm whether replacement or reconnection is available. Automatic control changes and account handover depend on the [migration specification](../../openspec/specs/recovery-and-migration/spec.md) and participating deployments.

## Assisted recovery trial

Public recovery contacts remain practice only. A development build or an internal build with `EXPO_PUBLIC_RECOVERY_TRIAL=1` adds **Recovery contacts → Assisted recovery trial**. This trial creates a random disposable key with no input from a real wallet. Use separate phones. No relay server is involved.

- Each helper authenticates and shows a temporary invitation. Confirm both codes in person. The owner pairs two distinct helper public keys. Each pair uses independent owner and helper portions. The card file contains the owner portions and helper-encrypted counterparts. Each helper keeps a disposable device key in SecureStore.
- On a replacement phone, open the trial card and choose either helper. Exchange the request and reply in person. Compare both displays and authenticate on the helper phone. A reply is bound to the request and its temporary receiving key. A successful reconstruction checks the disposable public key and discards the result. It cannot change the active wallet or its backup status.
- Forgetting a helper key removes that local key. It cannot invalidate a copy elsewhere. Start a new trial to pair new devices. Each trial has a separate target. Existing cards can still work with their original material. Never rely on this trial for wallet recovery.

Before any real-key pilot, independently review the access structure, helper identity and device binding, card copying, stolen-card deception, collusion, expiry, replay, enrollment, removal, renewal, key handling and recovery after interruption. A stolen card plus a deceived helper is a material risk. Keep different-wallet replacement disabled and complete the [device checklist](release-0.1-checklist.md).
