// Testnet review build only. A card holds the sealed wallet secret. A helper sees
// only its wrapped opening key. The sealed wallet never enters a QR code.
import { Hash, PrivateKey, ProtoWallet, PublicKey, Random, Utils } from '@bsv/sdk';
import { generateKek, openSecret, sealSecret, type EnvelopeBlob } from '../secrets/envelope';

const prefix = 'ASSERT-PILOT-TEST-1/';
const ttl = 300000;
type Slot = { helper: string; sender: string; wrapped: string };
type Card = { id: string; wallet: string; sealed: EnvelopeBlob; slots: [Slot, Slot] };
type Request = { id: string; until: number; reply: string; slot: Slot };

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid or expired pilot data');
}
function pack(kind: string, value: unknown) { return prefix + kind + '/' + JSON.stringify(value); }
function unpack(kind: string, raw: string) {
  const head = prefix + kind + '/';
  check(raw.startsWith(head) && raw.length <= 4096);
  return JSON.parse(raw.slice(head.length));
}
function valid(key: string) {
  return typeof key === 'string' && /^0[23][a-f0-9]{64}$/.test(key) && PublicKey.fromString(key).validate();
}
function slot(s: Slot) {
  return valid(s.helper) && valid(s.sender) && typeof s.wrapped === 'string' && /^[a-zA-Z0-9+/=]{108}$/.test(s.wrapped);
}
function timely(until: number, now: number) {
  check(Number.isSafeInteger(until) && now < until && until - now <= ttl + 30000);
}
export const fingerprint = (raw: string) => Utils.toHex(Hash.sha256(Utils.toArray(raw, 'utf8')));
export const comparePilot = (raw: string) => fingerprint(raw).slice(0, 10).toUpperCase().match(/.{5}/g)!.join(' ');
function protocol(kind: 'wrap' | 'reply', keyID: string, counterparty: string) {
  return { protocolID: [2, 'assert test recovery ' + kind] as [2, string], keyID, counterparty };
}

export function invitePilot(helper: string, now: number) {
  check(valid(helper));
  return pack('invite', { helper, until: now + ttl });
}
export function readInvite(raw: string, now: number): { helper: string; until: number } {
  const data = unpack('invite', raw);
  timely(data.until, now);
  check(valid(data.helper));
  return data;
}

export async function pilotCard(root: string, first: string, second: string) {
  check(valid(first) && valid(second) && first !== second && /^[a-f0-9]{64}$/.test(root));
  const wallet = PrivateKey.fromHex(root).toPublicKey().toString();
  check(first !== wallet && second !== wallet);
  const id = Utils.toHex(Random(16));
  const kek = generateKek();
  try {
    const sealed = sealSecret(kek, id, 'rootKey', root);
    const slots: Slot[] = [];
    for (const helper of [first, second]) {
      const sender = PrivateKey.fromRandom();
      const { ciphertext } = await new ProtoWallet(sender).encrypt({ ...protocol('wrap', id, helper), plaintext: kek });
      slots.push({ helper, sender: sender.toPublicKey().toString(), wrapped: Utils.toBase64(ciphertext) });
    }
    return pack('card', { id, wallet, sealed, slots });
  } finally { kek.fill(0); }
}
export function readPilot(raw: string): Card {
  const card = unpack('card', raw);
  check(/^[a-f0-9]{32}$/.test(card.id) && valid(card.wallet) && card.sealed?.kekId === card.id &&
    Array.isArray(card.slots) && card.slots.length === 2 && card.slots.every(slot) &&
    card.slots[0].helper !== card.slots[1].helper);
  return card;
}
export function readRequest(raw: string, now: number): Request {
  const r = unpack('request', raw);
  timely(r.until, now);
  check(/^[a-f0-9]{32}$/.test(r.id) && valid(r.reply) && slot(r.slot));
  return r;
}
export function askHelper(card: string, index: 0 | 1, now: number) {
  const { id, sealed, slots, wallet } = readPilot(card);
  const phone = PrivateKey.fromRandom();
  const until = now + ttl;
  const selected = slots[index];
  const request = pack('request', { id, until, slot: selected, reply: phone.toPublicKey().toString() });
  const digest = fingerprint(request);
  let used = false;
  return { request, until, wallet, async recover(raw: string, time: number) {
    check(!used);
    timely(until, time);
    const response = unpack('reply', raw);
    check(response.digest === digest && typeof response.data === 'string');
    used = true;
    const { plaintext } = await new ProtoWallet(phone).decrypt({
      ...protocol('reply', digest, selected.helper), ciphertext: Utils.toArray(response.data, 'base64'),
    });
    try {
      const root = openSecret(plaintext, id, 'rootKey', sealed);
      check(/^[a-f0-9]{64}$/.test(root) && PrivateKey.fromHex(root).toPublicKey().toString() === wallet);
      return root;
    } finally { plaintext.fill(0); }
  } };
}
export async function helpPilot(raw: string, secret: string, now: number) {
  const r = readRequest(raw, now);
  const key = PrivateKey.fromHex(secret);
  check(key.toPublicKey().toString() === r.slot.helper);
  const helper = new ProtoWallet(key);
  const { plaintext } = await helper.decrypt({
    ...protocol('wrap', r.id, r.slot.sender), ciphertext: Utils.toArray(r.slot.wrapped, 'base64'),
  });
  try {
    check(plaintext.length === 32);
    const digest = fingerprint(raw);
    const { ciphertext } = await helper.encrypt({ ...protocol('reply', digest, r.reply), plaintext });
    return pack('reply', { digest, data: Utils.toBase64(ciphertext) });
  } finally { plaintext.fill(0); }
}
