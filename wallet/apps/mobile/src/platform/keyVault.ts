import { Utils } from '@bsv/sdk';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as Keystore from '../../modules/assert-keystore';
import { walletStateKey } from '../secrets/dbKey';
import { generateKek, generateKekId, openSecret, sealSecret, type SecretName } from '../secrets/envelope';

/**
 * The wallet key at rest, after bsv-wallet's secrets scheme: a random key-encryption key (KEK)
 * held by the phone's secure hardware behind its own user check (biometric or device PIN,
 * `modules/assert-keystore`), and the root key sealed under it (`src/secrets/envelope.ts`). Two
 * pieces of wallet state are sealed under a key derived from the root key instead
 * (`walletStateKey`), so restoring the phrase brings them back. The KEK is read once per app
 * process; showing the recovery phrase and deleting the wallet ask again (`recheck`).
 *
 * Policies, weakest first: `dev-plain` (dev builds on a device without a screen lock),
 * `degraded` (a screen lock exists but the OS can't gate a key: the app-level prompt runs, and
 * the app says so), `protected` (the OS enforces the check).
 *
 * The sentinel (`assert.vault`) names the KEK id, its policy and its keystore alias. It is the
 * single commit point: an upgrade stores the same KEK under a stronger alias, switches the
 * sentinel (naming the old alias as retired), deletes the old alias, then drops the retired
 * name. The envelope and sealed values never change, and an interrupted upgrade finishes on the
 * next unlock, which stays locked until the old alias is gone. The upgrade runs on a process's
 * first unlock only, before any wallet is open. Operations run one at a time.
 *
 * SECURITY: never log what passes through here.
 */

export type VaultPolicy = 'protected' | 'degraded' | 'dev-plain';
type SealedName = Exclude<SecretName, 'rootKey' | BlobName>;
/** Sealed values kept in files rather than the keychain (too large for it). */
export type BlobName = 'portrait' | 'faceCheck';
type KekRef = { policy: VaultPolicy; alias: string };
/** `retired`: the weaker alias an upgrade replaced, until its delete is confirmed. */
type Sentinel = { v: 1 | 2; createdHere?: boolean; envelope?: ReturnType<typeof sealSecret>; kekId: string; policy: VaultPolicy; alias: string; retired?: KekRef };

export class WalletKeyUnreadable extends Error {
  constructor() {
    super('Your wallet key can no longer be unlocked on this phone. Restore it from your recovery phrase.');
    this.name = 'WalletKeyUnreadable';
  }
}
export class UnlockCancelled extends Error {
  constructor() {
    super('Unlock was cancelled or did not succeed.');
    this.name = 'UnlockCancelled';
  }
}
export class NoScreenLock extends Error {
  constructor() {
    super('Set a screen lock (PIN, pattern or password) on this device, then try again.');
    this.name = 'NoScreenLock';
  }
}
/** The OS can't run the check this key needs (Android 7-10: no fingerprint enrolled, or no fingerprint hardware). */
export class NoUserCheck extends Error {
  constructor() {
    super("This phone can't check your fingerprint, so it can't unlock your wallet key. Add a fingerprint in Settings, or restore your wallet from its recovery phrase.");
    this.name = 'NoUserCheck';
  }
}
export class VaultLocked extends Error {
  constructor() {
    super('The wallet is locked.');
    this.name = 'VaultLocked';
  }
}
export class DeleteIncomplete extends Error {
  constructor() {
    super('Some wallet data could not be deleted from this phone. Try again.');
    this.name = 'DeleteIncomplete';
  }
}

export class VaultExists extends Error {
  constructor() {
    super('This phone already has a wallet key.');
    this.name = 'VaultExists';
  }
}

