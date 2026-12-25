import * as Integrity from '@expo/app-integrity';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import { ask } from './ask';
import { extra } from './backend';
import { check } from './checks';
import { secureStorage } from './secure-storage';

const PHONE = 'phone';
const KEY = 'phone-key';

/** Names this phone. Made here, so it says nothing about the person. */
async function phoneId() {
  const known = await secureStorage.getItem(PHONE);
  if (known) return known;
  const made = randomUUID();
  await secureStorage.setItem(PHONE, made);
  return made;
}

/** What Apple or Google says about this phone, for one challenge from our server. */
async function proof(challenge: string) {
  if (!extra.attestation) return { token: `fake:${challenge}` };
  if (Platform.OS === 'android') {
    await Integrity.prepareIntegrityTokenProviderAsync(extra.attestation.playProject);
    return { token: await Integrity.requestIntegrityCheckAsync(challenge) };
  }
  if (!Integrity.isSupported) return {};
  const known = await secureStorage.getItem(KEY);
  if (known)
    return { key: known, assertion: await Integrity.generateAssertionAsync(known, challenge) };
  const key = await Integrity.generateKeyAsync();
  const attestation = await Integrity.attestKeyAsync(key, challenge);
  await secureStorage.setItem(KEY, key);
  return { key, attestation };
}

/**
 * Tells the server whether this phone runs our real app, before something risky such as changing a bank.
 * A phone that can't prove it still goes on: the server then waits longer and tells staff.
 */
export async function provePhone(): Promise<void> {
  const platform = Platform.OS === 'android' ? 'android' : 'ios';
  const attempt = async () => {
    const challenge = await ask('new_challenge');
    const made = await proof(challenge).catch(() => ({}));
    return check<{ proved: boolean }>({ do: 'prove', phone: await phoneId(), platform, ...made });
  };
  try {
    if ((await attempt()).proved || !(await secureStorage.getItem(KEY))) return;
    // The key is from an earlier install or the server lost it. Make a new one, once.
    await secureStorage.removeItem(KEY);
    await attempt();
  } catch {
    // Never stops someone from being paid.
  }
}
