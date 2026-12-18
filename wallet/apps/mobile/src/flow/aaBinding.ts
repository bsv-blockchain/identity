import { AA_CHALLENGE_SCHEME, aaChallenge, type AaBinding } from 'identity-core';

/**
 * What the chip's Active Authentication challenge is derived from on this read: the wallet's
 * identity key and the time (identity-core aaChallenge). The signature then shows the chip signed
 * for this wallet. Null when the key can't be read: the chip then signs a random challenge, which
 * proves the chip to this phone only, and the read goes ahead.
 */
export async function aaBindingNow(identityKey: () => Promise<string>, now: Date): Promise<AaBinding | null> {
  try {
    const binding: AaBinding = { scheme: AA_CHALLENGE_SCHEME, identityKey: await identityKey(), timestamp: now.toISOString() };
    aaChallenge(binding); // Throws for a binding no challenge can come from.
    return binding;
  } catch {
    return null;
  }
}
