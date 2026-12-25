import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { secureStorage } from './secure-storage';

// What the app last saw, for places with no signal. It can hold an address, so it is encrypted, with a key that
// never leaves this phone's Keychain or Keystore. The cache folder is not part of any backup.
const KEY = 'pocket';
const file = () => new File(Paths.cache, 'pocket.bin');

/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- expo-crypto's own functions return a plainer type than the one they take */
async function lock(): Promise<AESEncryptionKey> {
  const kept = await secureStorage.getItem(KEY);
  if (kept) return AESEncryptionKey.import(kept, 'base64');
  const made: AESEncryptionKey = await AESEncryptionKey.generate();
  await secureStorage.setItem(KEY, await made.encoded('base64'));
  return made;
}
/* eslint-enable @typescript-eslint/no-unsafe-class-instance-assignment */

/** Null when there is nothing, or nothing that can still be opened. */
export async function readPocket(): Promise<string | null> {
  try {
    const kept = file();
    if (!kept.exists) return null;
    const sealed = AESSealedData.fromCombined(await kept.bytes());
    return new TextDecoder().decode(await aesDecryptAsync(sealed, await lock()));
  } catch {
    return null;
  }
}
export async function writePocket(text: string): Promise<void> {
  const sealed = await aesEncryptAsync(new TextEncoder().encode(text), await lock());
  await file().write(await sealed.combined());
}
export async function emptyPocket(): Promise<void> {
  const kept = file();
  if (kept.exists) kept.delete();
  await secureStorage.removeItem(KEY);
}
