import type { FileSummary } from '../recovery/identityFile';
import { checkedQuiz, rememberIntent, forgetIdentityHints } from './identityIntent';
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
import { FileMismatch, initializeDestination, previewStorage, inspectDestination, inspectTransferredFiles, migrateLegacyDatabase } from '../storage/legacyDb';
import { localDatabaseName, openLocalStorage } from '../storage/local';
import { cleanupRecoveryFiles, deleteWalletDatabases, hasDatabaseFile, hasWalletDatabase, onlySetupFile, preserveUnusedFile } from '../storage/walletFiles';
import { backupConfirmed, notifyBackupReset, setBackupConfirmed } from './backupGate';
import {
  NoUserCheck,
  UnlockCancelled,
  activeGeneration,
  candidateId,
  checkedRoot,
  clearStage,
  forgetUnlock,
  hasCachedUnlock,
  hasOrphanEnvelope,
  hasWalletHistory,
  requiresHistoryCheck,
  requireStagedDatabase,
  removeUnselectedAliases,
  unpublishUnused,
  retirePrevious,
  stageRoot,
  verifyStage,
  WalletKeyUnreadable,
  appLevelCheck,
  deleteVerified,
  destroyVault,
  hasVault,
  repairStage,
  stageInfo,
  type Purpose,
  recheck,
  sealedDelete,
  unlock,
} from './keyVault';
import { createWalletMonitor, startMonitor, stopMonitor } from './monitor';
import { BACKUP_CONFIRMED, LEGACY_ROOT_KEY, PRACTICE, TRIAL_HELPER, PILOT_HELPER, ROOT_KEY_PRESENT, getState, setState, markerOptions, stateOptions } from './secureStore';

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
const READY = 'assert.walletReady.v1';
const CHECK_HISTORY = 'assert.checkDidHistory';

async function readyOwner() {
  const raw = await SecureStore.getItemAsync(READY, markerOptions);
  if (raw === null) return null;
  const [network, identity] = raw.split(':');
  if (network !== chain() || !identity || !/^0[23][a-f0-9]{64}$/.test(identity) ||
      raw !== network + ':' + identity) throw new RecoveryPending();
  return identity;
}

async function recordReady(identity: string) {
  await SecureStore.setItemAsync(READY, chain() + ':' + identity, markerOptions);
  if (await readyOwner() !== identity) throw new RecoveryPending();
}

function recordsMissing() {
  return Object.assign(new Error('The saved wallet database is missing.'), { name: 'RecordsMissing' });
}

// Only access this inside a pinned session. Never open a second connection
// while recovering an interrupted action.
export async function activeDidStorage() {
  if (!pending) throw new RecoveryPending();
  return (await pending).local;
}

