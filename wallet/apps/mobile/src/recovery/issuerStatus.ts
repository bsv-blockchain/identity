import type { AuthFetch } from '@bsv/sdk';
import type { Chain } from '../config';
import type { Certifier } from '../issuer/certifierChoice';

export const issuerLabels = {
  issued: 'No pause reported by issuer',
  paused: 'Paused by issuer',
  'replacement-requested': 'Paused · Replacement requested',
  revoked: 'Cancelled by issuer',
  replaced: 'Replaced by issuer',
  unknown: 'Issuer status unknown',
} as const;
export type IssuerState = keyof typeof issuerLabels;
export type Action = 'check' | 'pause' | 'replace';

export async function askIssuer(auth: Pick<AuthFetch, 'fetch'>, issuer: Certifier, network: Chain, serial: string, action: Action) {
  const response = await auth.fetch(issuer.url + '/certificateStatus', {
    expectedIdentityKey: issuer.identityKey, requireMutualAuth: true, allowPayments: false,
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serial, network, action }),
  });
  if (response.status !== 200) throw new Error('Issuer unavailable');
  const data = await response.json();
  if (data?.issuer !== issuer.identityKey || data.network !== network || data.serial !== serial ||
      typeof data.state !== 'string' || !Object.hasOwn(issuerLabels, data.state) ||
      (action !== 'check' && data.state === 'issued') || (action === 'replace' && data.state === 'paused')) {
    throw new Error('Unconfirmed response');
  }
  return data.state as IssuerState;
}