const ENVELOPE = 'assert.rootKeyEnvelope';
const SENTINEL = 'assert.vault';
const SEALED: Record<SealedName, { key: string; legacy: string }> = {
  didState: { key: 'assert.didState.sealed', legacy: 'assert.didState' },
  pendingSponsor: { key: 'assert.pendingSponsor.sealed', legacy: 'assert.pendingSponsorPayment' },
};
// Ciphertext and a non-secret marker: readable after first unlock, never leaves this device.
const STORE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
// Where the legacy plain wallet state was written (src/platform/secureStore.ts stateOptions).
const LEGACY: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY };
const RANK: Record<VaultPolicy, number> = { 'dev-plain': 0, degraded: 1, protected: 2 };

// Values sealed under the state key carry this in the envelope's kekId field.
const STATE_ID = 'root';

let held: { kek: number[]; kekId: string; state: number[] } | null = null;
// Whether this process's first unlock (or a provision) has run: the upgrade check runs only
// before it, while no wallet is open, so a flow holding the wallet never loses the KEK to it.
let upgradeChecked = false;

// One vault operation at a time: two prompts at once cancel each other on Android, and two
// upgrades at once could leave the sentinel and the keystore disagreeing.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(f: () => Promise<T>): Promise<T> {
  const run = queue.then(f, f);
  queue = run.catch(() => undefined);
  return run;
}

function devBuild(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__;
}

export function resolvePolicy(level: Keystore.KeystoreLevel, dev: boolean): VaultPolicy | null {
  if (level === 'protected') return 'protected';
  if (level === 'degraded') return 'degraded';
  return dev ? 'dev-plain' : null;
}

/** The sentinel, null when there is none. A sentinel that exists but can't be parsed is unreadable, never "no vault". */
function validRef(ref: KekRef, id: string) {
  const base = 'assert.kek.' + id;
  return /^[a-f0-9]{16}$/.test(id) && Object.hasOwn(RANK, ref.policy) &&
    [base, base + '.' + ref.policy, base + '.repair'].includes(ref.alias);
}

async function readSentinel(): Promise<Sentinel | null> {
  const raw = await SecureStore.getItemAsync(SENTINEL, STORE);
  if (raw === null) return null;
  let s: Partial<Sentinel> | null;
  try {
    s = JSON.parse(raw) as Partial<Sentinel>;
  } catch {
    throw new WalletKeyUnreadable();
  }
  if ((s?.v !== 1 && s?.v !== 2) || (s.v === 2 && !s.envelope) || typeof s.kekId !== 'string' || (s.policy !== 'protected' && s.policy !== 'degraded' && s.policy !== 'dev-plain')) {
    throw new WalletKeyUnreadable();
  }
  const alias = s.alias ?? (s.v === 1 ? `assert.kek.${s.kekId}` : '');
  const r = s.retired;
  if (!validRef({ alias, policy: s.policy }, s.kekId) ||
      (r !== undefined && (!r || !validRef(r, s.kekId) || alias === r.alias))) throw new WalletKeyUnreadable();
  const retired = r;
  return { v: s.v, createdHere: s.createdHere === true, envelope: s.envelope, kekId: s.kekId, policy: s.policy, alias, ...(retired ? { retired } : {}) };
}

function writeSentinel(s: Sentinel): Promise<void> {
  return SecureStore.setItemAsync(SENTINEL, JSON.stringify(s), STORE);
}

/** Whether this phone has a wallet key, readable or not (no prompt). */
export async function hasVault(): Promise<boolean> {
  return (await SecureStore.getItemAsync(SENTINEL, STORE)) !== null;
}

/** The protection this phone's wallet key has, or null when there is none or it is unreadable (no prompt). */
export async function currentPolicy(): Promise<VaultPolicy | null> {
  return (await readSentinel().catch(() => null))?.policy ?? null;
}

/** App-level Face ID / fingerprint / passcode check; used where the OS can't gate the key. */
export async function appLevelCheck(promptMessage: string): Promise<void> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false });
  if (r.success) return;
  if (r.error === 'passcode_not_set' || r.error === 'not_enrolled') throw new NoScreenLock();
  if (r.error === 'lockout' || r.error === 'not_available') throw new CheckUnavailable();
  throw new UnlockCancelled();
}

