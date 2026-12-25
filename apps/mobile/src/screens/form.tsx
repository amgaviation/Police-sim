import { space } from '@illdoit/shared';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar, column } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

/** A scrolling page with its main action, if any, kept above the keyboard and within thumb reach. */
export function Page({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const theme = useTheme();
  const header = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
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
        contentContainerStyle={{
          padding: space.xl,
          paddingBottom: space.xl + (action ? 0 : bottom),
        }}
      >
        <View style={[column, { gap: space.l }]}>{children}</View>
      </ScrollView>
      {action ? <ActionBar>{action}</ActionBar> : null}
    </KeyboardAvoidingView>
  );
}

export function PageTitle({ title, detail }: { title: string; detail?: string | undefined }) {
  return (
    <View style={{ gap: space.xs }}>
      <Text heading kind="title">
        {title}
      </Text>
      {detail ? <Text color="muted">{detail}</Text> : null}
    </View>
  );
}

/** One question at a time. */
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
  return (
    <Page action={action}>
      <View style={{ gap: space.xs }}>
        <Text heading kind="title" announce={title}>
          {title}
        </Text>
        {detail ? <Text color="muted">{detail}</Text> : null}
      </View>
      {children}
    </Page>
  );
}
