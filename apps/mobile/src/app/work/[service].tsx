import { useLocalSearchParams } from 'expo-router';
import { WorkServiceScreen } from '@/screens/work';

export default function WorkServiceRoute() {
  const p = useLocalSearchParams<{ service: string }>();
  return <WorkServiceScreen key={p.service} id={p.service} />;
}