export class CheckUnavailable extends Error {
  constructor() {
    super('Device check temporarily unavailable. Unlock your phone and try again later.');
    this.name = 'CheckUnavailable';
  }
}

async function putKek(policy: VaultPolicy, alias: string, kek: number[], prompt: string): Promise<void> {
  const hex = Utils.toHex(kek);
  if (policy === 'dev-plain') {
    await SecureStore.setItemAsync(alias, hex, STORE);
    return;
  }
  try {
    await Keystore.putSecret(alias, hex, policy, prompt);
  } catch (e) {
    throw mapKeystoreError(e);
  }
}

async function readKek(s: Sentinel, prompt: string): Promise<string | null> {
  if (s.policy === 'dev-plain') return SecureStore.getItemAsync(s.alias, STORE);
  try {
    return await Keystore.getSecret(s.alias, prompt);
  } catch (e) {
    throw mapKeystoreError(e);
  }
}

/** Throws if the KEK may still be there: a dev-plain one is read back (it is plain in the keychain). */
async function deleteKek({ policy, alias }: KekRef): Promise<void> {
  if (policy === 'dev-plain') await deleteVerified(alias, STORE);
  else await Keystore.deleteSecret(alias);
}

// Temporary failures must not trigger the lost-key repair path.
function mapKeystoreError(e: unknown): Error {
  const code = (e as { code?: unknown })?.code;
  if (code === 'lockout' || code === 'unavailable') return new CheckUnavailable();
  if (code === 'cancelled') return new UnlockCancelled();
  if (code === 'invalidated') return new WalletKeyUnreadable();
  if (code === 'nocheck') return new NoUserCheck();
  return e instanceof Error ? e : new Error('The wallet key store is not available.');
}

/** Where the OS can't check the user itself, the app does, before the key is read. */
async function appCheckIfNeeded(s: Sentinel, prompt: string): Promise<void> {
  if (s.policy === 'degraded' || (s.policy === 'dev-plain' && !devBuild())) await appLevelCheck(prompt);
}

/**
 * Seals `rootKeyHex` under a new KEK and makes it this phone's wallet key. Writes the KEK, then
 * the envelope, then the sentinel, so an interrupted provision leaves no sentinel. Refuses when
 * a vault exists (readable or not) even for a legacy migration. A plain legacy
 * root may be sealed again when an interrupted migration left only an envelope.
 */
export function provision(rootKeyHex: string, opts: { migrateLegacy?: boolean; prompt?: string } = {}): Promise<VaultPolicy> {
  return serial(async () => {
    if (await hasVault() || await candidateId() || (!opts.migrateLegacy && await hasOrphanEnvelope())) throw new VaultExists();
    const policy = resolvePolicy(await Keystore.capability(), devBuild());
    if (policy === null) throw new NoScreenLock();
    const kek = generateKek();
    const kekId = generateKekId();
    const alias = `assert.kek.${kekId}`;
    await putKek(policy, alias, kek, opts.prompt ?? 'Protect your wallet key');
    const envelope = sealSecret(kek, kekId, 'rootKey', rootKeyHex);
    await SecureStore.setItemAsync(ENVELOPE, JSON.stringify(envelope), STORE);
    await writeSentinel({ v: 1, createdHere: !opts.migrateLegacy, kekId, policy, alias });
    held = { kek, kekId, state: walletStateKey(rootKeyHex) };
    upgradeChecked = true;
    return policy;
  });
}

/** A v2 record carries its own encrypted envelope. Older builds reject it instead
 * of unlocking a retired wallet. Only the restore coordinator activates a stage. */
export type Purpose = 'restore' | 'create' | 'migrate' | 'files';
type Candidate = {
  purpose?: Purpose;
  priorIdentity?: string | null;
  existingDatabase?: boolean;
  originalPolicy?: VaultPolicy;
  next: Sentinel;
  previous: Sentinel | null;
  different: boolean;
  identity: string;
  network: string;
};
const CANDIDATE = 'assert.vault.candidate';

