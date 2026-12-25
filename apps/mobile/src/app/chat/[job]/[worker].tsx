import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '@/screens/chat';

export default function ChatRoute() {
  const p = useLocalSearchParams<{ job: string; worker: string }>();
  return <ChatScreen job={p.job} worker={p.worker} />;
}
