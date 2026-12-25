import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Heart from 'lucide-react-native/icons/heart';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { workers } from '@/samples';
import { WorkerScreen } from '@/screens/worker';
import { IconButton } from '@/ui/controls';
import { feel } from '@/ui/haptics';
import { Message } from '@/ui/surfaces';
import { useTheme } from '@/ui/theme';

export default function WorkerRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const [saved, setSaved] = useState(false);
  const worker = workers.find((w) => w.id === id);
  if (!worker) {
    return (
      <ScrollView>
        <Stack.Screen
          options={{ headerTransparent: false, headerStyle: { backgroundColor: theme.bg } }}
        />
        <SafeAreaView edges={['bottom']}>
          <Message
            title="This person isn’t here anymore"
            detail="They may have closed their account. There are others close by."
            action={{ label: 'See who’s nearby', onPress: () => router.dismissTo('/') }}
          />
        </SafeAreaView>
      </ScrollView>
    );
  }
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton
              icon={Heart}
              on={saved}
              label={saved ? `Remove ${worker.name} from saved` : `Save ${worker.name}`}
              onPress={() => {
                feel('select');
                setSaved(!saved);
              }}
            />
          ),
        }}
      />
      <WorkerScreen worker={worker} />
    </>
  );
}
