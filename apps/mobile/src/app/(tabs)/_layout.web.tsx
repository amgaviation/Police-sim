import { iconSize } from '@illdoit/shared';
import { TabList, Tabs, TabSlot, TabTrigger } from 'expo-router/ui';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import Inbox from 'lucide-react-native/icons/inbox';
import Map from 'lucide-react-native/icons/map';
import UserRound from 'lucide-react-native/icons/user-round';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, type PressableProps } from 'react-native';
import { useUnread } from '@/lib/inbox';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

// The browser has no system tab bar. This stands in for it in previews and web tests.
function Tab({
  icon: Icon,
  label,
  isFocused,
  ...props
}: PressableProps & { icon: LucideIcon; label: string; isFocused?: boolean }) {
  const theme = useTheme();
  const color = isFocused ? 'accent' : 'muted';
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      aria-selected={isFocused ?? false}
      style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 }}
    >
      <Icon size={iconSize.control} color={theme[color]} />
      <Text kind="label" color={color}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function TabLayout() {
  const theme = useTheme();
  const unread = useUnread();
  return (
    <Tabs style={{ flex: 1 }}>
      <TabSlot style={{ flex: 1, minHeight: 0 }} />
      <TabList
        accessibilityRole="tablist"
        style={{ backgroundColor: theme.raised, borderTopWidth: 1, borderColor: theme.line }}
      >
        <TabTrigger name="index" href="/" asChild>
          <Tab icon={Map} label="Block" />
        </TabTrigger>
        <TabTrigger name="plans" href="/plans" asChild>
          <Tab icon={CalendarDays} label="Plans" />
        </TabTrigger>
        <TabTrigger name="inbox" href="/inbox" asChild>
          <Tab icon={Inbox} label={unread > 0 ? `Inbox (${unread})` : 'Inbox'} />
        </TabTrigger>
        <TabTrigger name="you" href="/you" asChild>
          <Tab icon={UserRound} label="You" />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}
