// Disposable interoperability trial only. There is deliberately no API to
// supply a wallet secret, return a recovered secret, or write a vault.
import { Hash, PrivateKey, ProtoWallet, PublicKey, Random, Utils } from '@bsv/sdk';

const TTL = 5 * 60_000;
const prefix = 'ASSERT-TRIAL-1/';
const idPattern = /^[a-f0-9]{32}$/;
type Slot = { helper: string; sender: string; wrapped: string };
type Card = { id: string; target: string; slots: [Slot, Slot]; parts: [string, string] };
type Request = { id: string; until: number; replyTo: string; slot: Slot };

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Unrecognized or expired trial code');
}

function key(value: string) {
  check(typeof value === 'string' && /^0[23][a-f0-9]{64}$/.test(value) && PublicKey.fromString(value).validate());
  return value;
}

function pack(kind: string, value: unknown) {
  return prefix + kind + '/' + JSON.stringify(value);
}

function unpack(raw: string, kind: string) {
  const header = prefix + kind + '/';
  check(raw.startsWith(header) && raw.length < 4096);
  return JSON.parse(raw.slice(header.length));
}

function slot(value: Slot) {
  key(value.helper);
  key(value.sender);
  check(typeof value.wrapped === 'string' && value.wrapped.length < 600 && /^[A-Za-z0-9+/=]+$/.test(value.wrapped));
  return value;
}

function live(until: number, now: number) {
  check(Number.isSafeInteger(until) && now < until && until <= now + TTL + 30000);
}

export function trialCode(raw: string) {
  return Utils.toHex(Hash.sha256(raw)).slice(0, 10).toUpperCase().match(/.{5}/g)!.join(' ');
}

export function newHelper() { return PrivateKey.fromRandom().toHex(); }

export function invite(secret: string, now: number) {
  return pack('invite', { helper: PrivateKey.fromHex(secret).toPublicKey().toString(), until: now + TTL });
}

export function readInvitation(raw: string, now: number) {
  const data = unpack(raw, 'invite');
  live(data.until, now);
  return { helper: key(data.helper), until: data.until as number };
}

const protocol = (purpose: 'part' | 'reply', keyID: string, counterparty: string) => ({
  protocolID: [2, 'assert trial ' + purpose] as [2, string], keyID, counterparty,
});

export async function makeTrialCard(first: string, second: string) {
  check(key(first) !== key(second));
  const trial = PrivateKey.fromRandom();
  const id = Utils.toHex(Random(16));
  const slots: Slot[] = [];
  const parts: string[] = [];
  for (const helper of [first, second]) {
    // Independent pairs. Never use a two-of-three plan that lets helpers combine.
    const [owner, other] = trial.toBackupShares(2, 2);
    const sender = PrivateKey.fromRandom();
    const { ciphertext } = await new ProtoWallet(sender).encrypt({
      ...protocol('part', id, helper), plaintext: Utils.toArray(other!, 'utf8'),
    });
    parts.push(owner!);
    slots.push({ helper, sender: sender.toPublicKey().toString(), wrapped: Utils.toBase64(ciphertext) });
  }
  return pack('card', { id, target: trial.toPublicKey().toString(), slots, parts });
}

export function readCard(raw: string): Card {
  const card = unpack(raw, 'card') as Card;
  check(idPattern.test(card.id) && key(card.target) && Array.isArray(card.slots) && card.slots.length === 2 &&
    slot(card.slots[0]).helper !== slot(card.slots[1]).helper && Array.isArray(card.parts) && card.parts.length === 2);
  for (const part of card.parts) {
    check(typeof part === 'string' && /^[1-9A-HJ-NP-Za-km-z]{1,45}\.[1-9A-HJ-NP-Za-km-z]{1,45}\.2\.[a-f0-9]{8}$/.test(part));
  }
  return card;
}

export function beginTrial(raw: string, index: 0 | 1, now: number) {
  const card = readCard(raw);
  const recipient = PrivateKey.fromRandom();
  const selected = card.slots[index];
  const until = now + TTL;
  const request = pack('request', {
    id: card.id, slot: selected, replyTo: recipient.toPublicKey().toString(), until,
  });
  let used = false;
  return {
    request, until,
    async finish(response: string, time: number) {
      check(!used);
      live(until, time);
      const { digest, wrapped } = unpack(response, 'response');
      check(digest === Utils.toHex(Hash.sha256(request)) && typeof wrapped === 'string' && wrapped.length < 600);
      const { plaintext } = await new ProtoWallet(recipient).decrypt({
        ...protocol('reply', digest, selected.helper), ciphertext: Utils.toArray(wrapped, 'base64'),
      });
      const test = PrivateKey.fromBackupShares([card.parts[index], Utils.toUTF8(plaintext)]);
      check(test.toPublicKey().toString() === card.target);
      used = true;
      return true;
    },
  };
}

export function readTrialRequest(raw: string, now: number) {
  const request = unpack(raw, 'request') as Request;
  live(request.until, now);
  check(idPattern.test(request.id) && key(request.replyTo));
  slot(request.slot);
  return request;
}

export async function answerTrial(raw: string, secret: string, now: number) {
  const request = readTrialRequest(raw, now);
  const helper = PrivateKey.fromHex(secret);
  check(helper.toPublicKey().toString() === request.slot.helper);
  const wallet = new ProtoWallet(helper);
  const { plaintext } = await wallet.decrypt({
    ...protocol('part', request.id, request.slot.sender), ciphertext: Utils.toArray(request.slot.wrapped, 'base64'),
  });
  const digest = Utils.toHex(Hash.sha256(raw));
  const { ciphertext } = await wallet.encrypt({ ...protocol('reply', digest, request.replyTo), plaintext });
  return pack('response', { digest, wrapped: Utils.toBase64(ciphertext) });
}
