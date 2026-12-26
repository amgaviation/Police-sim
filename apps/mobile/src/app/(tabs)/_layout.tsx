import { NativeTabs } from 'expo-router/native-tabs';
import { useUnread } from '@/lib/inbox';
import { useTheme } from '@/ui/theme';

export default function TabLayout() {
  const theme = useTheme();
  const unread = useUnread();
  return (
    <NativeTabs
      labelVisibilityMode="labeled"
      tintColor={theme.accent}
      backgroundColor={theme.raised}
      indicatorColor={theme.fill}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Block</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="plans">
        <NativeTabs.Trigger.Label>Plans</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'tray', selected: 'tray.fill' }} md="inbox" />
        {unread > 0 ? (
          <NativeTabs.Trigger.Badge>{unread > 9 ? '9+' : String(unread)}</NativeTabs.Trigger.Badge>
        ) : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="you">
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
