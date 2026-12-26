import { useLocalSearchParams } from 'expo-router';
import { ReceiptScreen } from '@/screens/receipt';

export default function ReceiptRoute() {
  const p = useLocalSearchParams<{ job: string }>();
  return <ReceiptScreen key={p.job} job={p.job} />;
}
