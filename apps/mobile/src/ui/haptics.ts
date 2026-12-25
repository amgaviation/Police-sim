import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type Feel = 'select' | 'confirm' | 'refuse';

const ios: Record<Feel, () => Promise<void>> = {
  select: () => Haptics.selectionAsync(),
  confirm: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  refuse: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
};
const android: Record<Feel, () => Promise<void>> = {
  select: () => Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick),
  confirm: () => Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm),
  refuse: () => Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject),
};

/** A light tick for a choice, a firmer one for a commitment, a double knock for a mistake. Phones without haptics do nothing. */
export function feel(kind: Feel) {
  const play =
    Platform.OS === 'ios' ? ios[kind]() : Platform.OS === 'android' ? android[kind]() : undefined;
  play?.catch(() => undefined);
}