export async function activeGeneration(): Promise<string | null> {
  return (await readSentinel())?.kekId ?? null;
}

export async function hasOrphanEnvelope(): Promise<boolean> {
  return (await SecureStore.getItemAsync(ENVELOPE, STORE)) !== null;
}

/** Older vaults have no reliable evidence of where this identity began. */
export async function requiresHistoryCheck(): Promise<boolean> {
  const vault = await readSentinel();
  return vault !== null && !vault.createdHere;
}

// An independent device-only copy lets a single missing SecureStore
// entry recover without inferring which wallet to select from a marker.
// The SQLite decision still controls publication. Neither copy is plaintext.
const RECOVERY_COPY = 'assert.vault.recoveryCopy';
async function readCandidate() {
  const primary = await SecureStore.getItemAsync(CANDIDATE, STORE);
  const copy = await SecureStore.getItemAsync(RECOVERY_COPY, STORE);
  if (primary !== null && copy !== null && primary !== copy) {
    // A verified repair or database promotion can update the primary
    // before its mirror. The selected operation itself must never change.
    const selection = (raw: string) => {
      const c = JSON.parse(raw) as Candidate;
      return JSON.stringify([c.next.kekId, c.identity, c.network, c.previous, c.purpose, c.priorIdentity, c.different]);
    };
    if (selection(primary) !== selection(copy) ||
        (JSON.parse(copy).existingDatabase && !JSON.parse(primary).existingDatabase)) throw new WalletKeyUnreadable();
  }
  return primary ?? copy;
}

async function saveCandidate(c: Candidate) {
  const raw = JSON.stringify(c);
  for (const name of [CANDIDATE, RECOVERY_COPY]) {
    await SecureStore.setItemAsync(name, raw, STORE);
    if (await SecureStore.getItemAsync(name, STORE) !== raw) throw new WalletKeyUnreadable();
  }
}

export async function candidateId(): Promise<string | null> {
  const raw = await readCandidate();
  if (raw === null) return null;
  const id = (JSON.parse(raw) as Candidate)?.next?.kekId;
  if (!id || !/^[a-f0-9]{16}$/.test(id)) throw new WalletKeyUnreadable();
  return id;
}

async function candidate(id: string): Promise<Candidate> {
  const raw = await readCandidate();
  const c: Candidate | null = raw === null ? null : JSON.parse(raw);
  if (!c || c.next?.v !== 2 || c.next.kekId !== id || !validRef(c.next, id) || c.next.retired ||
      c.next.alias !== 'assert.kek.' + id + (c.originalPolicy ? '.repair' : '') ||
      (c.originalPolicy !== undefined && !Object.hasOwn(RANK, c.originalPolicy)) ||
      !c.next.envelope || c.previous?.kekId === id ||
      (c.previous !== null && (!c.previous || !validRef(c.previous, c.previous.kekId) ||
        (c.previous.retired && !validRef(c.previous.retired, c.previous.kekId)))) ||
      (c.existingDatabase !== undefined && typeof c.existingDatabase !== 'boolean') ||
      (c.priorIdentity !== undefined && (c.priorIdentity !== null && !/^0[23][a-f0-9]{64}$/.test(c.priorIdentity) ||
        c.different !== (c.priorIdentity !== null && c.priorIdentity !== c.identity))) ||
      typeof c.different !== 'boolean' || !/^0[23][a-f0-9]{64}$/.test(c.identity) ||
      !['restore', 'create', 'migrate', 'files'].includes(c.purpose ?? 'restore') ||
      (c.different && (!c.previous || (c.purpose ?? 'restore') !== 'restore'))) {
    throw new WalletKeyUnreadable();
  }
  return c;
}