/** A missing local DID after a restore is not evidence that the wallet never had a DID. */
export async function shouldCheckDidHistory(): Promise<boolean> {
  if (await requiresHistoryCheck()) return true;
  if (await getState(RESTORED) !== null || await getState(CHECK_HISTORY) !== null) return true;
  return pending ? (await pending).local.hasDidActions() : false;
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
async function openRootKey(mode: Mode, allowDegraded: boolean): Promise<{ rootKeyHex: string; isNew: boolean }> {
  if (await hasVault()) {
    const marker = await markerIdentity();
    if (marker === null) throw new MarkerMissing();
    const rootKeyHex = await unlock(UNLOCK_PROMPT);
    if (marker !== '1' && marker !== identityOf(rootKeyHex)) throw new RecoveryPending();
    // Self-heal: a legacy marker ('1'); a plain key left by an interrupted migration (verified: it
    // is the root key in the clear, and iOS's delete can return without removing anything).
    const legacy = await getState(LEGACY_ROOT_KEY);
    if (legacy !== null && legacy !== rootKeyHex) throw new RecoveryPending();
    if (marker === '1') await setMarker(rootKeyHex);
    // Retire any surviving legacy record only after provider registration.
    return { rootKeyHex, isNew: false };
  }
  const legacy = await getState(LEGACY_ROOT_KEY);
  if (legacy !== null) {
    const marker = await markerIdentity();
    if (marker !== null && marker !== '1' && marker !== identityOf(legacy)) throw new RecoveryPending();
    const owner = identityOf(legacy);
    const ready = await readyOwner();
    if (ready && ready !== owner) throw new RecoveryPending();
    if (!hasDatabaseFile(walletDatabaseName(chain(), owner)) && !hasDatabaseFile(localDatabaseName(chain())) &&
        (ready || await priorUse())) throw recordsMissing();
    await appLevelCheck(UNLOCK_PROMPT);
    await install(legacy, 'migrate', identityOf(legacy), allowDegraded);
    return { rootKeyHex: legacy, isNew: false };
  }
  if (await currentIdentity() !== null) throw new WalletKeyUnreadable();
  if (mode === 'load') throw new Error('There is no wallet on this phone yet.');
  const rootKeyHex = PrivateKey.fromRandom().toHex();
  await install(rootKeyHex, 'create', null, allowDegraded);
  return { rootKeyHex, isNew: true };
}

export class MarkerMissing extends RecoveryPending {}

/** An older interrupted creation can leave a readable vault without a marker.
 * Require explicit repair and a fresh unlock, even with a cached session. */
export function repairMarker() {
  return exclusive(async () => {
    if (await deletionIntent() || await (await journal()).read() || await candidateId() ||
        await markerIdentity() !== null || !await activeGeneration()) throw new RecoveryPending();
    const root = await checkedRoot('Check the saved wallet key');
    const identity = identityOf(root);
    const restored = await getState(RESTORED);
    const legacy = await getState(LEGACY_ROOT_KEY);
    const ready = await readyOwner();
    if ((ready !== null && ready !== identity) || (restored !== null && restored !== identity) || (legacy !== null && legacy !== root)) throw new RecoveryPending();
    const exists = await inspectDestination(walletDatabaseName(chain(), identity), walletDatabaseKey(root), identity, chain());
    if (!exists && hasWalletDatabase(chain())) throw new RecoveryPending();
    await setMarker(root);
    if (await markerIdentity() !== identity) throw new RecoveryPending();
  });
}

type Opened = { wallet: WalletInterface; isNew: boolean };
/** What build() opened; `close` stops its Monitor, then releases the database. */
type Built = Opened & { identity: string; generation: string; local: Awaited<ReturnType<typeof openLocalStorage>>; close: () => Promise<void> };

let pending: Promise<Built> | null = null;
let unfinishedClose: Built | null = null;
let jobs = 0;
let locked = false;
let lockEpoch = 0;

// Keep the wallet generation fixed until all asynchronous work has returned,
// including durable writes after navigation away from the initiating screen.
export async function withWalletSession<T>(work: (wallet: WalletInterface) => Promise<T>, allowDegraded = false): Promise<T> {
  if (changing || locked) throw new RecoveryPending();
  jobs++;
  try {
    const { wallet } = await loadWallet(allowDegraded);
    if (locked) throw new RecoveryPending();
    return await work(wallet);
  } finally {
    jobs--;
  }
}

export function withWalletJob<T>(work: (wallet: WalletInterface) => Promise<T>) {
  return withWalletSession(async wallet => {
    if (!pending || (await pending).identity !== await markerIdentity() || !await backupConfirmed() || locked) throw new RecoveryPending();
    return work(wallet);
  });
}

const lockListeners = new Set<() => void>();
export function sessionLocked() { return locked; }
export function subscribeLock(listener: () => void) {
  lockListeners.add(listener);
  return () => { lockListeners.delete(listener); };
}
function setLocked(value: boolean) {
  locked = value;
  for (const listener of lockListeners) listener();
}

export function lockSession() {
  dropWords();
  lockEpoch++;
  // Activation can precede both Home and the first database session.
  if (pending || hasCachedUnlock()) setLocked(true);
  return locked;
}

export async function unlockSession() {
  if (!locked) return;
  const epoch = lockEpoch;
  await exclusive(async () => {
    if (await deletionIntent() || await (await journal()).read() || await candidateId()) throw new RecoveryPending();
    const root = await checkedRoot(UNLOCK_PROMPT, true);
    const marker = await markerIdentity();
    if (marker !== '1' && identityOf(root) !== marker) throw new RecoveryPending();
  });
  // Subscribers may synchronously mount Home and open a session. Release
  // the exclusive coordinator before letting any of them observe unlock.
  if (epoch !== lockEpoch) throw new UnlockCancelled();
  setLocked(false);
}

async function finishClosing() {
  if (unfinishedClose) {
    await unfinishedClose.close();
    unfinishedClose = null;
  }
}

/**
 * Opens the wallet on its database on this phone, with the Monitor that keeps its transactions
 * moving (src/platform/monitor.ts). Nothing of the wallet's is kept on a server.
 */
async function build(mode: Mode, allowDegraded: boolean): Promise<Built> {
  await finishClosing();
  await reconcile();
  const c = chain();
  const { rootKeyHex, isNew } = await openRootKey(mode, allowDegraded);
  const keyDeriver = new KeyDeriver(new PrivateKey(rootKeyHex, 'hex'));
  const storageManager = new WalletStorageManager(keyDeriver.identityKey);
  const signer = new WalletSigner(c, keyDeriver, storageManager);
  const services = new Services(c);
  const wallet = new Wallet(signer, services);
  const dbKey = walletDatabaseKey(rootKeyHex);
  const expected = await readyOwner();
  const destination = walletDatabaseName(c, keyDeriver.identityKey);
  if (expected !== null && expected !== keyDeriver.identityKey) throw new RecoveryPending();
  if (expected && !hasDatabaseFile(destination)) throw recordsMissing();
  await migrateLegacyDatabase(c, destination, dbKey, keyDeriver.identityKey);
  // A pre-upgrade vault is already evidence of use. Only install() may
  // initialize the first database. Normal opening never fills a missing one.
  if (!hasDatabaseFile(destination)) throw recordsMissing();
  const local = await openLocalStorage(c, keyDeriver.identityKey, services, dbKey, undefined, true, destination, true);
  let generation: string;
  try {
    await storageManager.addWalletStorageProvider(local);
    const active = await activeGeneration();
    if (!active) throw new RecoveryPending();
    generation = active;
    if (!expected) await recordReady(keyDeriver.identityKey);
    const legacy = await getState(LEGACY_ROOT_KEY);
    if (legacy !== null) {
      if (legacy !== rootKeyHex) throw new RecoveryPending();
      await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
    }
  } catch (error) {
    await local.destroy();
    throw error;
  }
  const monitor = createWalletMonitor(c, storageManager, services);
  startMonitor(monitor);
  return {
    wallet,
    identity: keyDeriver.identityKey,
    generation,
    local,
    isNew,
    close: async () => {
      await stopMonitor(monitor);
      await local.destroy();
    },
  };
}

/** One wallet per app session. A failed attempt is not cached, so the caller can retry. */
function open(mode: Mode, allowDegraded = false): Promise<Built> {
  if (changing || locked) return Promise.reject(new RecoveryPending());
  if (pending) return checkOpenSession(pending);
  pending = build(mode, allowDegraded).catch(async (e: unknown) => {
    // A canceled first prompt may have been backgrounded before a key
    // existed. Only a demonstrably empty install can release that lock.
    if (locked && mode === 'create' && !hasCachedUnlock()) {
      try {
        if (!await deletionIntent() && !await (await journal()).read() && !await candidateId() &&
            await currentIdentity() === null) setLocked(false);
      } catch { /* unreadable evidence keeps the lock */ }
    }
    pending = null;
    throw e;
  });
  return pending;
}

// A cached connection can outlive its file or its registration. Check
// again on foreground and before handing the wallet to another job.
async function checkOpenSession(session: Promise<Built>) {
  const built = await session;
  const { identity, generation } = built;
  if (await readyOwner() !== identity || await markerIdentity() !== identity ||
      await activeGeneration() !== generation || await deletionIntent() ||
      await (await journal()).read() || await candidateId() ||
      pending !== session || locked) throw new RecoveryPending();
  if (!hasDatabaseFile(walletDatabaseName(chain(), identity))) throw recordsMissing();
  return built;
}

function opened({ wallet, isNew }: Built): Opened {
  return { wallet, isNew };
}

/** Onboarding only: opens the wallet, creating the root key if this phone never had one. */
export function loadOrCreateWallet(allowDegraded = false): Promise<Opened> {
  return open('create', allowDegraded).then(opened);
}

/** Everything after onboarding: opens the existing wallet and throws if there is no key. Never creates one. */
export function loadWallet(allowDegraded = false): Promise<Opened> {
  return open('load', allowDegraded).then(opened);
}

export function revealBackupPhrase(): Promise<string> {
  return exclusive(async () => {
    if (await deletionIntent() || await (await journal()).read() || await candidateId()) throw new RecoveryPending();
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
    await finishClosing();
    return await task();
  } finally {
    changing = false;
  }
}

class WalletBusy extends Error {
  constructor() {
    super('Wait for the current wallet operation to finish.');
    this.name = 'WalletBusy';
  }
}

export function confirmBackupQuiz(active: () => boolean) {
  return exclusive(async () => {
    if (locked || !active() || await deletionIntent() || await (await journal()).read() ||
        await candidateId() || !await activeGeneration() || !await markerIdentity() || !active()) throw new RecoveryPending();
    const marker = await markerIdentity();
    const identity = identityOf(await unlock(UNLOCK_PROMPT));
    if (identity !== marker || await readyOwner() !== identity || locked || !active()) throw new RecoveryPending();
    const restored = await getState(RESTORED);
    if (restored !== null && restored !== identity) {
      if (await readyOwner() !== identity || locked || !active()) throw new RecoveryPending();
      // Keep uncertain history visible. A new quiz may replace a stale
      // wallet association only after checking the actual active root.
      await setState(CHECK_HISTORY, '1');
      await deleteVerified(BACKUP_CONFIRMED, stateOptions);
      await deleteVerified(RESTORED, stateOptions);
    }
    if (locked || !active()) throw new RecoveryPending();
    await setBackupConfirmed();
    await checkedQuiz(identity).catch(() => undefined);
    if (!await backupConfirmed()) throw new RecoveryPending();
  });
}

async function closeSession() {
  if (jobs || getFlow().read !== null) throw new WalletBusy();
  resetSponsorSession();
  const open = await pending?.catch(() => null);
  pending = null;
  unfinishedClose = open ?? null;
  clearFlow();
  forgetUnlock();
  dropWords();
  setAfterBackup(null);
  await finishClosing();
}

const DELETE_INTENT = 'assert.deleteIntent';

async function clearWalletState() {
  await deleteVerified(BACKUP_CONFIRMED, stateOptions);
  await deleteVerified(PRACTICE, stateOptions);
  await deleteVerified(TRIAL_HELPER, stateOptions);
  if (await getState(PILOT_HELPER)) {
    await (await import('../../modules/assert-keystore')).deleteSecret(PILOT_HELPER);
    await deleteVerified(PILOT_HELPER, stateOptions);
  }
  await deleteVerified(CHECK_HISTORY, stateOptions);
  await sealedDelete('didState');
  await sealedDelete('pendingSponsor');
  await deletePortrait();
  await forgetPhotoChoice();
  await deleteFaceCheck();
}

function deletionIntent() {
  return SecureStore.getItemAsync(DELETE_INTENT, markerOptions);
}

export async function deletionPending() {
  return await deletionIntent() !== null || (await (await journal()).read())?.phase === 'deleting';
}

async function recordDelete(value: string) {
  await SecureStore.setItemAsync(DELETE_INTENT, value, markerOptions);
  if (await deletionIntent() !== value) throw new RecoveryPending();
}

async function finishDelete(id: string) {
  const intent = await deletionIntent();
  const generation = await activeGeneration(); // parse before touching records
  const done = 'done:' + id;
  if (!intent || await candidateId()) throw new RecoveryPending();
  if (intent !== done) {
    // Older builds stored just the operation id.
    const [token, network, owner] = intent.split(':');
    if (intent !== id && (token !== id || network !== chain() || !owner ||
        (generation !== null && owner !== generation))) throw new RecoveryPending();
    const subject = await readyOwner() ?? await markerIdentity();
    if (subject) await forgetIdentityHints(subject);
    await clearWalletState();
    await deleteVerified(RESTORED, stateOptions);
    await deleteVerified(READY, markerOptions);
    await cleanupRecoveryFiles();
    await deleteWalletDatabases(chain());
    if (hasWalletDatabase(chain())) throw new RecoveryPending();
    await deleteVerified(ROOT_KEY_PRESENT, markerOptions);
    await destroyVault();
    await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
    await recordDelete(done);
  }
  await verifyDeleted();
  setLocked(false);
  await (await journal()).finish({ id, phase: 'deleting' });
  await deleteVerified(DELETE_INTENT, markerOptions);
  notifyBackupReset();
}

async function verifyDeleted() {
  if (await currentIdentity() !== null || await candidateId()) throw new RecoveryPending();
}

export function deleteWalletFromDevice(): Promise<void> {
  if (jobs) return Promise.reject(new WalletBusy());
  return exclusive(async () => {
    const j = await journal();
    const op = await j.read();
    const intent = await deletionIntent();
    if (op?.phase === 'deleting') return finishDelete(op.id);
    // A surviving intent without its SQLite decision requires a renewed
    // explicit deletion. Never resume deletion from that evidence alone.
    if (intent && !op && !await candidateId() && !intent.startsWith('done:')) {
      const [id, network, owner] = intent.split(':');
      const generation = await activeGeneration();
      if (!id || !/^[a-f0-9]{16}$/.test(id) || (intent !== id &&
          (network !== chain() || !owner || (generation && owner !== generation)))) throw new RecoveryPending();
      await checkUserForDestructive('Finish deleting this wallet from this phone');
      await closeSession();
      await j.begin(id, 'deleting');
      return finishDelete(id);
    }
    await reconcile();
    if (intent) return;
    const generation = await activeGeneration();
    await checkUserForDestructive('Delete your wallet from this phone');
    await closeSession();
    const id = generateKekId();
    await recordDelete([id, chain(), generation ?? 'none'].join(':'));
    await j.begin(id, 'deleting');
    await finishDelete(id);
  });
}

async function verifyDestination(id: string) {
  const stage = await verifyStage(id);
  const c = chain();
  if (stage.network !== c || identityOf(stage.root) !== stage.identity) throw new RecoveryPending();
  const name = walletDatabaseName(c, stage.identity);
  const key = walletDatabaseKey(stage.root);
  if (stage.purpose === 'create') {
    // Only the operation that has already published its own marker can
    // encounter a previously initialized file on replay.
    if (hasDatabaseFile(name)) {
      if (await activeGeneration() !== id || await markerIdentity() !== stage.identity ||
          !await inspectDestination(name, key, stage.identity, c)) throw new RecoveryPending();
      stage.existingDatabase = true;
    } else if (stage.existingDatabase) throw new RecoveryPending();
  } else if (stage.purpose === 'files') await inspectTransferredFiles(name, key, stage.identity, c);
  else if (stage.purpose === 'restore' || stage.purpose === 'migrate') {
    // When the operation already verified a destination, its disappearance
    // must stop replay before a stale legacy copy can take its place.
    if (stage.existingDatabase && !await inspectDestination(name, key, stage.identity, c)) throw new RecoveryPending();
    const hadLegacy = hasDatabaseFile(localDatabaseName(c));
    await migrateLegacyDatabase(c, name, key, stage.identity);
    if (hadLegacy && !hasDatabaseFile(name)) throw recordsMissing();
    if (!stage.existingDatabase && await inspectDestination(name, key, stage.identity, c)) {
      await requireStagedDatabase(id);
      stage.existingDatabase = true;
    }
  }
  return stage;
}

// Exercise the same database initialization and provider registration as
// normal opening, with no monitor, signing, or legacy file migration.
async function verifyStorage(root: string, identity: string, copy?: string) {
  const services = new Services(chain());
  const manager = new WalletStorageManager(identity);
  const local = await openLocalStorage(chain(), identity, services, walletDatabaseKey(root), undefined, true, copy, !copy);
  try {
    await manager.addWalletStorageProvider(local);
  } finally {
    await local.destroy();
  }
}

// While the decision exists, no ordinary wallet open or signing is allowed.
// Every step can be repeated after an interrupted write or a lost response.
async function publish(id: string, stage: Awaited<ReturnType<typeof verifyStage>>, epoch: number) {
  const restored = stage.purpose === 'restore' || stage.purpose === 'files';
  if (stage.purpose !== 'create') {
    if (!stage.existingDatabase && stage.purpose !== 'files') {
      const c = chain();
      await initializeDestination(walletDatabaseName(c, stage.identity), id, walletDatabaseKey(stage.root),
        stage.identity, c, copy => verifyStorage(stage.root, stage.identity, copy));
      await requireStagedDatabase(id);
    } else await verifyStorage(stage.root, stage.identity);
    // Registration can outlive the native protection that was checked at
    // preflight. Re-read it before publishing or retiring anything.
    const live = await verifyStage(id);
    if (live.root !== stage.root || live.identity !== stage.identity || live.network !== chain() ||
        live.purpose !== stage.purpose || live.different !== stage.different) throw new RecoveryPending();
    await live.activate();
  } else await stage.activate();
  if (lockEpoch !== epoch) setLocked(true);
  if (restored) await setState(RESTORED, stage.identity);
  if (stage.different) await clearWalletState();
  await setMarker(stage.root);
  if (await markerIdentity() !== stage.identity) throw new RecoveryPending();
  if (stage.purpose === 'create') {
    if (stage.existingDatabase) await verifyStorage(stage.root, stage.identity);
    else {
      const c = chain();
      await initializeDestination(walletDatabaseName(c, stage.identity), id, walletDatabaseKey(stage.root),
        stage.identity, c, async copy => {
          await verifyStorage(stage.root, stage.identity, copy);
          // Keep the new database disposable until protection works after registration.
          if ((await verifyStage(id)).root !== stage.root) throw new RecoveryPending();
        });
      await requireStagedDatabase(id);
    }
  }
  await recordReady(stage.identity);
  await deleteVerified(LEGACY_ROOT_KEY, stateOptions);
  if (restored) {
    await setBackupConfirmed('restored');
    if (await getState(RESTORED) !== stage.identity || !await backupConfirmed()) throw new RecoveryPending();
  }
  await retirePrevious(id);
  await (await journal()).finish({ id, phase: 'committed' });
  await clearStage(id, false);
  setLocked(lockEpoch !== epoch);
}

async function reconcile() {
  const epoch = lockEpoch;
  const j = await journal();
  const op = await j.read();
  const intent = await deletionIntent();
  if (intent !== null && op?.phase !== 'deleting') {
    if (op || !/^done:[a-f0-9]{16}$/.test(intent)) throw new RecoveryPending();
    await verifyDeleted();
    await deleteVerified(DELETE_INTENT, markerOptions);
    notifyBackupReset();
  }
  if (!op) {
    // Cleanup after the final SQLite acknowledgement. An unrelated stage
    // (e.g. partial OS restore) must never be treated as an empty wallet.
    const orphan = await candidateId();
    if (orphan) {
      const marker = await markerIdentity();
      const info = await committedInfo(orphan);
      const restored = info.purpose === 'restore' || info.purpose === 'files';
      if (!info.activated) {
        const legacy = await getState(LEGACY_ROOT_KEY);
        if (info.purpose !== 'migrate' || info.previous || info.different || !legacy ||
            identityOf(legacy) !== info.identity || (marker && marker !== '1' && marker !== info.identity)) {
          throw new RecoveryPending();
        }
        await appLevelCheck('Resume protecting this wallet');
        if (legacy !== await getState(LEGACY_ROOT_KEY) || lockEpoch !== epoch) throw new RecoveryPending();
        await j.begin(orphan, 'committed');
        return reconcile();
      }
      if (marker !== info.identity || await readyOwner() !== info.identity || (restored && (marker !== await getState(RESTORED) || !await backupConfirmed()))) {
        // The active descriptor is independent evidence of activation. Never
        // select an unpublished candidate just because its journal is gone.
        const stage = await verifyDestination(orphan);
        await j.begin(orphan, 'committed');
        return publish(orphan, stage, epoch);
      }
      // An acknowledgement may be lost on either side of retirement.
      // Verify the live key before deleting any old alias.
      const live = await checkedRoot('Finish checking this wallet');
      if (identityOf(live) !== info.identity) throw new RecoveryPending();
      if (restored || info.purpose === 'migrate' || info.purpose === 'create') {
        const name = walletDatabaseName(chain(), info.identity);
        if ((info.existingDatabase || info.purpose === 'files' || info.purpose === 'migrate' || info.purpose === 'create') &&
            !await inspectDestination(name, walletDatabaseKey(live), info.identity, chain())) throw new RecoveryPending();
        await verifyStorage(live, info.identity);
      }
      await retirePrevious(orphan);
      await clearStage(orphan, false);
    }
    return;
  }
  if (op.phase === 'deleting') return finishDelete(op.id);
  if (op.phase === 'discarding') {
    const remaining = await candidateId();
    const info = remaining ? await stageInfo(remaining) : null;
    if (await hasSetupHistory(info?.identity, op.id) || (remaining && remaining !== op.id) ||
        (info && (info.network !== chain() || info.purpose !== 'create' || info.previous ||
          info.priorIdentity !== null))) throw new RecoveryPending();
    if (info && hasWalletDatabase(chain())) {
      await preserveUnusedFile(chain(), walletDatabaseName(chain(), info.identity), op.id);
    }
    if (info && await readyOwner() === info.identity) await deleteVerified(READY, markerOptions);
    if (info && await markerIdentity() === info.identity) await deleteVerified(ROOT_KEY_PRESENT, markerOptions);
    if (await activeGeneration()) await unpublishUnused(op.id);
    await clearStage(op.id, true);
    await j.finish(op);
    setLocked(false);
    return;
  }
  if (op.phase === 'preparing') {
    const previous = await j.previous(op.id);
    if (!await candidateId() && previous) {
      if (previous.network !== chain()) throw new RecoveryPending();
      await removeUnselectedAliases(op.id, previous.generation);
    } else await clearStage(op.id, true);
    await j.finish(op);
    return;
  }
  if (!await candidateId()) {
    // If both staging copies disappeared, only a first installation
    // can finish without having to account for a previous key.
    const first = await j.first(op.id);
    const ready = await readyOwner();
    const owner = ready ?? await markerIdentity();
    if (!first || first.network !== chain() || !owner ||
        (first.purpose !== 'restore' && first.purpose !== 'create')) throw new RecoveryPending();
    const check = async () => {
      if (epoch !== lockEpoch || await activeGeneration() !== op.id || await markerIdentity() !== owner ||
          await readyOwner() !== ready || await candidateId() || await getState(LEGACY_ROOT_KEY) !== null ||
          await j.previous(op.id) || await deletionIntent()) throw new RecoveryPending();
      if (first.purpose === 'restore' ? await getState(RESTORED) !== owner : await priorUse()) throw new RecoveryPending();
    };
    await check();
    const root = await checkedRoot('Finish checking this wallet');
    if (identityOf(root) !== owner || !await inspectDestination(walletDatabaseName(chain(), owner),
        walletDatabaseKey(root), owner, chain())) throw new RecoveryPending();
    await verifyStorage(root, owner);
    await check();
    if (!ready) await recordReady(owner);
    if (first.purpose === 'restore') await setBackupConfirmed('restored');
    await j.finish(op);
    return;
  }
  const info = await committedInfo(op.id);
  let stage;
  try {
    stage = await verifyDestination(op.id);
  } catch (error) {
    if (!(error instanceof WalletKeyUnreadable) || info.purpose !== 'migrate') throw error;
    const legacy = await getState(LEGACY_ROOT_KEY);
    if (!legacy || identityOf(legacy) !== info.identity || info.previous || info.different) throw new RecoveryPending();
    await appLevelCheck('Repair the saved wallet key');
    await repairStage(op.id, legacy, false);
    stage = await verifyDestination(op.id);
  }
  if (info.purpose === 'migrate') {
    const legacy = await getState(LEGACY_ROOT_KEY);
    if (legacy !== null && legacy !== stage.root) throw new RecoveryPending();
  }
  await publish(op.id, stage, epoch);
}

/** Explicit startup step. Presence checks themselves never repair or erase data. */
export function resumeRecovery() {
  return exclusive(async () => {
    await cleanupRecoveryFiles();
    await reconcile();
  });
}

export async function walletPresent(): Promise<boolean> {
  if (changing || await deletionIntent() || await (await journal()).read() || await candidateId()) throw new RecoveryPending();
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
  if (marker === '1' || await readyOwner() || await hasVault() || await hasOrphanEnvelope() || hasWalletDatabase(chain()) ||
      await priorUse()) return 'unknown';
  return null;
}

async function priorUse() {
  return await getState(RESTORED) !== null || await getState(CHECK_HISTORY) !== null ||
    await getState(BACKUP_CONFIRMED) !== null || await hasWalletHistory();
}

async function committedInfo(id: string) {
  const info = await stageInfo(id);
  const marker = await markerIdentity();
  const legacy = await getState(LEGACY_ROOT_KEY);
  const ready = await readyOwner();
  if (info.network !== chain() || await deletionIntent() ||
      (ready && ready !== info.identity && (!info.different || ready !== info.priorIdentity)) ||
      (marker && marker !== '1' && marker !== info.identity && info.priorIdentity !== undefined && marker !== info.priorIdentity) ||
      (legacy && identityOf(legacy) !== info.identity && identityOf(legacy) !== info.priorIdentity)) throw new RecoveryPending();
  return info;
}

export type Reference = { identity: string | null; generation: string | null; repair?: 'files' | 'committed' | 'orphan' | 'empty' | 'committed-empty' | 'marker' };

async function reference(root?: string, probe = true): Promise<Reference> {
  if (await deletionIntent()) throw new RecoveryPending();
  const op = await (await journal()).read();
  if (op?.phase === 'committed') {
    const info = await committedInfo(op.id);
    if (info.purpose === 'create') throw new RecoveryPending();
    if (info.activated && info.purpose === 'restore' && info.existingDatabase &&
        !hasDatabaseFile(walletDatabaseName(chain(), info.identity)) && !hasDatabaseFile(localDatabaseName(chain()))) {
      const j = await journal();
      const marker = await markerIdentity();
      const ready = await readyOwner();
      const restored = await getState(RESTORED);
      const first = await j.first(op.id);
      // Activation can precede all three owner writes. Only the original
      // first-restore decision can bridge those missing writes.
      const initial = first?.purpose === 'restore' && first.network === chain() &&
        !info.previous && info.priorIdentity === null && !info.different && !await j.previous(op.id) &&
        !await getState(LEGACY_ROOT_KEY) && [marker, ready, restored].every(v => v === null || v === info.identity);
      const registered = marker === info.identity && ready === info.identity && restored === info.identity;
      const previous = info.different ? await j.previous(op.id) : null;
      const retained = previous && previous.network === chain() && previous.generation === info.previous &&
        info.priorIdentity && hasDatabaseFile(walletDatabaseName(chain(), info.priorIdentity));
      if (initial || (registered && (!info.different || retained))) {
        return { identity: info.identity, generation: op.id, repair: 'committed-empty' };
      }
    }
    return { identity: info.identity, generation: op.id, repair: 'committed' };
  }
  if (op) throw new RecoveryPending();
  const orphan = await candidateId();
  if (orphan) {
    const info = await committedInfo(orphan);
    // The local stage alone conveys no consent to change wallets. A fresh
    // decision requires matching words and an independent device check.
    if ((!info.activated && info.different) || info.purpose === 'create' || info.priorIdentity === undefined) throw new RecoveryPending();
    return { identity: info.identity, generation: orphan, repair: 'orphan' };
  }
  const identity = await currentIdentity();
  const generation = await activeGeneration();
  const saved = await readyOwner();
  if (saved && identity !== 'unknown' && saved !== identity) throw new RecoveryPending();
  // When the primary marker disappears the last verified owner still
  // constrains file selection. Never infer a different owner from a file.
  if (root && saved && identity === 'unknown' && identityOf(root) !== saved) throw Object.assign(new FileMismatch(), { lastOwner: saved });
  const owner = saved ?? (identity !== 'unknown' ? identity : null);
  if (root && owner && owner === identityOf(root)) {
    const name = walletDatabaseName(chain(), owner);
    const restored = await getState(RESTORED);
    if (restored !== null && restored !== owner) throw new RecoveryPending();
    if ((saved || generation || await markerIdentity() === owner || await priorUse()) &&
        !hasDatabaseFile(name) && !hasDatabaseFile(localDatabaseName(chain()))) {
      return { identity: owner, generation, repair: 'empty' };
    }
    if (identity === 'unknown' && await markerIdentity() === null) {
      if (probe) await inspectTransferredFiles(name, walletDatabaseKey(root), owner, chain());
      return { identity: owner, generation, repair: 'marker' };
    }
  }
  if (root && !saved && identity === 'unknown' && generation === null && await markerIdentity() === null &&
      !await hasOrphanEnvelope() && !await hasWalletHistory() && await getState(CHECK_HISTORY) === null && await getState(RESTORED) === null && await getState(BACKUP_CONFIRMED) === null &&
      hasWalletDatabase(chain())) {
    const key = identityOf(root);
    if (probe) await inspectTransferredFiles(walletDatabaseName(chain(), key), walletDatabaseKey(root), key, chain());
    return { identity: key, generation: null, repair: 'files' };
  }
  return { identity, generation };
}

export function restoreReference(phrase?: string): Promise<Reference> {
  if (changing) return Promise.reject(Object.assign(new Error('Wallet check in progress.'), { name: 'CheckRunning' }));
  return exclusive(() => reference(phrase ? phraseToRootKey(phrase) : undefined));
}

/** Proof of control of the current vault, with no provisioning, migration,
 * monitor activity or backup flag writes. Called before entering any words. */
export function backupReference(): Promise<string> {
  return exclusive(async () => {
    if (await deletionIntent() || await (await journal()).read() || await candidateId()) throw new RecoveryPending();
    const root = await checkedRoot('Check your wallet backup');
    const identity = identityOf(root);
    const marker = await markerIdentity();
    const ready = await readyOwner();
    if ((marker !== '1' && identity !== marker) || (ready && ready !== identity)) throw new RecoveryPending();
    return identity;
  });
}

/** A matching, working wallet is a no-op. A lost matching key can be repaired.
 * Replacement always requires both a separate decision and a fresh user check. */
export function restoreWallet(phrase: string, opts: { replace: boolean; file?: FileSummary; expected?: Reference; allowDegraded?: boolean; active?: () => boolean }): Promise<void> {
  if (jobs) return Promise.reject(new WalletBusy());
  return exclusive(async () => {
    const root = phraseToRootKey(phrase);
    const identity = identityOf(root);
    const preserve = async (operation: string) => {
      if (opts.file) await rememberIntent(identity, opts.file, operation);
      if (opts.active && !opts.active()) throw new UnlockCancelled();
    };
    const { identity: current, generation, repair } = await reference(root);
    const checkReference = async () => {
      const actual = await reference(root, false);
      if (opts.active && !opts.active()) throw new UnlockCancelled();
      if (actual.identity !== current || actual.generation !== generation || actual.repair !== repair ||
          (repair && !opts.expected) || (opts.expected && (opts.expected.identity !== current ||
          opts.expected.generation !== generation || opts.expected.repair !== repair))) throw new RecoveryPending();
    };
    await checkReference();
    const different = current !== null && current !== identity;
    if (different && (repair || !opts.replace || !opts.expected || !replacementEnabled())) throw new DifferentWallet(current === 'unknown');
    if (current === 'unknown') throw new RecoveryPending();
    if (repair) {
      await appLevelCheck('Repair the saved wallet on this phone');
      await checkReference();
    }
    if ((repair === 'committed' || repair === 'committed-empty' || repair === 'orphan') && generation) {
      await closeSession();
      let checked: Awaited<ReturnType<typeof verifyStage>> | undefined;
      try {
        checked = await verifyStage(generation);
      } catch (error) {
        if (!(error instanceof WalletKeyUnreadable || error instanceof NoUserCheck)) throw error;
        await checkReference();
        await repairStage(generation, root, !!opts.allowDegraded);
      }
      await checkReference();
      await preserve(generation);
      if (repair === 'committed-empty') {
        // Avoid a duplicate prompt when the same staged key just unlocked.
        // Publication still re-reads native protection after registration.
        const stage = checked ?? await verifyStage(generation);
        if (stage.root !== root || stage.identity !== current || stage.network !== chain()) throw new RecoveryPending();
        await checkReference();
        await initializeDestination(walletDatabaseName(chain(), identity), generateKekId(), walletDatabaseKey(root),
          identity, chain(), async copy => {
            await verifyStorage(root, identity, copy);
            await checkReference();
          });
      }
      if (repair === 'orphan') {
        const stage = await verifyDestination(generation);
        if (stage.root !== root) throw new RecoveryPending();
        await preflight(stage);
        const j = await journal();
        await checkReference();
        // One insert records renewed consent. A preparing row would let
        // startup discard an already activated generation after a crash.
        await j.begin(generation, 'committed');
      }
      await reconcile();
      return;
    }
    if (different) {
      // The public marker alone cannot authorize retiring a different key.
      if (identityOf(await checkedRoot('Replace the wallet on this phone')) !== current) throw new RecoveryPending();
    }
    if (repair === 'empty' && pending) {
      // Quiesce an idle stale connection before moving the new file.
      // closeSession refuses in-flight jobs and unfinished sponsor writes.
      await closeSession();
      await checkReference();
    }
    if (current === identity && generation) {
      try {
        if (identityOf(await checkedRoot('Check this wallet')) !== identity) throw new RecoveryPending();
        await checkReference();
        await preserve(generation);
        if (repair === 'empty') {
          // The original records are gone. Preserve uncertainty about past
          // issuance even if this key was first created on this phone.
          await setState(CHECK_HISTORY, '1');
          await checkReference();
          await initializeDestination(walletDatabaseName(chain(), identity), generateKekId(), walletDatabaseKey(root),
            identity, chain(), async copy => {
              await verifyStorage(root, identity, copy);
              await checkReference();
            });
          if (await markerIdentity() === null) await setMarker(root);
          if (await markerIdentity() !== identity) throw new RecoveryPending();
          await recordReady(identity);
          if (opts.active && !opts.active()) throw new UnlockCancelled();
          setLocked(false);
          return;
        }
        if (!pending) {
          const name = walletDatabaseName(chain(), identity);
          await migrateLegacyDatabase(chain(), name, walletDatabaseKey(root), identity);
          if (!await inspectDestination(name, walletDatabaseKey(root), identity, chain())) throw recordsMissing();
          await verifyStorage(root, identity);
        }
        await checkReference();
        if (repair === 'marker') {
          await setMarker(root);
          if (await markerIdentity() !== identity) throw new RecoveryPending();
        }
        setLocked(false);
        return;
      } catch (e) {
        if (!(e instanceof WalletKeyUnreadable || e instanceof NoUserCheck)) throw e;
      }
    }
    await checkReference();
    await closeSession();
    const prior = await currentIdentity();
    const priorReady = await readyOwner();
    const missingMarker = repair === 'files' || repair === 'marker' || (repair === 'empty' && prior === 'unknown');
    if (prior !== (missingMarker ? 'unknown' : current) || (priorReady && priorReady !== current)) throw new RecoveryPending();
    return install(root, repair === 'files' || repair === 'marker' ? 'files' : 'restore', current, !!opts.allowDegraded, async id => {
      if (await deletionIntent() || await activeGeneration() !== generation ||
          await currentIdentity() !== prior || await readyOwner() !== priorReady) throw new RecoveryPending();
      await preserve(id);
    });
  });
}

async function preflight(stage: Awaited<ReturnType<typeof verifyStage>>) {
  if (stage.purpose === 'create') return;
  await previewStorage(walletDatabaseName(chain(), stage.identity), copy =>
    verifyStorage(stage.root, stage.identity, copy));
}

async function hasSetupHistory(unpublished?: string, operation?: string) {
  const marker = await markerIdentity();
  const first = operation && unpublished ? await (await journal()).first(operation) : null;
  const fresh = first?.purpose === 'create' && first.network === chain();
  const ready = await readyOwner();
  const hasFiles = hasWalletDatabase(chain());
  return (marker !== null && marker !== unpublished) || (ready !== null && (!fresh || ready !== unpublished)) ||
    await getState(LEGACY_ROOT_KEY) !== null || await hasOrphanEnvelope() ||
    (hasFiles && (!fresh || !unpublished || !onlySetupFile(chain(), walletDatabaseName(chain(), unpublished)))) ||
    await priorUse();
}

// A previous wallet must still be unlockable. Only a journaled first
// creation with no evidence of use can be discarded after activation.
async function cancellableSetup() {
  const id = await candidateId();
  if (await deletionIntent()) return null;
  const j = await journal();
  const op = await j.read();
  if (!id) {
    if (op?.phase !== 'committed') return null;
    const previous = await j.previous(op.id);
    const prior = await currentIdentity();
    if (!previous || previous.network !== chain() || previous.generation === op.id ||
        await activeGeneration() !== previous.generation || !prior || prior === 'unknown' ||
        await markerIdentity() !== prior) return null;
    return { id: op.id, op, prior, missing: true };
  }
  if (op && (op.id !== id || op.phase !== 'committed')) return null;
  const info = await committedInfo(id);
  if (info.activated) {
    if (!op || info.purpose !== 'create' || info.previous || info.priorIdentity !== null ||
        (info.existingDatabase && !(await j.first(id))) || await hasSetupHistory(info.identity, id)) return null;
    return { id, op, prior: null, unused: true };
  }
  if (info.priorIdentity === undefined) return null;
  const prior = await currentIdentity();
  if (info.previous) {
    if (!info.priorIdentity || prior !== info.priorIdentity) return null;
  } else if ((info.purpose !== 'create' && info.purpose !== 'restore') || prior !== null || info.priorIdentity !== null) return null;
  return { id, op, prior };
}

export async function canCancelSetup() {
  return !!await cancellableSetup();
}

export function cancelSetup() {
  return exclusive(async () => {
    const epoch = lockEpoch;
    const saved = await cancellableSetup();
    if (!saved) throw new RecoveryPending();
    if (saved.prior) {
      const root = await checkedRoot('Keep your previous wallet');
      if (identityOf(root) !== saved.prior) throw new RecoveryPending();
      const name = walletDatabaseName(chain(), saved.prior);
      if (!await inspectDestination(name, walletDatabaseKey(root), saved.prior, chain())) throw new RecoveryPending();
      await verifyStorage(root, saved.prior);
    } else await appLevelCheck('Discard unfinished setup');
    const again = await cancellableSetup();
    if (again?.id !== saved.id || again.prior !== saved.prior || again.missing !== saved.missing || again.unused !== saved.unused) throw new RecoveryPending();
    const j = await journal();
    if (epoch !== lockEpoch) throw new UnlockCancelled();
    if (again.unused) await j.discardUnused(saved.id);
    else if (again.op) await j.cancelBeforeActivation(saved.id);
    else await j.begin(saved.id, 'preparing');
    await reconcile();
  });
}

async function install(root: string, purpose: Purpose, current: string | null, allowDegraded: boolean,
  beforeCommit?: (id: string) => Promise<void>) {
  const j = await journal();
  const id = generateKekId();
  const epoch = lockEpoch;
  try {
    await j.begin(id, 'preparing');
    const identity = identityOf(root);
    const name = walletDatabaseName(chain(), identity);
    const hadFile = (purpose === 'restore' || purpose === 'migrate') && hasDatabaseFile(name);
    const hadLegacy = (purpose === 'restore' || purpose === 'migrate') && hasDatabaseFile(localDatabaseName(chain()));
    await stageRoot(id, root, identity, chain(), current, purpose, allowDegraded, hadFile);
    const stage = await verifyDestination(id);
    if (stage.root !== root) throw new RecoveryPending();
    if (hadLegacy && !stage.existingDatabase) throw recordsMissing();
    await preflight(stage);
    const previous = await activeGeneration();
    if (previous) await j.rememberPrevious(id, previous, chain());
    else if (!current && (purpose === 'create' || purpose === 'restore')) await j.rememberFirst(id, chain(), purpose);
    await beforeCommit?.(id);
    await j.commit(id);
    await publish(id, stage, epoch);
  } catch (error) {
    const op = await j.read();
    if (op?.phase === 'preparing' && op.id === id) await reconcile();
    else if (op || await candidateId()) throw new RecoveryPending();
    throw error;
  }
}

// A file picker can suspend the app. Pick first, then authenticate and bind
// all reads/writes to the current session, without holding the OS picker open.
export async function withIdentityRecords<T>(prompt: string, live: () => boolean,
  work: (wallet: WalletInterface, db: Built['local'], active: () => boolean) => Promise<T>) {
  await loadWallet();
  if (jobs || getFlow().read !== null) throw new WalletBusy();
  return exclusive(async () => {
    const epoch = lockEpoch;
    const session = pending;
    const active = () => live() && !locked && epoch === lockEpoch && pending === session;
    if (!session || !active() || !await backupConfirmed()) throw new RecoveryPending();
    const { wallet, local, identity } = await checkOpenSession(session);
    if (identityOf(await checkedRoot(prompt)) !== identity || !active()) throw new UnlockCancelled();
    await checkOpenSession(session);
    const result = await work(wallet, local, active);
    await checkOpenSession(session);
    if (!active()) throw new UnlockCancelled();
    return result;
  });
}
