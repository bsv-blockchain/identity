# Local wallet storage (vendored)

`StorageExpoSQLite` keeps the wallet's data (users, certificates, outputs, transactions) in an
expo-sqlite database on the phone. It is a trimmed copy of the storage in
[bsv-blockchain/bsv-wallet](https://github.com/bsv-blockchain/bsv-wallet)
(`packages/expo-wallet-toolbox/core/storage`, commit `02abb71de`, 2026-11-21), Apache-2.0.

The published package, `@bsv/expo-wallet-toolbox`, was not used: its storage imports that
wallet's offline-payment, 1Color/Mandala, vault and monitor modules, which bring about 50 peer
dependencies and target an older Expo SDK.

## What was left out

- The offline-payment queue (`offline_actions` table, `holdReqsOffline`, the hold logic in
  `processAction` and `attemptToPostReqsToNetwork`).
- The 1Color/Mandala token guards and the `color_transfers` journal.
- The Vault/admin-output guard (`validateResolvedActionInput` and friends).
- The contacts table, the disk-space gate in `transaction()`, and the reclaim report.
- `dbImage`/`encryptedDbImage` (database export and import).

During digital ID creation, Assert restricts the toolbox funding planner and legacy change
allocator to the verified service receipt, then to change from the issuance transaction.
Preserve the `withSetupFunding` scope and run `setupFunding.test.ts` when updating the toolbox.
The `noSendExpiry` columns and `reviewStatus` follow upstream. Their
logger became `./log.ts` (development builds only); `BindValue` moved to `./bindValue.ts`.

## Tests

`../local.test.ts` runs a real wallet-toolbox `Wallet` on this storage, over Node's built-in
`node:sqlite` (`./nodeSqlite.testing.ts`), and issues and reads back a self-signed certificate.