export async function stageInfo(id: string) {
  const c = await candidate(id);
  const current = await activeGeneration();
  if (current !== id && current !== (c.previous?.kekId ?? null)) throw new WalletKeyUnreadable();
  return { identity: c.identity, network: c.network, purpose: c.purpose ?? 'restore', priorIdentity: c.priorIdentity,
    existingDatabase: c.existingDatabase, activated: current === id, previous: c.previous?.kekId ?? null, different: c.different };
}

export class ConsentRequired extends Error {
  constructor() {
    super('Review screen lock protection before continuing.');
    this.name = 'ConsentRequired';
  }
}

async function writingPolicy(allowDegraded: boolean) {
  const policy = resolvePolicy(await Keystore.capability().catch(e => { throw mapKeystoreError(e); }), devBuild());
  if (!policy) throw new NoScreenLock();
  if (policy === 'degraded' && !allowDegraded) throw new ConsentRequired();
  return policy;
}

export function stageRoot(id: string, root: string, identity: string, network: string,
  priorIdentity: string | null, purpose: Purpose, allowDegraded: boolean, existingDatabase = false) {
  return serial(async () => {
    const previous = await readSentinel();
    if (previous?.kekId === id || await candidateId()) throw new VaultExists();
    const policy = await writingPolicy(allowDegraded);
    const kek = generateKek();
    const next: Sentinel = {
      v: 2, createdHere: purpose === 'create', kekId: id, alias: 'assert.kek.' + id, policy,
      envelope: sealSecret(kek, id, 'rootKey', root),
    };
    const different = priorIdentity !== null && priorIdentity !== identity;
    const c: Candidate = { next, previous, identity, network, different, purpose, priorIdentity, existingDatabase };
    // Persist the reference before touching the native alias so a cancelled
    // prompt or a process kill always leaves enough information to clean up.
    await saveCandidate(c);
    if (await candidateId() !== id) throw new WalletKeyUnreadable();
    await putKek(policy, next.alias, kek, 'Protect your wallet');
  });
}

// A legacy export can produce a database between staging and selection.
// Replay must never silently initialize a replacement if it later disappears.
export function requireStagedDatabase(id: string) {
  return serial(async () => {
    const c = await candidate(id);
    await saveCandidate({ ...c, existingDatabase: true });
    if (!(await candidate(id)).existingDatabase) throw new WalletKeyUnreadable();
  });
}

// Only after a committed native secret was lost and the matching words
// and device check were verified. Never overwrite the original alias.
export function repairStage(id: string, root: string, allowDegraded: boolean) {
  return serial(async () => {
    const c = await candidate(id);
    const policy = await writingPolicy(allowDegraded);
    const kek = generateKek();
    c.originalPolicy ??= c.next.policy;
    c.next = { ...c.next, policy, alias: 'assert.kek.' + id + '.repair',
      envelope: sealSecret(kek, id, 'rootKey', root) };
    await saveCandidate(c);
    await putKek(policy, c.next.alias, kek, 'Repair this wallet');
  });
}

export function verifyStage(id: string) {
  return serial(async () => {
    const c = await candidate(id);
    const s = c.next;
    await appCheckIfNeeded(s, 'Verify your wallet');
    const hex = await readKek(s, 'Verify your wallet');
    if (!hex) throw new WalletKeyUnreadable();
    const kek = Utils.toArray(hex, 'hex');
    const root = await openRootKey(kek, s);
    return {
      identity: c.identity, network: c.network, different: c.different, root, existingDatabase: c.existingDatabase, purpose: c.purpose ?? 'restore',
      // Called only after the durable decision. Replaying a committed operation
      // is safe even if the previous write succeeded but its reply was lost.
      activate: () => serial(async () => {
        const current = await activeGeneration();
        if (current !== id && current !== (c.previous?.kekId ?? null)) throw new WalletKeyUnreadable();
        await writeSentinel(s);
        const installed = await readSentinel();
        if (!installed || installed.kekId !== id || await openRootKey(kek, installed) !== root) {
          throw new WalletKeyUnreadable();
        }
        held = { kek, kekId: id, state: walletStateKey(root) };
        // A replay may now have stronger protection available.
        upgradeChecked = false;
      }),
    };
  });
}

