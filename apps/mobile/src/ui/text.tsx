import { typeScale, type TypeStyle } from '@illdoit/shared';
import { use, useEffect, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Text as NativeText,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { PreviewTextScale, useTheme } from './theme';

const faces = {
  display: 'Gabarito_700Bold',
  body: 'Figtree_500Medium',
  strong: 'Figtree_700Bold',
} as const;

export type TextColor = 'ink' | 'muted' | 'accent' | 'onAccent' | 'danger' | 'onDanger' | 'bg';

export function Text({
  children,
  kind = 'body',
  color = 'ink',
  heading,
  announce,
  fixed = false,
  selectable = false,
  style,
}: {
  children: ReactNode;
  kind?: TypeStyle;
  color?: TextColor;
  heading?: boolean;
  /** Said by the screen reader when it appears or changes. Pass the visible text. */
  announce?: string | undefined;
  /** Keeps its size when the reader's text is larger. Only for letters that stand in for a picture. */
  fixed?: boolean;
  selectable?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const theme = useTheme();
  const scale = use(PreviewTextScale);
  const preview = fixed ? 1 : scale;
  const { face, size, line } = typeScale[kind];
  // iOS has no live regions, so say it directly.
  useEffect(() => {
    if (announce && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(announce);
  }, [announce]);
  return (
    <NativeText
      selectable={selectable}
      allowFontScaling={!fixed}
      accessibilityRole={heading ? 'header' : undefined}
      accessibilityLiveRegion={announce ? 'polite' : undefined}
      style={[
        {
          fontFamily: faces[face],
          fontSize: size * preview,
          lineHeight: line * preview,
          color: theme[color],
        },
        style,
      ]}
    >
      {children}
    </NativeText>
  );
}
