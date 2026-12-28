import { KeyDeriver, PrivateKey } from '@bsv/sdk';
import type { WalletInterface } from '@bsv/sdk';
import {
  Services,
  Wallet,
  WalletSigner,
  WalletStorageManager,
} from '@bsv/wallet-toolbox-mobile';
import * as SecureStore from 'expo-secure-store';
import { phraseToRootKey, rootKeyToPhrase } from 'identity-core';
import { chain } from '../config';
import { resetSponsorSession } from '../flow/sponsorPayment';
import { clearFlow, getFlow } from '../flow/useFlowStore';
import { forgetPhotoChoice } from '../identity/photoChoice';
import { deleteFaceCheck } from '../face/faceCheckStore';
import { deletePortrait } from '../identity/portrait';
import { walletDatabaseKey, walletDatabaseName } from '../secrets/dbKey';
import { dropWords, setAfterBackup } from '../backup/session';
import { generateKekId } from '../secrets/envelope';
import { journal, RecoveryPending } from './recoveryJournal';
import { inspectDestination, migrateLegacyDatabase } from '../storage/legacyDb';
import { openLocalStorage } from '../storage/local';
import { deleteWalletDatabases, hasWalletDatabase } from '../storage/walletFiles';
import { backupConfirmed, notifyBackupReset, setBackupConfirmed } from './backupGate';
import {
  NoUserCheck,
  UnlockCancelled,
  activeGeneration,
  candidateId,
  checkedRoot,
  clearStage,
  forgetUnlock,
  hasOrphanEnvelope,
  requiresHistoryCheck,
  retirePrevious,
  stageRoot,
  verifyStage,
  WalletKeyUnreadable,
  appLevelCheck,
  deleteVerified,
  destroyVault,
  hasVault,
  provision,
  recheck,
  sealedDelete,
  unlock,
} from './keyVault';
import { createWalletMonitor, startMonitor, stopMonitor } from './monitor';
import { BACKUP_CONFIRMED, LEGACY_ROOT_KEY, PRACTICE, ROOT_KEY_PRESENT, getState, setState, markerOptions, stateOptions } from './secureStore';

export { WalletKeyUnreadable } from './keyVault';

/** Restoring this phrase would replace a different wallet on this phone; ask the user first. */
export class DifferentWallet extends Error {
  /** True when the phone's wallet has no recorded identity: it may be this same wallet. */
  constructor(readonly unknown: boolean) {
    super(unknown ? 'This phone has a wallet that may be different.' : 'This phone has a different wallet.');
    this.name = 'DifferentWallet';
  }
}

// Keep cross-wallet switching off in ordinary builds until device validation.
export function replacementEnabled() {
  return process.env.EXPO_PUBLIC_ENABLE_WALLET_REPLACEMENT === '1';
}

const UNLOCK_PROMPT = 'Unlock your Assert wallet';

type Mode = 'load' | 'create';

function identityOf(rootKeyHex: string): string {
  return new PrivateKey(rootKeyHex, 'hex').toPublicKey().toString();
}

/** Validate the phrase without touching the vault or replacing the current wallet. */
export function recoveryIdentity(phrase: string): string {
  return identityOf(phraseToRootKey(phrase));
}

const RESTORED = 'assert.restoredIdentity';

/** A missing local DID after a restore is not evidence that the wallet never had a DID. */
export async function shouldCheckDidHistory(): Promise<boolean> {
  if (await requiresHistoryCheck()) return true;
  return (await getState(RESTORED)) !== null;
}

/** The identity key of the wallet this phone has (or had): `'1'` from before the marker held it, or null. */
export async function markerIdentity(): Promise<string | null> {
  return SecureStore.getItemAsync(ROOT_KEY_PRESENT, markerOptions);
}

function setMarker(rootKeyHex: string): Promise<void> {
  return SecureStore.setItemAsync(ROOT_KEY_PRESENT, identityOf(rootKeyHex), markerOptions);
}

/** Only explicit deletion may fall back to the app check when the vault is lost. */
async function checkUserForDestructive(prompt: string): Promise<void> {
  try {
    await recheck(prompt);
  } catch (e) {
    if (!(e instanceof WalletKeyUnreadable) && !(e instanceof NoUserCheck)) throw e;
    await appLevelCheck(prompt);
  }
}

