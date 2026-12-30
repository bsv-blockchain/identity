import type { AuthFetchLike } from 'identity-core';
import type { Chain } from '../config';
import type { Certifier } from '../issuer/certifierChoice';
import { expiryState } from '../identity/card';
import type { Held } from '../identity/home';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function requestCode(network: Chain, issuer: Certifier, id: string) {
  return ['assert-card-v1', network, issuer.identityKey, id].join(':');
}
export function readRequest(raw: string, network: Chain, issuer: Certifier) {
  if (raw.length > 150) return;
  const id = raw.split(':')[3];
  if (id && uuid.test(id) && requestCode(network, issuer, id) === raw) return id;
}
export function eligible({ card, issuer }: Held, now = new Date()) {
  const expiry = expiryState(card.expires, now);
  return !!issuer && !card.selfSigned && !card.issuerUnchecked && !card.warning && !!expiry && expiry.kind !== 'expired';
}

export type Request = { action: 'create' } | { action: 'redeem' | 'cancel'; id: string } | { action: 'confirm'; id: string; serial: string };
const allowed = { create: ['created'], confirm: ['approved'], redeem: ['waiting', 'confirmed'], cancel: ['cancelled'] };

export async function exchange(auth: AuthFetchLike, service: Certifier, network: Chain, request: Request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await auth.fetch(service.url + '/presentation', {
      expectedIdentityKey: service.identityKey, requireMutualAuth: true, allowPayments: false,
      signal: controller.signal, method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...request, network }),
    });
    if (response.status !== 200) throw new Error('Unavailable');
    const data = await response.json();
    if (data?.issuer !== service.identityKey || data.network !== network || typeof data.id !== 'string' ||
        !uuid.test(data.id) || ('id' in request && data.id !== request.id) || !allowed[request.action].includes(data.state)) {
      throw new Error('Unexpected response');
    }
    return { id: data.id as string, state: data.state as string };
  } finally { clearTimeout(timer); }
}
