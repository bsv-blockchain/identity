import { VerifiableCertificate, type ProtoWallet, type CertificateResult, type WalletInterface } from '@bsv/sdk';
import { PASSPORT_CERT_TYPE } from 'identity-core';

/** Include credentials restored on a phone that has never contacted their issuer.
 * Listing local records never changes the configured certifier or trust settings. */
export async function listPassportCertificates(wallet: WalletInterface): Promise<CertificateResult[]> {
  const result: CertificateResult[] = [];
  for (;;) {
    const page = await wallet.listCertificates({
      certifiers: [], types: [PASSPORT_CERT_TYPE], limit: 100, offset: result.length,
    });
    result.push(...page.certificates);
    if (!page.certificates.length || result.length >= page.totalCertificates) return result;
  }
}

/**
 * The holder's view of a certificate: every field revealed to ourselves, then decrypted with
 * our own key. Callers keep the result in component state only; never store or log it.
 */
export async function decryptOwnFields(wallet: WalletInterface, cert: CertificateResult): Promise<Record<string, string>> {
  const { publicKey: me } = await wallet.getPublicKey({ identityKey: true });
  const { keyringForVerifier } = await wallet.proveCertificate({
    certificate: cert,
    fieldsToReveal: Object.keys(cert.fields),
    verifier: me,
  });
  return VerifiableCertificate.fromCertificate(cert, keyringForVerifier).decryptFields(wallet as unknown as ProtoWallet);
}