/**
 * The root key, from the vault (src/platform/keyVault.ts). A plain key from before the vault is
 * sealed into it once. A key is only generated in 'create' mode and only when this phone never
 * had one: a marker without a readable vault is a lost key (restore from the phrase), never a
 * reason to make a new wallet.
 */
async function openRootKey(mode: Mode): Promise<{ rootKeyHex: string; isNew: boolean }> {
  if (await hasVault()) {
    const marker = await markerIdentity();
    if (marker === null) throw new RecoveryPending();
    const rootKeyHex = await unlock(UNLOCK_PROMPT);
    if (marker !== '1' && marker !== identityOf(rootKeyHex)) throw new RecoveryPending();
    // Self-heal: a legacy marker ('1'); a plain key left by an interrupted migration (verified: it
    // is the root key in the clear, and iOS's delete can return without removing anything).
    const legacy = await getState(LEGACY_ROOT_KEY);
    if (legacy !== null && legacy !== rootKeyHex) throw new RecoveryPending();
    if (marker === '1') await setMarker(rootKeyHex);
    if (legacy !== null) await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
    return { rootKeyHex, isNew: false };
  }
  const legacy = await getState(LEGACY_ROOT_KEY);
  if (legacy !== null) {
    const marker = await markerIdentity();
    if (marker !== null && marker !== '1' && marker !== identityOf(legacy)) throw new RecoveryPending();
    await appLevelCheck(UNLOCK_PROMPT);
    // No sentinel here, so any envelope is from an interrupted earlier attempt: replace it.
    await provision(legacy, { migrateLegacy: true });
    if ((await unlock(UNLOCK_PROMPT)) !== legacy) throw new Error('Moving your wallet key failed. Try again.');
    await setMarker(legacy);
    await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
    return { rootKeyHex: legacy, isNew: false };
  }
  if (await currentIdentity() !== null) throw new WalletKeyUnreadable();
  if (mode === 'load') throw new Error('There is no wallet on this phone yet.');
  const rootKeyHex = PrivateKey.fromRandom().toHex();
  await provision(rootKeyHex);
  await setMarker(rootKeyHex);
  return { rootKeyHex, isNew: true };
}

type Opened = { wallet: WalletInterface; isNew: boolean };
/** What build() opened; `close` stops its Monitor, then releases the database. */
type Built = Opened & { close: () => Promise<void> };

let pending: Promise<Built> | null = null;
/**
 * Opens the wallet on its database on this phone, with the Monitor that keeps its transactions
 * moving (src/platform/monitor.ts). Nothing of the wallet's is kept on a server.
 */
async function build(mode: Mode): Promise<Built> {
  await reconcile();
  const c = chain();
  const { rootKeyHex, isNew } = await openRootKey(mode);
  const keyDeriver = new KeyDeriver(new PrivateKey(rootKeyHex, 'hex'));
  const storageManager = new WalletStorageManager(keyDeriver.identityKey);
  const signer = new WalletSigner(c, keyDeriver, storageManager);
  const services = new Services(c);
  const wallet = new Wallet(signer, services);
  const dbKey = walletDatabaseKey(rootKeyHex);
  await migrateLegacyDatabase(c, walletDatabaseName(c, keyDeriver.identityKey), dbKey, keyDeriver.identityKey);
  const local = await openLocalStorage(c, keyDeriver.identityKey, services, dbKey);
  await storageManager.addWalletStorageProvider(local);
  const monitor = createWalletMonitor(c, storageManager, services);
  startMonitor(monitor);
  return {
    wallet,
    isNew,
    close: async () => {
      await stopMonitor(monitor);
      await local.destroy();
    },
  };
}

/** One wallet per app session. A failed attempt is not cached, so the caller can retry. */
function open(mode: Mode): Promise<Built> {
  if (changing) return Promise.reject(new RecoveryPending());
  pending ??= build(mode).catch((e: unknown) => {
    pending = null;
    throw e;
  });
  return pending;
}

function opened({ wallet, isNew }: Built): Opened {
  return { wallet, isNew };
}

/** Onboarding only: opens the wallet, creating the root key if this phone never had one. */
export function loadOrCreateWallet(): Promise<Opened> {
  return open('create').then(opened);
}

/** Everything after onboarding: opens the existing wallet and throws if there is no key. Never creates one. */
export function loadWallet(): Promise<Opened> {
  return open('load').then(opened);
}

