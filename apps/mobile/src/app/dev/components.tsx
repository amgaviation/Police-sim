import { space } from '@illdoit/shared';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button } from '@/ui/controls';
import { Message, OfflineNote, SkeletonRows, column } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

/** Development only: the states that screens reach when things are slow, empty, or broken. */
export default function Components() {
  const theme = useTheme();
  const [presses, setPresses] = useState(0);
  if (!__DEV__) return <Redirect href="/" />;
  const press = () => setPresses(presses + 1);
  return (
    <ScrollView style={{ backgroundColor: theme.bg }} contentContainerStyle={{ padding: space.xl }}>
      <View style={[column, { gap: space.m }]}>
        <OfflineNote />
        <Text heading kind="heading">
          Loading
        </Text>
        <SkeletonRows count={2} label="Loading people nearby" />
        <Text heading kind="heading">
          Buttons, pressed {presses} times
        </Text>
        <Button label="Approve and pay" onPress={press} />
        <Button label="Ask for changes" kind="secondary" onPress={press} />
        <Button label="Cancel job" kind="danger" onPress={press} />
        <Button label="Posting" busy onPress={press} />
        <Message
          title="Couldn’t load nearby jobs"
          detail="Check your connection, then try again."
          action={{ label: 'Try again', onPress: press }}
        />
      </View>
    </ScrollView>
  );
}
