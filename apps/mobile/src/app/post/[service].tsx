import { useLocalSearchParams } from 'expo-router';
import { PostScreen } from '@/screens/post';

export default function PostRoute() {
  const p = useLocalSearchParams<{
    service: string;
    title?: string;
    worker?: string;
    book?: string;
  }>();
  return (
    <PostScreen
      key={`${p.service}:${p.worker ?? ''}`}
      service={p.service}
      title={p.title}
      worker={p.worker}
      book={p.book === '1'}
    />
  );
}
