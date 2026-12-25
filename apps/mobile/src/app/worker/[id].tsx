import { useLocalSearchParams } from 'expo-router';
import { WorkerScreen } from '@/screens/worker';

export default function WorkerRoute() {
  const p = useLocalSearchParams<{ id: string; service?: string }>();
  return <WorkerScreen key={p.id} id={p.id} service={p.service} />;
}
