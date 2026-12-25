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
  onPress,
  kind = 'primary',
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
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
      label={label}
      state={{ disabled: off, busy }}
      onPress={onPress}
      style={{
        minHeight: 56,
        borderRadius: radius.l,
        paddingHorizontal: space.xl,
        paddingVertical: space.m,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: off ? theme.fill : look[kind].fill,
      }}
    >
      <Text kind="heading" color={off ? 'muted' : look[kind].text} style={{ textAlign: 'center' }}>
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
  selected,
  onPress,
}: {
  label: string;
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
      label={`${caption ? `${caption} ${label}` : label}, ${group}`}
      role={many ? 'checkbox' : 'radio'}
      state={{ checked: selected }}
      onPress={() => {
        feel('select');
        onPress();
      }}
      style={{
        flexGrow: 1,
        flexBasis: 72 * scale,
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
        <Text kind={caption ? 'heading' : 'strong'} color={text}>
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
}: {
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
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
      accessibilityValue={{ min, max, now: value, text }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? step : -step)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}
    >
      <IconButton
        icon={Minus}
        label={`Lower ${label}`}
        filled
        disabled={value <= min}
        onPress={() => move(-step)}
      />
      <Text kind="hero" announce={changed ? text : undefined}>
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

/** One line of text with its name above and any problem below. */
export function TextField({
  label,
  value,
  onChange,
  problem,
  onSubmit,
  ...input
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  problem?: string | undefined;
  onSubmit?: () => void;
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
        autoCorrect={false}
        style={[
          {
            minHeight: 54,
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
