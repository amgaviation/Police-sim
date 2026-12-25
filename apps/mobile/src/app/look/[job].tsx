import { useLocalSearchParams } from 'expo-router';
import { LookScreen } from '@/screens/look';

export default function LookRoute() {
  const { job, at } = useLocalSearchParams<{ job: string; at?: string }>();
  return <LookScreen key={job} job={job} first={at ?? ''} />;
}
