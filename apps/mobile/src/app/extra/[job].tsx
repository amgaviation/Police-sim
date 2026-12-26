import { useLocalSearchParams } from 'expo-router';
import { ExtraScreen } from '@/screens/extra';

export default function ExtraRoute() {
  const p = useLocalSearchParams<{ job: string }>();
  return <ExtraScreen key={p.job} job={p.job} />;
}
