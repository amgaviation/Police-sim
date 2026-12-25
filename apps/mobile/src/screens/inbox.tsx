import { iconSize, radius, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Inbox from 'lucide-react-native/icons/inbox';
import { useEffect, useEffectEvent, useState } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { changed } from '@/lib/changes';
import { screenFor } from '@/lib/links';
import { isUnread, useInbox, useNotices } from '@/lib/inbox';
import { useSession } from '@/lib/session';
import { clock, dayOf, dayWords } from '@/lib/time';
import { Choice, Choices } from '@/ui/controls';
import { Avatar } from '@/ui/person';
import { ListRow, Message, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useSome } from '@/ui/some';
import { useTheme } from '@/ui/theme';
import { EmptyTab } from './empty-tab';
import { TabPage } from './tab-page';
import { Unreachable } from './unreachable';

/** Conversations on one side, what happened to your jobs on the other. */
export function InboxScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useSession();
  const me = session.state === 'member' ? session.member.id : null;
  const chats = useInbox(me);
  const notices = useNotices(me);
  const [updates, setUpdates] = useState(false);
  const fresh = (notices.data ?? []).filter((n) => !n.read_at).length;
  if (session.state === 'unreachable') return <Unreachable />;
  if (session.state === 'guest' || (chats.data?.length === 0 && notices.data?.length === 0)) {
    return (
      <EmptyTab
        picture={<Inbox size={iconSize.feature} color={theme.accent} />}
        title="Nothing here yet"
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
      <Choices label="What to show">
        <Choice label="Messages" selected={!updates} onPress={() => setUpdates(false)} />
        <Choice
          label={fresh > 0 && !updates ? `Updates (${fresh})` : 'Updates'}
          say={fresh > 0 ? `Updates, ${fresh} new` : 'Updates'}
          selected={updates}
          onPress={() => setUpdates(true)}
        />
      </Choices>
      {updates ? <Updates notices={notices} /> : <Chats me={me ?? ''} chats={chats} />}
    </TabPage>
  );
}

function Updates({
  notices: { data, problem, again },
}: {
  notices: ReturnType<typeof useNotices>;
}) {
  const theme = useTheme();
  const router = useRouter();
  // What was new when this opened keeps its mark while it is being read.
  const [fresh, setFresh] = useState<number[]>([]);
  const [some, more] = useSome(data ?? []);
  const unread = (data ?? []).filter((n) => !n.read_at).map((n) => n.id);
  const waiting = unread.join();
  const read = useEffectEvent(() => {
    if (unread.length === 0) return;
    void ask('read_notices').then(
      () => {
        setFresh((was) => [...new Set([...was, ...unread])]);
        changed.tell();
      },
      () => undefined,
    );
  });
  useEffect(() => read(), [waiting]);
  if (!data) {
    return problem ? (
      <Message
        title="We can’t load your updates"
        detail={problem}
        action={{ label: 'Try again', onPress: again }}
      />
    ) : (
      <SkeletonRows count={5} label="Loading your updates" />
    );
  }
  if (data.length === 0) {
    return <Text color="muted">Offers, bookings, and changes to your jobs show up here.</Text>;
  }
  return (
    <View>
      {problem ? <StaleNote /> : null}
      {some.map((n) => {
        const isNew = !n.read_at || fresh.includes(n.id);
        const when = whenWords(n.at);
        const screen = screenFor(n.link);
        return (
          <ListRow
            key={n.id}
            title={n.title}
            detail={n.body}
            label={`${isNew ? 'New. ' : ''}${n.title}. ${n.body} ${when}`}
            onPress={screen ? () => router.push(screen) : undefined}
            trailing={
              <View style={{ alignItems: 'flex-end', gap: space.xs }}>
                <Text kind="detail" color="muted">
                  {when}
                </Text>
                {isNew ? <Dot color={theme.accent} /> : null}
              </View>
            }
          />
        );
      })}
      {more}
    </View>
  );
}

const whenWords = (at: string) =>
  dayOf(new Date(at)) === dayOf(new Date()) ? clock(at) : dayWords(at);
const Dot = ({ color }: { color: string }) => (
  <View style={{ width: 12, height: 12, borderRadius: radius.full, backgroundColor: color }} />
);

function Chats({
  me,
  chats: { data, problem, again },
}: {
  me: string;
  chats: ReturnType<typeof useInbox>;
}) {
  const theme = useTheme();
  const router = useRouter();
  const [some, more] = useSome(data ?? []);
  if (!data) {
    return problem ? (
      <Message
        title="We can’t load your messages"
        detail={problem}
        action={{ label: 'Try again', onPress: again }}
      />
    ) : (
      <SkeletonRows count={5} label="Loading your messages" />
    );
  }
  if (data.length === 0) {
    return (
      <Text color="muted">
        When you get an offer, book someone, or offer to help, you can talk here.
      </Text>
    );
  }
  return (
    <View>
      {problem ? <StaleNote /> : null}
      {some.map((t) => {
        const unread = isUnread(t, me);
        const name = t.them?.name ?? 'Someone who left';
        const said = t.last_body
          ? `${t.last_from === me ? 'You: ' : ''}${t.last_body}`
          : 'Say hello';
        const when = whenWords(t.last_at);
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
                {unread ? <Dot color={theme.accent} /> : null}
              </View>
            }
          />
        );
      })}
      {more}
    </View>
  );
}
