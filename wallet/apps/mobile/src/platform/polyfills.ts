import { getRandomValues } from 'expo-crypto';

// @bsv/sdk's Random reads globalThis.crypto.getRandomValues (PrivateKey.fromRandom,
// auth nonces for StorageClient). Hermes does not guarantee Web Crypto, so back it
// with expo-crypto's native CSPRNG when it is missing. Random resolves lazily on
// first use, so importing this before any key is made is enough.
const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (typeof g.crypto?.getRandomValues !== 'function') {
  if (g.crypto === undefined) g.crypto = { getRandomValues };
  else g.crypto.getRandomValues = getRandomValues;
}