export function retirePrevious(id: string) {
  return serial(async () => {
    const { previous, originalPolicy } = await candidate(id);
    if (await activeGeneration() !== id) throw new WalletKeyUnreadable();
    if (originalPolicy) await deleteKek({ alias: 'assert.kek.' + id, policy: originalPolicy });
    if (previous?.retired) await deleteKek(previous.retired);
    if (previous) await deleteKek(previous);
    await deleteVerified(ENVELOPE, STORE);
  });
}

// Only after the coordinator has recorded explicit consent and established
// there is no previous selection, marker, history or database.
export function unpublishUnused(id: string) {
  return serial(async () => {
    const c = await candidate(id);
    const selected = await readSentinel();
    if (c.purpose !== 'create' || c.previous || c.priorIdentity !== null || !c.next.createdHere ||
        !selected?.createdHere || selected.kekId !== id || selected.alias !== c.next.alias ||
        selected.retired) throw new WalletKeyUnreadable();
    await deleteVerified(SENTINEL, STORE);
    forgetUnlock();
  });
}

export function removeUnselectedAliases(id: string, previous: string) {
  return serial(async () => {
    if (!/^[a-f0-9]{16}$/.test(id) || id === previous || await activeGeneration() !== previous ||
        await candidateId()) throw new WalletKeyUnreadable();
    for (const alias of ['assert.kek.' + id, 'assert.kek.' + id + '.repair']) {
      await Keystore.deleteSecret(alias);
      await deleteVerified(alias, STORE);
    }
  });
}

export function clearStage(id: string, discard: boolean) {
  return serial(async () => {
    if (await candidateId() === null) return;
    const c = await candidate(id);
    if (discard) {
      if ((await activeGeneration()) !== (c.previous?.kekId ?? null)) throw new WalletKeyUnreadable();
      await deleteKek(c.next);
      if (c.originalPolicy) await deleteKek({ alias: 'assert.kek.' + id, policy: c.originalPolicy });
    } else if (await activeGeneration() !== id) throw new WalletKeyUnreadable();
    await deleteVerified(RECOVERY_COPY, STORE);
    await deleteVerified(CANDIDATE, STORE);
  });
}

/** The root key. One OS check per app process; later calls reuse the KEK held in memory. */
export function unlock(prompt: string): Promise<string> {
  return serial(async () => {
    const s = await readSentinel();
    if (s === null) throw new WalletKeyUnreadable();
    let kek: number[];
    if (held !== null && held.kekId === s.kekId) {
      kek = held.kek;
    } else {
      await appCheckIfNeeded(s, prompt);
      const hex = await readKek(s, prompt);
      if (hex === null) throw new WalletKeyUnreadable();
      kek = Utils.toArray(hex, 'hex') as number[];
    }
    const rootKey = await openRootKey(kek, s);
    // A required upgrade must finish before the first unlock holds the KEK (bsv-wallet's rule): a
    // release build never opens a wallet on a KEK a weaker policy guarded. A failure leaves nothing
    // in memory, including a KEK a recheck just read, and the next unlock tries again. Once a
    // wallet is open, protection the phone gains later waits for the next launch.
    if (!upgradeChecked) {
      try {
        await upgradeIfNeeded(s, kek);
      } catch (e) {
        held = null;
        throw e;
      }
      upgradeChecked = true;
    }
    held = { kek, kekId: s.kekId, state: walletStateKey(rootKey) };
    return rootKey;
  });
}

async function openRootKey(kek: number[], s: Sentinel): Promise<string> {
  const { kekId } = s;
  if (s.v === 2) {
    try { return openSecret(kek, kekId, 'rootKey', s.envelope); }
    catch { throw new WalletKeyUnreadable(); }
  }
  const raw = await SecureStore.getItemAsync(ENVELOPE, STORE);
  if (raw === null) throw new WalletKeyUnreadable();
  try {
    return openSecret(kek, kekId, 'rootKey', JSON.parse(raw));
  } catch {
    throw new WalletKeyUnreadable();
  }
}

