import { touchTarget } from '@illdoit/shared';
import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from './theme';

/** Every touchable thing. Dims on iOS, ripples on Android, and is never too small to hit. */
export function Tap({
  children,
  label,
  hint,
  role = 'button',
  state,
  onPress,
  style,
}: {
  children: ReactNode;
  label: string;
  hint?: string;
  role?: AccessibilityRole;
  state?: AccessibilityState;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={state}
      aria-checked={state?.checked}
      disabled={state?.disabled ?? false}
      onPress={onPress}
      android_ripple={{ color: theme.line, foreground: true }}
      style={({ pressed }) => [
        { minHeight: touchTarget, minWidth: touchTarget, overflow: 'hidden' },
        style,
        pressed && Platform.OS !== 'android' && { opacity: 0.7 },
      ]}
    >
      {children}
    </Pressable>
  );
}
