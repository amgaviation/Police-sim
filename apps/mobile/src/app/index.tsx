import { identity } from '@illdoit/shared';
import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function HomeScreen() {
  return (
    <SafeAreaView style={{ flex: 1, padding: 24 }}>
      <Text accessibilityRole="header" style={{ fontSize: 32 }}>
        {identity.name}
      </Text>
    </SafeAreaView>
  );
}
