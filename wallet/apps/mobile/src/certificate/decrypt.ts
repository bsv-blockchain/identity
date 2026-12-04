import { VerifiableCertificate, type ProtoWallet, type CertificateResult, type WalletInterface } from '@bsv/sdk';
import { PASSPORT_CERT_TYPE } from 'identity-core';
import { knownCertifierKeys } from '@/platform/certifierStore';

/** The holder's passport certificates: self-signed ones, and those from every certifier this phone has used. */
export async function listPassportCertificates(wallet: WalletInterface): Promise<CertificateResult[]> {
  const { publicKey: me } = await wallet.getPublicKey({ identityKey: true });
  const certifiers = [me, ...(await knownCertifierKeys()).filter((k) => k !== me)];
  const { certificates } = await wallet.listCertificates({ certifiers, types: [PASSPORT_CERT_TYPE] });
  return certificates;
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
