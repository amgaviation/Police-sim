import { space } from '@illdoit/shared';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ActionBar, column } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

/** One question at a time, with the main action kept above the keyboard. */
export function FormScreen({
  title,
  detail,
  children,
  action,
}: {
  title: string;
  detail?: string;
  children: ReactNode;
  action: ReactNode;
}) {
  const theme = useTheme();
  const header = useHeaderHeight();
  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={header}
      style={{ flex: 1, backgroundColor: theme.bg }}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.xl }}
      >
        <View style={[column, { gap: space.l }]}>
          <View style={{ gap: space.xs }}>
            <Text heading kind="title" announce={title}>
              {title}
            </Text>
            {detail ? <Text color="muted">{detail}</Text> : null}
          </View>
          {children}
        </View>
      </ScrollView>
      <ActionBar>{action}</ActionBar>
    </KeyboardAvoidingView>
  );
}
