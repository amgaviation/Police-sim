import * as SecureStore from 'expo-secure-store';

// Some iOS releases refuse values over about 2048 bytes, and a session is larger.
const PART = 1800;
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const safe = (key: string) => key.replace(/[^\w.-]/g, '_');

async function removeFrom(key: string, first: number) {
  for (let i = first; (await SecureStore.getItemAsync(`${key}.${i}`)) !== null; i++) {
    await SecureStore.deleteItemAsync(`${key}.${i}`);
  }
}

/** Keeps the session in the Keychain or Keystore, split into parts. */
export const secureStorage = {
  async getItem(name: string): Promise<string | null> {
    const key = safe(name);
    const count = Number(await SecureStore.getItemAsync(key));
    if (!count) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)),
    );
    return parts.includes(null) ? null : parts.join('');
  },
  async setItem(name: string, value: string) {
    const key = safe(name);
    const count = Math.ceil(value.length / PART);
    for (let i = 0; i < count; i++) {
      await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * PART, (i + 1) * PART), options);
    }
    await SecureStore.setItemAsync(key, String(count), options);
    await removeFrom(key, count);
  },
  async removeItem(name: string) {
    const key = safe(name);
    await SecureStore.deleteItemAsync(key);
    await removeFrom(key, 0);
  },
};
