import { iconSize } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import { EmptyTab } from '@/screens/empty-tab';
import { useTheme } from '@/ui/theme';

export default function PlansScreen() {
  const theme = useTheme();
  const router = useRouter();
  return (
    <EmptyTab
      picture={<CalendarDays size={iconSize.feature} color={theme.accent} />}
      title="Nothing on the calendar"
      detail="Jobs you post, book, or take on show up here in date order."
      action={{ label: 'Post a job', onPress: () => router.push('/post') }}
    />
  );
}
