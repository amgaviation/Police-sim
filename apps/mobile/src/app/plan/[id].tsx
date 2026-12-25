import { useLocalSearchParams } from 'expo-router';
import { PlanScreen } from '@/screens/plan';

export default function PlanRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PlanScreen id={id} />;
}
