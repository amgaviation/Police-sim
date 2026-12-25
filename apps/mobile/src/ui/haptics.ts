import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type Feel = 'select' | 'confirm';

/** A light tick for a choice, a firmer one for a commitment. Phones without haptics do nothing. */
export function feel(kind: Feel) {
  const play =
    Platform.OS === 'ios'
      ? kind === 'select'
        ? Haptics.selectionAsync()
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Platform.OS === 'android'
        ? Haptics.performAndroidHapticsAsync(
            kind === 'select'
              ? Haptics.AndroidHaptics.Segment_Tick
              : Haptics.AndroidHaptics.Confirm,
          )
        : undefined;
  play?.catch(() => undefined);
}
