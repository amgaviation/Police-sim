import { radius, space, iconSize } from '@illdoit/shared';
import Check from 'lucide-react-native/icons/check';
import Minus from 'lucide-react-native/icons/minus';
import Plus from 'lucide-react-native/icons/plus';
import Search from 'lucide-react-native/icons/search';
import X from 'lucide-react-native/icons/x';
import type { LucideIcon } from 'lucide-react-native';
import { createContext, use, useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { feel } from './haptics';
import { Tap } from './tap';
import { Text } from './text';
import { useTextScale, useTheme } from './theme';

export function Button({
  label,
  say,
  onPress,
  kind = 'primary',
  busy = false,
  disabled = false,
  small = false,
  icon: Icon,
}: {
  label: string;
  /** What a screen reader says when the visible word needs a name with it. */
  say?: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  /** For actions inside the page rather than in the bar at the bottom. */
  small?: boolean;
  icon?: LucideIcon;
  /** The action is running. Give a label that says so, such as "Posting". */
  busy?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const off = busy || disabled;
  const look = {
    primary: { fill: theme.accent, text: 'onAccent' },
    secondary: { fill: theme.fill, text: 'ink' },
    danger: { fill: theme.danger, text: 'onDanger' },
  } as const;
  return (
    <Tap
      label={say ?? label}
      state={{ disabled: off, busy }}
      onPress={onPress}
      style={{
        minHeight: small ? 48 : 56,
        borderRadius: small ? radius.m : radius.l,
        paddingHorizontal: small ? space.l : space.xl,
        paddingVertical: small ? space.s : space.m,
        flexDirection: 'row',
        gap: space.s,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: off ? theme.fill : look[kind].fill,
      }}
    >
      {Icon ? (
        <Icon size={iconSize.inline} color={off ? theme.muted : theme[look[kind].text]} />
      ) : null}
      <Text
        kind={small ? 'strong' : 'heading'}
        color={off ? 'muted' : look[kind].text}
        style={{ textAlign: 'center', flexShrink: 1 }}
      >
        {label}
      </Text>
    </Tap>
  );
}

export function IconButton({
  icon: Icon,
  label,
  onPress,
  filled = false,
  on,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  /** Adds a backing circle, for icons that sit on a drawing. */
  filled?: boolean;
  /** For icons that switch something on or off. */
  on?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Tap
      label={label}
      state={{ disabled, ...(on === undefined ? {} : { selected: on }) }}
      onPress={onPress}
      style={{
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? theme.fill : undefined,
      }}
    >
      <Icon
        size={iconSize.control}
        color={disabled ? theme.muted : on ? theme.accent : theme.ink}
        fill={on ? theme.accent : 'none'}
      />
    </Tap>
  );
}

const ChoiceGroup = createContext({ label: '', many: false });

/** Wraps to more lines as text grows, so choices never clip. */
export function Choices({
  children,
  label,
  many = false,
}: {
  children: ReactNode;
  label: string;
  /** True when several can be selected at once. */
  many?: boolean;
}) {
  return (
    <ChoiceGroup value={{ label, many }}>
      <View
        accessibilityRole={many ? undefined : 'radiogroup'}
        accessibilityLabel={label}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}
      >
        {children}
      </View>
    </ChoiceGroup>
  );
}

export function Choice({
  label,
  caption,
  say,
  selected,
  onPress,
  basis = 84,
}: {
  label: string;
  /** What a screen reader says when the visible words are too short on their own. */
  say?: string;
  /** Narrowest width at standard text size. */
  basis?: number;
  /** Small line above the label, such as a weekday. */
  caption?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const scale = useTextScale();
  const { label: group, many } = use(ChoiceGroup);
  const text = selected ? 'onAccent' : 'ink';
  return (
    <Tap
      label={`${say ?? (caption ? `${caption} ${label}` : label)}, ${group}`}
      role={many ? 'checkbox' : 'radio'}
      state={{ checked: selected }}
      onPress={() => {
        feel('select');
        onPress();
      }}
      style={{
        flexGrow: 1,
        flexBasis: basis * scale,
        maxWidth: '100%',
        borderRadius: radius.m,
        borderWidth: 1.5,
        borderColor: selected ? theme.accent : theme.edge,
        backgroundColor: selected ? theme.accent : theme.raised,
        paddingHorizontal: space.s,
        paddingVertical: space.s,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {caption ? (
        <Text kind="label" color={selected ? 'onAccent' : 'muted'}>
          {caption}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {many && selected ? (
          <Check size={iconSize.inline} strokeWidth={3} color={theme.onAccent} />
        ) : null}
        <Text
          kind={caption ? 'heading' : 'strong'}
          color={text}
          style={{ textAlign: 'center', flexShrink: 1 }}
        >
          {label}
        </Text>
      </View>
    </Tap>
  );
}

/** One adjustable control for screen readers: swipe up or down to change it. */
export function Stepper({
  label,
  value,
  text,
  min,
  max,
  step,
  onChange,
  spread = false,
}: {
  label: string;
  value: number;
  text: string;
  /** Pushes the buttons to the edges so they stay put while the text changes. */
  spread?: boolean;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
  const scale = useTextScale();
  const [changed, setChanged] = useState(false);
  const move = (by: number) => {
    const next = Math.min(max, Math.max(min, value + by));
    if (next === value) return;
    feel('select');
    setChanged(true);
    onChange(next);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={text}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? step : -step)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.m,
        ...(spread && { flex: 1, justifyContent: 'space-between' }),
      }}
    >
      <IconButton
        icon={Minus}
        label={`Lower ${label}`}
        filled
        disabled={value <= min}
        onPress={() => move(-step)}
      />
      <Text
        kind={spread || scale >= 1.4 ? 'title' : 'hero'}
        announce={changed ? text : undefined}
        style={{ flexShrink: 1, textAlign: 'center' }}
      >
        {text}
      </Text>
      <IconButton
        icon={Plus}
        label={`Raise ${label}`}
        filled
        disabled={value >= max}
        onPress={() => move(step)}
      />
    </View>
  );
}

/** Text with its name above and any problem below. Grows with what is typed when `lines` is set. */
export function TextField({
  label,
  value,
  onChange,
  problem,
  onSubmit,
  lines,
  hint,
  ...input
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  problem?: string | undefined;
  onSubmit?: (() => void) | undefined;
  /** For longer answers: how many lines to show before it grows. */
  lines?: number;
  hint?: string;
} & Pick<
  TextInputProps,
  'autoComplete' | 'textContentType' | 'inputMode' | 'autoCapitalize' | 'maxLength' | 'autoFocus'
>) {
  const theme = useTheme();
  const scale = useTextScale();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="strong">{label}</Text>
      <TextInput
        {...input}
        accessibilityLabel={problem ? `${label}. ${problem}` : label}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCorrect={lines !== undefined}
        multiline={lines !== undefined}
        placeholder={hint}
        placeholderTextColor={theme.muted}
        style={[
          {
            minHeight: lines ? 30 + lines * 24 * scale : 54,
            paddingVertical: lines ? space.m : 0,
            textAlignVertical: lines ? 'top' : 'center',
            paddingHorizontal: space.l,
            borderRadius: radius.l,
            borderWidth: 2,
            borderColor: problem ? theme.danger : focused ? theme.accent : theme.edge,
            backgroundColor: theme.fill,
            fontFamily: 'Figtree_500Medium',
            fontSize: process.env.EXPO_OS === 'web' ? 17 * scale : 17,
            color: theme.ink,
          },
          process.env.EXPO_OS === 'web' && { outlineStyle: 'none' as never },
        ]}
      />
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

/** A dollar amount: type it, or nudge it by $5. Value is in cents, null when empty. */
export function MoneyField({
  label,
  value,
  onChange,
  detail,
}: {
  label: string;
  value: number | null;
  onChange: (next: number | null) => void;
  detail?: string | undefined;
}) {
  const theme = useTheme();
  const scale = useTextScale();
  const [typing, setTyping] = useState<string>();
  const least = 500;
  const most = 5_000_000;
  const move = (by: number) => {
    feel('select');
    setTyping(undefined);
    const from = value ?? 0;
    // Land on whole fives: $42 goes to $45, not $47.
    const next = by > 0 ? Math.floor(from / 500) * 500 + 500 : Math.ceil(from / 500) * 500 - 500;
    onChange(Math.min(most, Math.max(least, next)));
  };
  const type = (text: string) => {
    const clean = /^\d*(\.\d{0,2})?/.exec(text.replace(/[$,\s]/g, ''))?.[0] ?? '';
    setTyping(clean);
    const amount = Math.round(Number(clean) * 100);
    onChange(clean && amount > 0 ? Math.min(most, amount) : null);
  };
  const shown = typing ?? (value === null ? '' : String(value / 100));
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="strong">{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <IconButton
          icon={Minus}
          label={`Lower ${label}`}
          filled
          disabled={value === null || value <= least}
          onPress={() => move(-1)}
        />
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: space.m,
            borderRadius: radius.l,
            borderWidth: 2,
            borderColor: theme.edge,
            backgroundColor: theme.fill,
          }}
        >
          <Text kind="hero" color={value === null ? 'muted' : 'ink'}>
            $
          </Text>
          <TextInput
            accessibilityLabel={`${label} in dollars`}
            value={shown}
            onChangeText={type}
            onBlur={() => setTyping(undefined)}
            inputMode="decimal"
            maxLength={8}
            style={[
              {
                minWidth: 60 * scale,
                minHeight: 52,
                padding: 0,
                fontFamily: 'Gabarito_700Bold',
                fontSize: process.env.EXPO_OS === 'web' ? 32 * scale : 32,
                color: theme.ink,
              },
              process.env.EXPO_OS === 'web' && {
                minWidth: 0,
                width: (Math.max(1, shown.length) * 19 + 4) * scale,
                outlineStyle: 'none' as never,
              },
            ]}
          />
        </View>
        <IconButton icon={Plus} label={`Raise ${label}`} filled onPress={() => move(1)} />
      </View>
      {detail ? (
        <Text kind="detail" color="muted">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function SearchField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const theme = useTheme();
  const scale = useTextScale();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        minHeight: 54,
        paddingLeft: space.l,
        borderRadius: radius.l,
        borderWidth: 2,
        borderColor: focused ? theme.accent : theme.edge,
        backgroundColor: theme.fill,
      }}
    >
      <Search size={iconSize.control} color={theme.muted} />
      <TextInput
        accessibilityLabel={label}
        placeholder={hint}
        placeholderTextColor={theme.muted}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        inputMode="search"
        style={[
          {
            flex: 1,
            minWidth: 0,
            minHeight: 50,
            fontFamily: 'Figtree_500Medium',
            fontSize: process.env.EXPO_OS === 'web' ? 17 * scale : 17,
            color: theme.ink,
          },
          process.env.EXPO_OS === 'web' && { outlineStyle: 'none' as never },
        ]}
      />
      {value ? <IconButton icon={X} label="Clear search" onPress={() => onChange('')} /> : null}
    </View>
  );
}
