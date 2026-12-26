import { radius, space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import { Stack, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import Ban from 'lucide-react-native/icons/ban';
import Flag from 'lucide-react-native/icons/flag';
import SendHorizontal from 'lucide-react-native/icons/send-horizontal';
import ShieldAlert from 'lucide-react-native/icons/shield-alert';
import { useEffect, useState, useRef } from 'react';
import { AccessibilityInfo, FlatList, KeyboardAvoidingView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ask, rows } from '@/lib/ask';
import { backend } from '@/lib/backend';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { people } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { explain } from '@/lib/problems';
import { useDraft } from '@/lib/saved';
import { clock, dayOf, dayWords } from '@/lib/time';
import { Button, IconButton } from '@/ui/controls';
import { feel } from '@/ui/haptics';
import { column, Message as Notice, Note, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Tap } from '@/ui/tap';
import { Text } from '@/ui/text';
import { useTextScale, useTheme } from '@/ui/theme';
import { ConfirmBlock } from './block';
import { Page } from './form';

interface Line {
  id: string;
  body: string;
  sender_id: string;
  sent_at: string;
  /** What our server noticed in it. */
  flag: 'payment' | 'contact' | null;
}
/** A message on its way, or one that did not make it. */
interface Waiting extends Line {
  problem?: string;
  /** Our server will never send it, so trying again is not offered. */
  refused?: boolean;
}

export function ChatScreen({ job, worker }: { job: string; worker: string }) {
  const theme = useTheme();
  const scale = useTextScale();
  const router = useRouter();
  const header = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const { me } = useGate();
  // What they typed and what has not gone yet stay on the phone, so a lost signal or a closed app loses neither.
  const { value, change, ready } = useDraft<{ text: string; waiting: Waiting[] }>(
    `chat:${job}:${worker}`,
    { text: '', waiting: [] },
  );
  const { text, waiting } = value;
  const [going, setGoing] = useState<string[]>([]);
  const [blocking, setBlocking] = useState(false);
  const [picked, setPicked] = useState<string>();
  const { data, problem, again } = useLoad(me && `chat:${job}:${worker}:${me}`, async () => {
    const [threads, lines] = await Promise.all([
      rows(backend.from('threads').select('*').eq('job_id', job).eq('worker_id', worker)),
      rows(
        backend
          .from('messages')
          .select('id, body, sender_id, sent_at, flag')
          .eq('job_id', job)
          .eq('worker_id', worker)
          .order('sent_at', { ascending: false })
          .limit(300),
      ),
    ]);
    const thread = threads[0] ?? null;
    const other = thread && (thread.customer_id === me ? thread.worker_id : thread.customer_id);
    return {
      thread,
      lines: lines as Line[],
      them: other ? (await people([other]))[other] : undefined,
    };
  });
  const newest = data?.lines[0];
  const unread = newest && newest.sender_id !== me ? newest.id : null;
  useEffect(() => {
    if (!unread) return;
    // Seeing it is reading it. If this fails the thread stays marked, which is harmless.
    void ask('read_thread', { job, worker }).then(changed.tell, () => undefined);
  }, [unread, job, worker]);
  // Read out as it comes in. What was here when the chat opened is not news.
  const heard = useRef<string>(undefined);
  const theirs = data?.lines.find((l) => l.sender_id !== me);
  const theirName = data?.them?.name ?? 'They';
  useEffect(() => {
    if (!data) return;
    const id = theirs?.id ?? 'none';
    if (heard.current !== undefined && heard.current !== id && theirs) {
      AccessibilityInfo.announceForAccessibility(`${theirName}: ${theirs.body}`);
    }
    heard.current = id;
  }, [data, theirs, theirName]);

  if (!data || !me || !ready) {
    return (
      <Page>
        {problem ? (
          <Notice
            title="We can’t load this chat"
            detail={problem}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={5} label="Loading messages" />
        )}
      </Page>
    );
  }
  if (!data.thread) {
    return (
      <Page>
        <Notice
          title="This chat isn’t open"
          detail="You can talk once there’s an offer or a booking."
          action={{ label: 'Go back', onPress: () => router.back() }}
        />
      </Page>
    );
  }
  const here = new Set(data.lines.map((l) => l.id));
  const send = async (line: Waiting) => {
    setGoing((now) => [...now, line.id]);
    change((now) => ({
      waiting: [line, ...now.waiting.filter((w) => w.id !== line.id && !here.has(w.id))],
    }));
    try {
      // The id is chosen here, so sending again after a lost answer never doubles it.
      const answer = await ask('send_message', { new_id: line.id, job, worker, body: line.body });
      if (answer === 'refused') {
        feel('refuse');
        setGoing((now) => now.filter((id) => id !== line.id));
        change((now) => ({
          waiting: now.waiting.map((w) => (w.id === line.id ? { ...line, refused: true } : w)),
        }));
        return;
      }
      feel('select');
      again();
    } catch (error) {
      feel('refuse');
      setGoing((now) => now.filter((id) => id !== line.id));
      change((now) => ({
        waiting: now.waiting.map((w) =>
          w.id === line.id ? { ...line, problem: explain(error) } : w,
        ),
      }));
    }
  };
  const submit = () => {
    const body = text.trim();
    if (!body) return;
    change({ text: '' });
    void send({
      id: randomUUID(),
      body,
      sender_id: me,
      sent_at: new Date().toISOString(),
      flag: null,
    });
  };
  const all: Waiting[] = [
    // One left over from before the app closed never got an answer, so it is offered again.
    ...waiting
      .filter((w) => !here.has(w.id))
      .map((w) => (w.refused || w.problem || going.includes(w.id) ? w : { ...w, problem: '' })),
    ...data.lines,
  ];
  const seenAt =
    data.thread.customer_id === me ? data.thread.worker_read_at : data.thread.customer_read_at;
  const name = data.them?.name ?? 'Chat';
  const other = data.thread.customer_id === me ? data.thread.worker_id : data.thread.customer_id;
  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={header}
      style={{ flex: 1, backgroundColor: theme.bg }}
    >
      <Stack.Screen
        options={{
          title: name,
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <IconButton
                icon={Flag}
                label={`Report ${name}`}
                onPress={() =>
                  router.push({
                    pathname: '/report',
                    params: { about: 'person', name, member: other, job },
                  })
                }
              />
              <IconButton icon={Ban} label={`Block ${name}`} onPress={() => setBlocking(true)} />
            </View>
          ),
        }}
      />
      {blocking ? (
        <View style={[column, { padding: space.l }]}>
          <ConfirmBlock
            id={other}
            name={name}
            onDone={() => router.dismissTo('/')}
            onCancel={() => setBlocking(false)}
          />
        </View>
      ) : null}
      {problem ? (
        <View style={{ padding: space.m }}>
          <StaleNote />
        </View>
      ) : null}
      <FlatList
        inverted
        data={all}
        keyExtractor={(line) => line.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ padding: space.l, gap: space.s, flexGrow: 1 }}
        ListFooterComponent={
          <Tap
            label="See the job"
            onPress={() => router.push({ pathname: '/job/[id]', params: { id: job } })}
            style={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text kind="detailStrong" color="accent">
              See the job
            </Text>
          </Tap>
        }
        renderItem={({ item, index }) => {
          const mine = item.sender_id === me;
          const before = all[index + 1];
          const newDay =
            !before || dayOf(new Date(before.sent_at)) !== dayOf(new Date(item.sent_at));
          const pending = !here.has(item.id);
          const refused = 'refused' in item && item.refused === true;
          const failed = !refused && item.problem !== undefined;
          const under = refused
            ? 'Not sent. We don’t deliver threats or sexual messages.'
            : failed
              ? ['Not sent.', item.problem, 'Tap to try again.'].filter(Boolean).join(' ')
              : pending
                ? 'Sending'
                : index === 0
                  ? `${clock(item.sent_at)}${mine && seenAt >= item.sent_at ? '. Seen' : ''}`
                  : null;
          const bubble = (
            <View
              accessible
              accessibilityLabel={`${mine ? 'You' : name}, ${clock(item.sent_at)}: ${item.body}`}
              style={{
                maxWidth: '84%',
                alignSelf: mine ? 'flex-end' : 'flex-start',
                paddingHorizontal: space.l,
                paddingVertical: space.m,
                borderRadius: radius.l,
                borderBottomRightRadius: mine ? radius.s : radius.l,
                borderBottomLeftRadius: mine ? radius.l : radius.s,
                backgroundColor: mine ? theme.accent : theme.fill,
              }}
            >
              <Text color={mine ? 'onAccent' : 'ink'} selectable>
                {item.body}
              </Text>
            </View>
          );
          return (
            <View style={[column, { gap: space.xs }]}>
              {newDay ? (
                <Text
                  kind="detail"
                  color="muted"
                  style={{ textAlign: 'center', paddingVertical: space.s }}
                >
                  {dayWords(item.sent_at)}
                </Text>
              ) : null}
              {failed ? (
                <Tap
                  label={`Not sent: ${item.body}. Try again`}
                  onPress={() => {
                    const { id, body, sender_id, sent_at, flag } = item;
                    void send({ id, body, sender_id, sent_at, flag });
                  }}
                >
                  {bubble}
                </Tap>
              ) : mine || pending ? (
                bubble
              ) : (
                <Tap
                  label={`${name}, ${clock(item.sent_at)}: ${item.body}`}
                  hint="Shows a way to report it"
                  onPress={() => setPicked(picked === item.id ? undefined : item.id)}
                  style={{ maxWidth: '100%' }}
                >
                  {bubble}
                </Tap>
              )}
              {picked === item.id ? (
                <Button
                  small
                  kind="secondary"
                  icon={Flag}
                  label="Report this message"
                  onPress={() =>
                    router.push({
                      pathname: '/report',
                      params: { about: 'message', name, item: item.id },
                    })
                  }
                />
              ) : null}
              {item.flag ? (
                <Note
                  icon={ShieldAlert}
                  text={
                    item.flag === 'contact'
                      ? 'We took out a phone number or email. Keep talking here, so there’s a record if something goes wrong.'
                      : 'Keep payment in the app. If money changes hands outside it, we can’t refund it or step in.'
                  }
                />
              ) : null}
              {under ? (
                <Text
                  kind="detail"
                  color={failed || refused ? 'danger' : 'muted'}
                  announce={failed || refused ? under : undefined}
                  style={{ textAlign: mine ? 'right' : 'left' }}
                >
                  {under}
                </Text>
              ) : null}
            </View>
          );
        }}
      />
      <View
        style={{
          borderTopWidth: 1,
          borderColor: theme.line,
          backgroundColor: theme.raised,
          paddingHorizontal: space.l,
          paddingTop: space.s,
          paddingBottom: Math.max(space.s, bottom),
        }}
      >
        <View style={[column, { flexDirection: 'row', alignItems: 'flex-end', gap: space.s }]}>
          <TextInput
            accessibilityLabel={`Message to ${name}`}
            value={text}
            onChangeText={(next) => change({ text: next })}
            placeholder={`Message ${name}`}
            placeholderTextColor={theme.muted}
            multiline
            maxLength={2000}
            style={[
              {
                flex: 1,
                minHeight: 48,
                maxHeight: 140,
                borderRadius: radius.l,
                paddingHorizontal: space.l,
                paddingVertical: space.m,
                fontFamily: 'Figtree_500Medium',
                fontSize: process.env.EXPO_OS === 'web' ? 17 * scale : 17,
                color: theme.ink,
                backgroundColor: theme.fill,
              },
            ]}
          />
          <IconButton
            icon={SendHorizontal}
            label="Send"
            filled
            disabled={text.trim().length === 0}
            onPress={submit}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
