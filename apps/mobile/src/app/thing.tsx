import { useLocalSearchParams } from 'expo-router';
import { ThingScreen } from '@/screens/things';

export default function ThingRoute() {
  const { kind, id } = useLocalSearchParams<{ kind?: string; id?: string }>();
  return <ThingScreen kind={kind === 'vehicle' ? 'vehicle' : 'pet'} id={id} />;
}
