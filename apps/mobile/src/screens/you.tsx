import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Ban from 'lucide-react-native/icons/ban';
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business';
import LogOut from 'lucide-react-native/icons/log-out';
import MapPin from 'lucide-react-native/icons/map-pin';
import CreditCard from 'lucide-react-native/icons/credit-card';
import Phone from 'lucide-react-native/icons/phone';
import UserRound from 'lucide-react-native/icons/user-round';
import Wallet from 'lucide-react-native/icons/wallet';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backend } from '@/lib/backend';
import { explain } from '@/lib/problems';
import { useSession } from '@/lib/session';
import { Button } from '@/ui/controls';
import { column, ListRow, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { EmptyTab } from './empty-tab';
import { Unreachable } from './unreachable';

export function YouScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [problem, setProblem] = useState<string>();

  if (session.state === 'guest') {
    return (
      <EmptyTab
        picture={<UserRound size={iconSize.feature} color={theme.accent} />}
        title="You’re browsing as a guest"
        detail="Look around all you like. You’ll need an account to post a job or take one on."
        action={{ label: 'Sign in or join', onPress: () => router.push('/sign-in') }}
      />
    );
  }
  if (session.state === 'unreachable') return <Unreachable />;
  const signOut = async (scope: 'local' | 'global') => {
    const { error } = await backend.auth.signOut({ scope });
    setProblem(error ? explain(error) : undefined);
  };
  return (
    <ScrollView
      style={{ backgroundColor: theme.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        padding: space.xl,
        paddingTop: space.xl + (process.env.EXPO_OS === 'ios' ? 0 : insets.top),
      }}
    >
      <View style={[column, { gap: space.l }]}>
        {session.state === 'loading' ? (
          <SkeletonRows count={3} label="Loading your account" />
        ) : (
          <>
            <View>
              <Text heading kind="hero">
                {session.member.name ?? 'Almost there'}
              </Text>
              <Text color="muted">{session.member.email}</Text>
            </View>
            {session.ready ? null : (
              <Button label="Finish joining" onPress={() => router.push('/sign-in')} />
            )}
            <ListRow
              leading={<BriefcaseBusiness size={iconSize.control} color={theme.ink} />}
              title="Work on the block"
              detail="What you do, what you charge, and when"
              label="Work on the block. What you do, what you charge, and when"
              onPress={() => router.push('/work')}
            />
            <ListRow
              leading={<MapPin size={iconSize.control} color={theme.ink} />}
              title="Your places"
              detail="Home and anywhere else you need help"
              label="Your places"
              onPress={() => router.push('/places')}
            />
            <ListRow
              leading={<CreditCard size={iconSize.control} color={theme.ink} />}
              title="How you pay"
              detail="The cards you hire with"
              label="How you pay. The cards you hire with"
              onPress={() => router.push('/cards')}
            />
            <ListRow
              leading={<Wallet size={iconSize.control} color={theme.ink} />}
              title="What you’ve earned"
              detail="Earnings, payouts, miles, and expenses"
              label="What you’ve earned. Earnings, payouts, miles, and expenses"
              onPress={() => router.push('/earnings')}
            />
            <ListRow
              leading={<Phone size={iconSize.control} color={theme.ink} />}
              title={session.member.phone ? 'Phone number verified' : 'Add your phone number'}
              detail={
                session.member.phone
                  ? `Ends in ${session.member.phone.slice(-4)}. Change it`
                  : 'Needed before you post or take a job'
              }
              label={session.member.phone ? 'Change your phone number' : 'Add your phone number'}
              onPress={() => router.push('/phone')}
            />
            <ListRow
              leading={<Ban size={iconSize.control} color={theme.ink} />}
              title="Blocked people"
              label="Blocked people"
              onPress={() => router.push('/blocked')}
            />
            <ListRow
              leading={<LogOut size={iconSize.control} color={theme.ink} />}
              title="Sign out"
              label="Sign out"
              onPress={() => void signOut('local')}
            />
            <ListRow
              leading={<LogOut size={iconSize.control} color={theme.ink} />}
              title="Sign out everywhere"
              detail="Every phone and browser, including this one"
              label="Sign out on every device"
              onPress={() => void signOut('global')}
            />
            {problem ? (
              <Text color="danger" announce={problem}>
                {problem}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}
