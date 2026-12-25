import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '@/screens/chat';

export default function ChatRoute() {
  const p = useLocalSearchParams<{ job: string; worker: string }>();
  return <ChatScreen key={`${p.job}:${p.worker}`} job={p.job} worker={p.worker} />;
}
