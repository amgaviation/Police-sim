import { iconSize } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Inbox from 'lucide-react-native/icons/inbox';
import { EmptyTab } from '@/screens/empty-tab';
import { useTheme } from '@/ui/theme';

export default function InboxScreen() {
  const theme = useTheme();
  const router = useRouter();
  return (
    <EmptyTab
      picture={<Inbox size={iconSize.feature} color={theme.accent} />}
      title="No messages yet"
      detail="When you book someone or send an offer, you can talk to them here."
      action={{ label: 'See who’s nearby', onPress: () => router.navigate('/') }}
    />
  );
}
