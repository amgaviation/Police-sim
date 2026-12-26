import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Ban from 'lucide-react-native/icons/ban';
import Bell from 'lucide-react-native/icons/bell';
import Gift from 'lucide-react-native/icons/gift';
import PawPrint from 'lucide-react-native/icons/paw-print';
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business';
import LifeBuoy from 'lucide-react-native/icons/life-buoy';
import LogOut from 'lucide-react-native/icons/log-out';
import MapPin from 'lucide-react-native/icons/map-pin';
import CreditCard from 'lucide-react-native/icons/credit-card';
import Phone from 'lucide-react-native/icons/phone';
import Settings from 'lucide-react-native/icons/settings';
import UserRound from 'lucide-react-native/icons/user-round';
import Wallet from 'lucide-react-native/icons/wallet';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { stopSharing } from '@/lib/arrive';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { explain } from '@/lib/problems';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/catalog';
import { supportEmail, writeToSupport } from '@/lib/site';
import { fullDay } from '@/lib/time';
import { Button } from '@/ui/controls';
import { column, ListRow, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { EmptyTab } from './empty-tab';
import { Unreachable } from './unreachable';

/** The day some days after a moment. */
const after = (at: string, days: number) =>
  new Date(new Date(at).getTime() + days * 86_400_000).toISOString();

export function YouScreen() {
  const days = useSettings().data?.deletion_wait_days ?? 7;
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, refresh } = useSession();
  const { act, busy, problem: refused } = useAct();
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
  const signOut = async () => {
    await stopSharing().catch(() => undefined);
    const { error } = await backend.auth.signOut({ scope: 'local' });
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
            {session.member.closingAt ? (
              <View style={{ gap: space.s }}>
                <Text>
                  Your account will be deleted {fullDay(after(session.member.closingAt, days))}, or
                  once your last payment settles if that’s later. Until then you can change your
                  mind.
                </Text>
                {refused ? (
                  <Text color="danger" announce={refused}>
                    {refused}
                  </Text>
                ) : null}
                <Button
                  label="Keep my account"
                  busy={busy === 'keep'}
                  onPress={() => void act('keep', () => ask('keep_account')).then(refresh)}
                />
              </View>
            ) : null}
            {session.member.standing === 'suspended' ? (
              <Text color="danger">
                Your account is on hold, so you can’t post or take jobs. Email {supportEmail} if you
                think that’s wrong.
              </Text>
            ) : session.ready || session.member.closingAt ? null : (
              <Button
                label={
                  session.member.name && session.member.adult
                    ? 'Read our new terms'
                    : 'Finish joining'
                }
                onPress={() => router.push('/sign-in')}
              />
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
              leading={<PawPrint size={iconSize.control} color={theme.ink} />}
              title="Vehicles and pets"
              detail="Save them once, and posts fill themselves in"
              label="Vehicles and pets. Save them once, and posts fill themselves in"
              onPress={() => router.push('/things')}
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
            {session.member.phone ? null : (
              <ListRow
                leading={<Phone size={iconSize.control} color={theme.ink} />}
                title="Add your phone number"
                detail="Needed before you post or take a job"
                label="Add your phone number. Needed before you post or take a job"
                onPress={() => router.push('/phone')}
              />
            )}
            <ListRow
              leading={<Bell size={iconSize.control} color={theme.ink} />}
              title="Notifications"
              detail="What to hear about"
              label="Notifications. What to hear about"
              onPress={() => router.push('/notices')}
            />
            <ListRow
              leading={<Gift size={iconSize.control} color={theme.ink} />}
              title="Bring a neighbor"
              detail="Your invite link and code"
              label="Bring a neighbor. Your invite link and code"
              onPress={() => router.push('/invite')}
            />
            <ListRow
              leading={<Settings size={iconSize.control} color={theme.ink} />}
              title="Your account"
              detail="Email, phone, your data, and the fine print"
              label="Your account. Email, phone, your data, and the fine print"
              onPress={() => router.push('/account')}
            />
            <ListRow
              leading={<Ban size={iconSize.control} color={theme.ink} />}
              title="Blocked people"
              label="Blocked people"
              onPress={() => router.push('/blocked')}
            />
            <ListRow
              leading={<LifeBuoy size={iconSize.control} color={theme.ink} />}
              title="Get help"
              detail={`Email ${supportEmail}`}
              label={`Get help. Email ${supportEmail}`}
              onPress={writeToSupport}
            />
            <ListRow
              leading={<LogOut size={iconSize.control} color={theme.ink} />}
              title="Sign out"
              label="Sign out"
              onPress={() => void signOut()}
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
