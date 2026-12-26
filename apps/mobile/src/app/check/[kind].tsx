import { useLocalSearchParams } from 'expo-router';
import { CheckScreen } from '@/screens/check';

export default function CheckRoute() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const of = kind === 'background' ? 'background' : 'identity';
  return <CheckScreen key={of} kind={of} />;
}
