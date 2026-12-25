import { useLocalSearchParams } from 'expo-router';
import { OfferScreen } from '@/screens/offer';

export default function OfferRoute() {
  const p = useLocalSearchParams<{ job: string; take?: string }>();
  return <OfferScreen job={p.job} take={p.take === '1'} />;
}
