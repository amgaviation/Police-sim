import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Message } from '@/ui/surfaces';
import { useTheme } from '@/ui/theme';

export function EmptyTab(props: {
  picture: ReactNode;
  title: string;
  detail: string;
  action?: { label: string; onPress: () => void };
  other?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: theme.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
    >
      <SafeAreaView edges={process.env.EXPO_OS === 'ios' ? [] : ['top']}>
        <Message {...props} />
      </SafeAreaView>
    </ScrollView>
  );
}
