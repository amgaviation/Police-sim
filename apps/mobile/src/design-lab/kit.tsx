import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  raised: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
  /** Accent when used as text on bg. */
  accentText: string;
  display: string;
  body: string;
  bodyStrong: string;
}

export interface ScreenProps {
  t: Theme;
  /** True on short phones, where the first view must do more with less. */
  compact: boolean;
}

export function T({
  children,
  size = 16,
  color,
  font,
  line,
  style,
  heading,
  lines,
}: {
  children: ReactNode;
  size?: number;
  color: string;
  font: string;
  line?: number;
  style?: StyleProp<TextStyle>;
  heading?: boolean;
  lines?: number;
}) {
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
      numberOfLines={lines}
      style={[
        { fontFamily: font, fontSize: size, lineHeight: line ?? Math.round(size * 1.35), color },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

export function Tap({
  children,
  label,
  style,
  selected,
}: {
  children: ReactNode;
  label: string;
  style?: StyleProp<ViewStyle>;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [{ minHeight: 48 }, style, pressed && { opacity: 0.8 }]}
    >
      {children}
    </Pressable>
  );
}

export function Page({
  t,
  children,
  footer,
  pad = 20,
}: {
  t: Theme;
  children: ReactNode;
  footer?: ReactNode;
  pad?: number;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: 48, paddingHorizontal: pad, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

/** The raised hand. The one brand mark all three directions share. */
export function Hand({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill={color}>
      <Rect x={14} y={8} width={6} height={24} rx={3} />
      <Rect x={21} y={4} width={6} height={28} rx={3} />
      <Rect x={28} y={7} width={6} height={25} rx={3} />
      <Rect x={35} y={13} width={5.6} height={20} rx={2.8} />
      <Path d="M14 25h26.6v6.5C40.600 39 35.200 45 27.500 45 21.500 45 18 42.500 15.200 38.500L6.300 27.700a3.200 3.200 0 0 1 4.800-4.200L14 26.500Z" />
    </Svg>
  );
}

const PEOPLE = {
  dana: { skin: '#C98F6B', hair: '#3A241B', shirt: '#33544B', long: true },
  luis: { skin: '#A86F4C', hair: '#1D1715', shirt: '#7B4B2A', long: false },
  ruth: { skin: '#E8BE9F', hair: '#B9B4AC', shirt: '#4A5673', long: true },
  theo: { skin: '#6F4731', hair: '#17110F', shirt: '#8A6A1F', long: false },
} as const;
export type Person = keyof typeof PEOPLE;

/** Drawn stand-in for a profile photo. Real profiles use the worker's own photo. */
export function Portrait({
  who,
  size,
  bg,
  radius,
}: {
  who: Person;
  size: number;
  bg: string;
  radius?: number;
}) {
  const p = PEOPLE[who];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius ?? size / 2,
        overflow: 'hidden',
        backgroundColor: bg,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {p.long ? <Path d="M27 45c0-19 10-29 23-29s23 10 23 29v27H27Z" fill={p.hair} /> : null}
        <Path d="M10 100c2-20 17-27 40-27s38 7 40 27Z" fill={p.shirt} />
        <Path d="M42 58h16v16c0 5-4 8-8 8s-8-3-8-8Z" fill={p.skin} />
        <G>
          <Circle cx={50} cy={46} r={18} fill={p.skin} />
          <Path
            d={
              p.long
                ? 'M31 46c0-16 8-24 19-24s19 8 19 24c-9-1-16-6-20-13-4 7-10 12-18 13Z'
                : 'M31 45c-1-15 7-23 19-23s20 8 19 23c-2-6-4-10-6-12-8 2-18 2-26 0-2 2-4 6-6 12Z'
            }
            fill={p.hair}
          />
        </G>
      </Svg>
    </View>
  );
}
