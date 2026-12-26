import { useLocalSearchParams } from 'expo-router';
import { AcceptScreen } from '@/screens/accept';

export default function AcceptRoute() {
  const p = useLocalSearchParams<{ offer: string; job: string }>();
  return <AcceptScreen offer={p.offer} job={p.job} />;
}
