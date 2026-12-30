import { PrivateKey } from '@bsv/sdk';
import { phraseToRootKey, rootKeyToPhrase } from 'identity-core';
import * as device from '../../modules/assert-keystore';
import { pilotEnabled } from '../config';
import { askHelper, helpPilot, invitePilot, pilotCard } from '../recovery/assistedPilot';
import { backupConfirmed } from './backupGate';
import { appLevelCheck } from './keyVault';
import { deleteState, getState, PILOT_HELPER, setState } from './secureStore';
import { restoreReference, restoreWallet, revealBackupPhrase, sessionLocked } from './wallet';

type Live = () => boolean;
async function guard(live: Live) {
  if (!pilotEnabled() || await device.capability() !== 'protected' || !live()) throw new Error();
}

export async function makeCard(a: string, b: string, live: Live) {
  await guard(live);
  if (sessionLocked() || !await backupConfirmed()) throw new Error();
  const root = phraseToRootKey(await revealBackupPhrase());
  await guard(live);
  return pilotCard(root, a, b);
}

export async function invitation(live: Live) {
  await guard(live);
  // Never replace an enrolled key silently, even after a lost write acknowledgement.
  const prior = await device.getSecret(PILOT_HELPER, 'Show your helper code');
  await guard(live);
  if (!prior && await getState(PILOT_HELPER)) throw new Error();
  if (!prior) {
    await appLevelCheck('Become a test wallet helper');
    await guard(live);
    await device.putSecret(PILOT_HELPER, PrivateKey.fromRandom().toHex().padStart(64, '0'), 'protected', 'Save your helper key');
  }
  const secret = prior ?? await device.getSecret(PILOT_HELPER, 'Check your helper key');
  if (!secret || !live()) throw new Error();
  const id = PrivateKey.fromHex(secret).toPublicKey().toString();
  const saved = await getState(PILOT_HELPER);
  if (saved && saved !== id) throw new Error();
  if (!saved) await setState(PILOT_HELPER, id);
  return invitePilot(id, Date.now());
}

export async function forgetHelper(live: Live) {
  await guard(live);
  await appLevelCheck('Stop helping all test wallets');
  await guard(live);
  await device.deleteSecret(PILOT_HELPER);
  await deleteState(PILOT_HELPER);
}

export async function approve(request: string, live: Live) {
  await guard(live);
  const secret = await device.getSecret(PILOT_HELPER, 'Approve access to this test wallet');
  if (!secret || !live()) throw new Error();
  return helpPilot(request, secret, Date.now());
}

export async function recoverPilot(session: ReturnType<typeof askHelper>, reply: string, live: Live) {
  await guard(live);
  const active = () => live() && Date.now() < session.until;
  const empty = await restoreReference();
  if (empty.identity !== null || empty.generation || empty.repair || !active()) throw new Error();
  await appLevelCheck('Restore this test wallet');
  await guard(active);
  const phrase = rootKeyToPhrase(await session.recover(reply, Date.now()));
  const expected = await restoreReference(phrase);
  if (expected.identity !== null || expected.generation || expected.repair || !active()) throw new Error();
  await restoreWallet(phrase, { replace: false, expected, active });
}
