import { useLocalSearchParams } from 'expo-router';
import { InviteScreen } from '@/screens/invite';

export default function InviteRoute() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <InviteScreen from={code} />;
}
