import { iconSize, radius, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Inbox from 'lucide-react-native/icons/inbox';
import { View } from 'react-native';
import { isUnread, useInbox } from '@/lib/inbox';
import { useSession } from '@/lib/session';
import { clock, dayOf, dayWords } from '@/lib/time';
import { Avatar } from '@/ui/person';
import { ListRow, Message, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { EmptyTab } from './empty-tab';
import { TabPage } from './tab-page';
import { Unreachable } from './unreachable';

export function InboxScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useSession();
  const me = session.state === 'member' ? session.member.id : null;
  const { data, problem, again } = useInbox(me);
  if (session.state === 'unreachable') return <Unreachable />;
  if (session.state === 'guest' || data?.length === 0) {
    return (
      <EmptyTab
        picture={<Inbox size={iconSize.feature} color={theme.accent} />}
        title="No messages yet"
        detail="When you get an offer, book someone, or offer to help, you can talk here."
        action={
          session.state === 'guest'
            ? { label: 'Sign in or join', onPress: () => router.push('/sign-in') }
            : { label: 'See who’s nearby', onPress: () => router.navigate('/') }
        }
      />
    );
  }
  return (
    <TabPage title="Inbox">
      {problem && data ? <StaleNote /> : null}
      {data ? (
        <View>
          {data.map((t) => {
            const unread = isUnread(t, me ?? '');
            const name = t.them?.name ?? 'Someone who left';
            const said = t.last_body
              ? `${t.last_from === me ? 'You: ' : ''}${t.last_body}`
              : 'Say hello';
            const when =
              dayOf(new Date(t.last_at)) === dayOf(new Date())
                ? clock(t.last_at)
                : dayWords(t.last_at);
            return (
              <ListRow
                key={`${t.job_id}:${t.worker_id}`}
                leading={
                  <Avatar
                    id={t.customer_id === me ? t.worker_id : t.customer_id}
                    name={name}
                    size={48}
                  />
                }
                title={name}
                detail={`${t.title ?? 'A job that’s gone'}\n${said}`}
                label={`${unread ? 'New. ' : ''}${name}, about ${t.title ?? 'a job that’s gone'}. ${said}. ${when}`}
                onPress={() =>
                  router.push({
                    pathname: '/chat/[job]/[worker]',
                    params: { job: t.job_id, worker: t.worker_id },
                  })
                }
                trailing={
                  <View style={{ alignItems: 'flex-end', gap: space.xs }}>
                    <Text kind="detail" color="muted">
                      {when}
                    </Text>
                    {unread ? (
                      <View
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: radius.full,
                          backgroundColor: theme.accent,
                        }}
                      />
                    ) : null}
                  </View>
                }
              />
            );
          })}
        </View>
      ) : problem ? (
        <Message
          title="We can’t load your messages"
          detail={problem}
          action={{ label: 'Try again', onPress: again }}
        />
      ) : (
        <SkeletonRows count={5} label="Loading your messages" />
      )}
    </TabPage>
  );
}
