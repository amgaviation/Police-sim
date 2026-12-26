import { useRouter } from 'expo-router';
import { Page } from '@/screens/form';
import { Message } from '@/ui/surfaces';

export default function NotFoundRoute() {
  const router = useRouter();
  return (
    <Page>
      <Message
        title="That page isn’t here"
        detail="The link may be old, or part of it is missing."
        action={{ label: 'Go to the start', onPress: () => router.dismissTo('/') }}
      />
    </Page>
  );
}