/**
 * In a release build, a vault provisioned weaker than this phone can now do (a dev build's
 * dev-plain, or degraded before strong biometrics were enrolled) moves the same KEK under the
 * stronger protection: new alias, sentinel switch (old alias retired), old alias deleted. An
 * earlier upgrade that didn't get to delete its old alias finishes that first.
 */
async function upgradeIfNeeded(s: Sentinel, kek: number[]): Promise<void> {
  if (s.retired) {
    await retire(s, s.retired);
    s = { ...s, retired: undefined };
  }
  if (devBuild()) return;
  const target = resolvePolicy(await Keystore.capability(), false);
  if (target === null || RANK[target] <= RANK[s.policy]) return;
  const alias = `assert.kek.${s.kekId}.${target}`;
  const next = { ...s, policy: target, alias, retired: { policy: s.policy, alias: s.alias } };
  // Record the unused alias before creation. On either side of the
  // switch a restart can remove exactly the unselected handle.
  await writeSentinel({ ...s, retired: { alias, policy: target } });
  const prepared = await readSentinel();
  if (prepared?.alias !== s.alias || prepared.retired?.alias !== alias ||
      prepared.retired.policy !== target) throw new WalletKeyUnreadable();
  try {
    await putKek(target, alias, kek, 'Protect your wallet key');
    await appCheckIfNeeded(next, 'Verify stronger protection');
    const saved = await readKek(next, 'Verify stronger protection');
    if (!saved || saved !== Utils.toHex(kek)) throw new WalletKeyUnreadable();
    await openRootKey(Utils.toArray(saved, 'hex'), next);
  } catch (error) {
    await retire(s, next);
    throw error;
  }
  // From here on a lost acknowledgement may mean the switch succeeded.
  // Leave both handles intact until the stored decision is read back.
  await writeSentinel(next);
  const installed = await readSentinel();
  if (!installed || installed.kekId !== s.kekId || installed.alias !== alias || installed.policy !== target ||
      installed.retired?.alias !== s.alias || await openRootKey(kek, installed) !== await openRootKey(kek, s)) {
    throw new WalletKeyUnreadable();
  }
  await retire(installed, next.retired);
}

/** Deletes the retired alias, then drops it from the sentinel. Throws (and the vault stays locked) if the delete fails. */
async function retire(s: Sentinel, old: KekRef): Promise<void> {
  await deleteKek(old);
  await writeSentinel({ ...s, retired: undefined });
}

/** Fresh user check (showing the phrase): the OS reads the KEK again, or the app prompt where it can't. */
export async function recheck(prompt: string): Promise<void> {
  await checkedRoot(prompt, true);
}

export function checkedRoot(prompt: string, cache = false): Promise<string> {
  return serial(async () => {
    const s = await readSentinel();
    if (s === null) throw new WalletKeyUnreadable();
    // On protected the read itself is the check. Elsewhere the read asks nothing and the app check
    // follows it, so a lost key fails before any prompt (delete then asks its own app check once).
    const hex = await readKek(s, prompt);
    if (hex === null) throw new WalletKeyUnreadable();
    await appCheckIfNeeded(s, prompt);
    // Keep what was just read, so an unlock that follows (showing the phrase before the wallet was
    // opened in this process) doesn't ask a second time.
    const kek = Utils.toArray(hex, 'hex') as number[];
    const root = await openRootKey(kek, s);
    if (cache) held = { kek, kekId: s.kekId, state: walletStateKey(root) };
    return root;
  });
}

