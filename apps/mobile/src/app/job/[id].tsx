import { useLocalSearchParams } from 'expo-router';
import { JobScreen } from '@/screens/job';

export default function JobRoute() {
  const p = useLocalSearchParams<{ id: string; lost?: string; early?: string; without?: string }>();
  return (
    <JobScreen
      key={p.id}
      id={p.id}
      lost={Number(p.lost ?? 0)}
      early={p.early === '1'}
      without={p.without}
    />
  );
}
