import { useLocalSearchParams } from 'expo-router';
import { TipScreen } from '@/screens/tip';

export default function TipRoute() {
  const p = useLocalSearchParams<{ job: string }>();
  return <TipScreen key={p.job} job={p.job} />;
}
