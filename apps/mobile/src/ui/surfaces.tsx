import { motion, radius, space, iconSize } from '@illdoit/shared';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import type { LucideIcon } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './controls';
import { Tap } from './tap';
import { Text } from './text';
import { useTextScale, useTheme } from './theme';

/** Widest a column of content gets, on tablets, unfolded phones, and in landscape. */
export const columnWidth = 640;
export const column = { width: '100%', maxWidth: columnWidth, alignSelf: 'center' } as const;

/** Holds a screen's one main action, within thumb reach. */
export function ActionBar({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: theme.raised,
        borderTopWidth: 1,
        borderColor: theme.line,
        paddingHorizontal: space.xl,
        paddingTop: space.m,
        paddingBottom: Math.max(bottom, space.l),
      }}
    >
      <View style={[column, { gap: space.s }]}>{children}</View>
    </View>
  );
}

/** A picture, two lines, and a trailing note that drops below when text is large. */
export function ListRow({
  leading,
  title,
  detail,
  trailing,
  label,
  onPress,
}: {
  leading?: ReactNode;
  title: string;
  detail?: string;
  trailing?: ReactNode;
  label: string;
  onPress: () => void;
}) {
  const large = useTextScale() >= 1.4;
  return (
    <Tap
      label={label}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: large ? 'flex-start' : 'center',
        gap: space.m,
        paddingVertical: 10,
      }}
    >
      {leading}
      <View
        style={{
          flex: 1,
          flexDirection: large ? 'column' : 'row',
          alignItems: large ? 'flex-start' : 'center',
          gap: large ? space.xs : space.m,
        }}
      >
        <View style={large ? undefined : { flex: 1 }}>
          <Text kind="strong">{title}</Text>
          {detail ? (
            <Text kind="detail" color="muted">
              {detail}
            </Text>
          ) : null}
        </View>
        {trailing}
      </View>
    </Tap>
  );
}

/** A timely offer to act on. At most one per screen. */
export function Banner({
  icon: Icon,
  title,
  detail,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tap
      label={`${title}. ${detail}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        borderRadius: radius.l,
        paddingHorizontal: space.l,
        paddingVertical: space.m,
        backgroundColor: theme.accent,
      }}
    >
      <Icon size={iconSize.control} color={theme.onAccent} />
      <View style={{ flex: 1 }}>
        <Text kind="strong" color="onAccent">
          {title}
        </Text>
        <Text kind="detail" color="onAccent">
          {detail}
        </Text>
      </View>
    </Tap>
  );
}

/** For an empty list or a failed load: what happened, and what to do about it. */
export function Message({
  picture,
  title,
  detail,
  action,
  announce = false,
}: {
  picture?: ReactNode;
  title: string;
  detail: string;
  action?: { label: string; onPress: () => void };
  /** Say the title when this replaces content the reader was using. */
  announce?: boolean;
}) {
  return (
    <View style={[column, { alignItems: 'center', padding: space.xxl, gap: space.s }]}>
      {picture}
      <Text
        heading
        kind="title"
        announce={announce ? title : undefined}
        style={{ textAlign: 'center' }}
      >
        {title}
      </Text>
      <Text color="muted" style={{ textAlign: 'center', maxWidth: 360 }}>
        {detail}
      </Text>
      {action ? (
        <View style={{ alignSelf: 'stretch', marginTop: space.m }}>
          <Button label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

const offline = 'No signal. Your changes are saved on this phone and will send when you’re back.';

export function OfflineNote() {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        borderRadius: radius.m,
        padding: space.m,
        backgroundColor: theme.fill,
      }}
    >
      <CloudOff size={iconSize.inline} color={theme.ink} />
      <Text kind="detail" announce={offline} style={{ flex: 1 }}>
        {offline}
      </Text>
    </View>
  );
}

function Bone({
  width,
  height,
  round,
}: {
  width: DimensionValue;
  height: number;
  round?: boolean;
}) {
  const theme = useTheme();
  const glow = useSharedValue(1);
  useEffect(() => {
    glow.value = withRepeat(
      withTiming(0.5, { duration: motion.pulse }),
      -1,
      true,
      undefined,
      ReduceMotion.System,
    );
  }, [glow]);
  const pulse = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: round ? radius.full : radius.s / 2,
          backgroundColor: theme.fill,
        },
        pulse,
      ]}
    />
  );
}

/** Stands in for list rows while they load, at the size the rows will be. */
export function SkeletonRows({ count, label }: { count: number; label: string }) {
  return (
    <View accessible role="status" accessibilityLabel={label}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 10 }}
        >
          <Bone width={48} height={48} round />
          <View style={{ flex: 1, gap: space.s }}>
            <Bone width="46%" height={16} />
            <Bone width="68%" height={13} />
          </View>
        </View>
      ))}
    </View>
  );
}
