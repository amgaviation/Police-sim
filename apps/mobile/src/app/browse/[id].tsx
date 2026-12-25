import { useLocalSearchParams } from 'expo-router';
import { BrowseScreen } from '@/screens/browse';

export default function CategoryRoute() {
  const p = useLocalSearchParams<{ id: string }>();
  return <BrowseScreen category={p.id} />;
}