export async function sealedGet(name: SealedName): Promise<string | null> {
  if (held === null) throw new VaultLocked();
  const { key, legacy } = SEALED[name];
  const raw = await SecureStore.getItemAsync(key, STORE);
  if (raw !== null) {
    let blob: unknown;
    try {
      blob = JSON.parse(raw);
      return openSecret(held.state, STATE_ID, name, blob);
    } catch {
      // Not sealed under this wallet's state key.
    }
    try {
      // Sealed under the KEK by an earlier build: reseal under the state key.
      const value = openSecret(held.kek, held.kekId, name, blob);
      await sealedSet(name, value);
      return value;
    } catch {
      // A read or reseal failure is not proof of absence. Preserve the evidence
      // and block creation of another DID or sponsorship payment.
      throw new Error('Saved wallet history could not be verified. Keep this phone and retry.');
    }
  }
  // Unbound plaintext cannot prove its owner. Retain the original for
  // investigation, without attaching it to whichever wallet opened next.
  if (await SecureStore.getItemAsync(legacy, LEGACY) !== null) {
    throw new Error('This earlier wallet record has no verified owner. Keep this phone and check your records.');
  }
  return null;
}

export async function hasWalletHistory() {
  for (const { key, legacy } of Object.values(SEALED)) {
    if (await SecureStore.getItemAsync(key, STORE) !== null ||
        await SecureStore.getItemAsync(legacy, LEGACY) !== null) return true;
  }
  return false;
}

export async function sealedSet(name: SealedName, value: string): Promise<void> {
  if (held === null) throw new VaultLocked();
  await SecureStore.setItemAsync(SEALED[name].key, JSON.stringify(sealSecret(held.state, STATE_ID, name, value)), STORE);
}

/** Seals a value under the wallet state key, for a file the caller keeps (the card photo). */
export function sealBlob(name: BlobName, value: string): string {
  if (held === null) throw new VaultLocked();
  return JSON.stringify(sealSecret(held.state, STATE_ID, name, value));
}

/** Opens what sealBlob wrote; null when it never will (another wallet's, or corrupt). */
export function openBlob(name: BlobName, raw: string): string | null {
  if (held === null) throw new VaultLocked();
  try {
    return openSecret(held.state, STATE_ID, name, JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function sealedDelete(name: SealedName): Promise<void> {
  await deleteVerified(SEALED[name].key, STORE);
  await deleteVerified(SEALED[name].legacy, LEGACY);
}

/** Removes the sealed key, the sealed state, the KEK and the sentinel (last). */
export function destroyVault(): Promise<void> {
  return serial(async () => {
    const s = await readSentinel();
    held = null;
    await deleteVerified(ENVELOPE, STORE);
    for (const name of Object.keys(SEALED) as SealedName[]) {
      await deleteVerified(SEALED[name].key, STORE);
      await deleteVerified(SEALED[name].legacy, LEGACY);
    }
    if (s !== null) {
      // A dev-plain KEK is read back (deleteKek). A keystore KEK can't be read back without a
      // prompt (bsv-wallet doesn't either), and its ciphertext is useless without it.
      if (s.retired) await deleteKek(s.retired);
      await deleteKek(s);
    }
    await deleteVerified(SENTINEL, STORE);
  });
}

/**
 * Deletes a keychain item and reads it back, once more if needed (bsv-wallet's rule: iOS's
 * delete can return without removing anything). Throws DeleteIncomplete if it is still there,
 * so "Delete everything" never reports success over a surviving key or ciphertext.
 */
export async function deleteVerified(key: string, options: SecureStore.SecureStoreOptions): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    // Android may expose an in-memory removal after commit() failed.
    try {
      await SecureStore.deleteItemAsync(key, options);
    } catch {
      continue;
    }
    // A read that fails proves nothing (iOS: a passcode-only item while the phone is locked).
    if ((await SecureStore.getItemAsync(key, options).catch(() => 'unknown')) === null) return;
  }
  throw new DeleteIncomplete();
}

export function hasCachedUnlock() {
  return held !== null;
}

/** Drops the KEK held in memory, so the next unlock asks the OS again. */
export function forgetUnlock(): void {
  held = null;
}
