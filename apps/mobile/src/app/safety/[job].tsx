import { useLocalSearchParams } from 'expo-router';
import { SafetyScreen } from '@/screens/safety';

export default function SafetyRoute() {
  const { job } = useLocalSearchParams<{ job: string }>();
  return <SafetyScreen key={job} job={job} />;
}
