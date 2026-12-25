import { useLocalSearchParams } from 'expo-router';
import { AddressScreen } from '@/screens/address';

export default function AddressRoute() {
  const p = useLocalSearchParams<{ id?: string }>();
  return <AddressScreen id={p.id} />;
}
