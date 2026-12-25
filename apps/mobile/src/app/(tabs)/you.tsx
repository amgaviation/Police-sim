import { iconSize } from '@illdoit/shared';
import UserRound from 'lucide-react-native/icons/user-round';
import { EmptyTab } from '@/screens/empty-tab';
import { useTheme } from '@/ui/theme';

export default function YouScreen() {
  const theme = useTheme();
  return (
    <EmptyTab
      picture={<UserRound size={iconSize.feature} color={theme.accent} />}
      title="You’re browsing as a guest"
      detail="Look around all you like. You’ll need an account to post a job or take one on."
    />
  );
}
