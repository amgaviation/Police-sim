import { space } from '@illdoit/shared';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { column } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

/** A tab with a large title and a list under it. */
export function TabPage({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string | undefined;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: theme.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        padding: space.xl,
        paddingTop: space.xl + (process.env.EXPO_OS === 'ios' ? 0 : insets.top),
      }}
    >
      <View style={[column, { gap: space.l }]}>
        <View>
          <Text heading kind="hero">
            {title}
          </Text>
          {detail ? <Text color="muted">{detail}</Text> : null}
        </View>
        {children}
      </View>
    </ScrollView>
  );
}