export function revealBackupPhrase(): Promise<string> {
  return exclusive(async () => {
    if (await (await journal()).read() || await candidateId()) throw new RecoveryPending();
    const root = await checkedRoot('Show your recovery phrase');
    const marker = await markerIdentity();
    if (marker !== '1' && identityOf(root) !== marker) throw new RecoveryPending();
    return rootKeyToPhrase(root);
  });
}

// One coordinator for the entire operation, including OS prompts, database
// shutdown and publication. Never queue a second destructive user decision.
let changing = false;
async function exclusive<T>(task: () => Promise<T>): Promise<T> {
  if (changing) throw new RecoveryPending();
  changing = true;
  try {
    await pending?.catch(() => undefined);
    return await task();
  } finally {
    changing = false;
  }
}

async function closeSession() {
  if (getFlow().read !== null) throw new Error('Finish the document check before changing wallets.');
  resetSponsorSession();
  const open = await pending?.catch(() => null);
  if (open) await open.close();
  pending = null;
  clearFlow();
  forgetUnlock();
  dropWords();
  setAfterBackup(null);
}

const DELETE_INTENT = 'assert.deleteIntent';

async function clearWalletState() {
  await deleteVerified(BACKUP_CONFIRMED, stateOptions);
  await deleteVerified(PRACTICE, stateOptions);
  await sealedDelete('didState');
  await sealedDelete('pendingSponsor');
  await deletePortrait();
  await forgetPhotoChoice();
  await deleteFaceCheck();
}

async function finishDelete(id: string) {
  if (await SecureStore.getItemAsync(DELETE_INTENT, markerOptions) !== id) throw new RecoveryPending();
  await clearWalletState();
  await deleteVerified(RESTORED, stateOptions);
  await deleteWalletDatabases(chain());
  if (hasWalletDatabase(chain())) throw new RecoveryPending();
  await deleteVerified(ROOT_KEY_PRESENT, markerOptions);
  await destroyVault();
  await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
  await (await journal()).finish({ id, phase: 'deleting' });
  await deleteVerified(DELETE_INTENT, markerOptions);
  notifyBackupReset();
}

export function deleteWalletFromDevice(): Promise<void> {
  return exclusive(async () => {
    const deleting = (await (await journal()).read())?.phase === 'deleting';
    await reconcile();
    if (deleting) return;
    await checkUserForDestructive('Delete your wallet from this phone');
    await closeSession();
    const id = generateKekId();
    await SecureStore.setItemAsync(DELETE_INTENT, id, markerOptions);
    if (await SecureStore.getItemAsync(DELETE_INTENT, markerOptions) !== id) throw new RecoveryPending();
    await (await journal()).begin(id, 'deleting');
    await finishDelete(id);
  });
}

async function verifyDestination(id: string) {
  const stage = await verifyStage(id);
  const c = chain();
  if (stage.network !== c || identityOf(stage.root) !== stage.identity) throw new RecoveryPending();
  await inspectDestination(walletDatabaseName(c, stage.identity), walletDatabaseKey(stage.root), stage.identity, c);
  return stage;
}

// While the decision exists, no ordinary wallet open or signing is allowed.
// Every step can be repeated after an interrupted write or a lost response.
async function publish(id: string, stage: Awaited<ReturnType<typeof verifyStage>>) {
  await stage.activate();
  await setState(RESTORED, stage.identity);
  if (stage.different) await clearWalletState();
  await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
  await setMarker(stage.root);
  await setBackupConfirmed('restored');
  if (await markerIdentity() !== stage.identity || await getState(RESTORED) !== stage.identity || !await backupConfirmed()) {
    throw new RecoveryPending();
  }
  await retirePrevious(id);
  await (await journal()).finish({ id, phase: 'committed' });
  await clearStage(id, false);
}

async function reconcile() {
  const j = await journal();
  const op = await j.read();
  if (!op) {
    // Cleanup after the final SQLite acknowledgement. An unrelated stage
    // (e.g. partial OS restore) must never be treated as an empty wallet.
    const orphan = await candidateId();
    if (orphan) {
      const marker = await markerIdentity();
      if (orphan !== await activeGeneration() || !marker || marker !== await getState(RESTORED) ||
          !await backupConfirmed()) throw new RecoveryPending();
      await clearStage(orphan, false);
    }
    if (await SecureStore.getItemAsync(DELETE_INTENT, markerOptions)) {
      await deleteVerified(DELETE_INTENT, markerOptions);
    }
    return;
  }
  if (op.phase === 'deleting') return finishDelete(op.id);
  if (op.phase === 'preparing') {
    await clearStage(op.id, true);
    await j.finish(op);
    return;
  }
  await publish(op.id, await verifyDestination(op.id));
}

/** Explicit startup step. Presence checks themselves never repair or erase data. */
export function resumeRecovery() {
  return exclusive(reconcile);
}

export async function walletPresent(): Promise<boolean> {
  if (changing || await (await journal()).read() || await candidateId()) throw new RecoveryPending();
  return (await currentIdentity()) !== null;
}

async function currentIdentity(): Promise<string | 'unknown' | null> {
  const marker = await markerIdentity();
  if (marker !== null && marker !== '1') {
    if (!/^0[23][a-f0-9]{64}$/.test(marker)) throw new RecoveryPending();
    const legacy = await getState(LEGACY_ROOT_KEY);
    if (legacy !== null && marker !== identityOf(legacy)) throw new RecoveryPending();
    return marker;
  }
  const legacy = await getState(LEGACY_ROOT_KEY);
  if (legacy !== null) return identityOf(legacy);
  if (marker === '1' || await hasVault() || await hasOrphanEnvelope() || hasWalletDatabase(chain()) ||
      await getState(RESTORED) !== null || await getState(BACKUP_CONFIRMED) !== null) return 'unknown';
  return null;
}

export type Reference = { identity: string | null; generation: string | null };
export async function restoreReference(): Promise<Reference> {
  if (changing || await (await journal()).read() || await candidateId()) throw new RecoveryPending();
  return { identity: await currentIdentity(), generation: await activeGeneration() };
}

/** Proof of control of the current vault, with no provisioning, migration,
 * monitor activity or backup flag writes. Called before entering any words. */
export function backupReference(): Promise<string> {
  return exclusive(async () => {
    if (await (await journal()).read() || await candidateId()) throw new RecoveryPending();
    const root = await checkedRoot('Check your wallet backup');
    const identity = identityOf(root);
    const marker = await markerIdentity();
    if (marker !== '1' && identity !== marker) throw new RecoveryPending();
    return identity;
  });
}

/** A matching, working wallet is a no-op. A lost matching key can be repaired.
 * Replacement always requires both a separate decision and a fresh user check. */
export function restoreWallet(phrase: string, opts: { replace: boolean; expected?: Reference; active?: () => boolean }): Promise<void> {
  return exclusive(async () => {
    const root = phraseToRootKey(phrase);
    const identity = identityOf(root);
    const j = await journal();
    if (await j.read() || await candidateId()) throw new RecoveryPending();
    const current = await currentIdentity();
    const generation = await activeGeneration();
    const checkReference = async () => {
      if (opts.active && !opts.active()) throw new UnlockCancelled();
      if (await currentIdentity() !== current || await activeGeneration() !== generation ||
          (opts.expected && (opts.expected.identity !== current || opts.expected.generation !== generation))) {
        throw new RecoveryPending();
      }
    };
    await checkReference();
    const different = current !== null && current !== identity;
    if (different && (!opts.replace || !opts.expected || !replacementEnabled())) throw new DifferentWallet(current === 'unknown');
    if (current === 'unknown') throw new RecoveryPending();
    if (different) {
      // The public marker alone cannot authorize retiring a different key.
      if (identityOf(await checkedRoot('Replace the wallet on this phone')) !== current) throw new RecoveryPending();
    }
    if (current === identity && generation) {
      try {
        if (identityOf(await checkedRoot('Check this wallet')) !== identity) throw new RecoveryPending();
        await checkReference();
        return;
      } catch (e) {
        if (!(e instanceof WalletKeyUnreadable || e instanceof NoUserCheck)) throw e;
      }
    }
    await checkReference();
    await closeSession();
    const id = generateKekId();
    try {
      await j.begin(id, 'preparing');
      await stageRoot(id, root, identity, chain(), different);
      const stage = await verifyDestination(id);
      if (stage.root !== root) throw new RecoveryPending();
      await checkReference();
      await j.commit(id);
      await publish(id, stage);
    } catch (error) {
      // A rejected commit may already be durable. Consult the decision before
      // discarding anything. Committed operations are replayed on next open.
      const op = await j.read();
      if (op?.phase === 'preparing' && op.id === id) await reconcile();
      else if (op || await candidateId()) throw new RecoveryPending();
      throw error;
    }
  });
}
