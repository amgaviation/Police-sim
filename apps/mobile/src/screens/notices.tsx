import { iconSize, space } from '@illdoit/shared';
import Bell from 'lucide-react-native/icons/bell';
import { useEffect, useState } from 'react';
import { AppState, Linking, Switch, View } from 'react-native';
import { rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { standing, turnOn, type Standing } from '@/lib/notify';
import { Button } from '@/ui/controls';
import { Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Page, PageTitle } from './form';

/** Whether this phone shows our notifications. Checked again on the way back from its settings. */
export function useStanding() {
  const [now, setNow] = useState<Standing>();
  useEffect(() => {
    const look = () => void standing().then(setNow, () => undefined);
    look();
    const front = AppState.addEventListener('change', (state) => state === 'active' && look());
    return () => front.remove();
  }, []);
  return [now, setNow] as const;
}

/** Offers notifications at the moment they would help, and never again once someone has answered. */
export function OfferNotices({ why }: { why: string }) {
  const theme = useTheme();
  const [now, setNow] = useStanding();
  if (now !== 'new') return null;
  return (
    <View
      style={{
        gap: space.m,
        padding: space.l,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: theme.line,
        backgroundColor: theme.raised,
      }}
    >
      <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
        <Bell size={iconSize.control} color={theme.accent} />
        <Text style={{ flex: 1 }}>{why}</Text>
      </View>
      <Button
        small
        kind="secondary"
        label="Turn on notifications"
        onPress={() => void turnOn().then(setNow)}
      />
    </View>
  );
}

interface Choices {
  jobs: boolean;
  messages: boolean;
  nearby: boolean;
}
const topics: [keyof Choices, string, string][] = [
  ['jobs', 'Your jobs', 'Offers, bookings, someone on the way, and problems to sort out'],
  ['messages', 'Messages', 'Someone wrote to you. We never show what they said'],
  [
    'nearby',
    'New jobs near you',
    'For people who work. Not at night, unless someone needs help now',
  ],
];

export function NoticesScreen() {
  const theme = useTheme();
  const { me, pass } = useGate();
  const [now, setNow] = useStanding();
  const { act, problem } = useAct();
  const saved = useLoad(me && `choices:${me}`, async () => {
    const [found] = await rows(backend.from('notice_prefs').select('jobs, messages, nearby'));
    return found ?? { jobs: true, messages: true, nearby: true };
  });
  // Shown at once. The server hears about it right after.
  const [chosen, setChosen] = useState<Choices>();
  const choices = chosen ?? saved.data;
  if (!me) {
    return (
      <Page>
        <Message
          title="Sign in first"
          detail="Notifications are about your own jobs."
          action={{ label: 'Sign in or join', onPress: () => pass() }}
        />
      </Page>
    );
  }
  const set = (topic: keyof Choices, on: boolean) => {
    if (!choices) return;
    const next = { ...choices, [topic]: on };
    setChosen(next);
    void act(topic, () => rows(backend.from('notice_prefs').upsert(next).select('jobs'))).then(
      (ok) => {
        if (!ok) setChosen(choices);
      },
    );
  };
  return (
    <Page>
      <PageTitle title="Notifications" />
      {now === 'new' ? (
        <Section title="They’re off on this phone">
          <Text color="muted">
            We’ll email you about the important things until you turn them on.
          </Text>
          <Button label="Turn them on" onPress={() => void turnOn().then(setNow)} />
        </Section>
      ) : now === 'off' ? (
        <Section title="They’re off on this phone">
          <Text color="muted">
            Your phone’s settings decide that. Until they’re on, we email you about the important
            things.
          </Text>
          <Button label="Open settings" onPress={() => void Linking.openSettings()} />
        </Section>
      ) : now === 'none' ? (
        <Text color="muted">
          Notifications come with the phone app. We email you about the important things either way.
        </Text>
      ) : null}
      <Section title="What to hear about">
        {problem ? (
          <Text kind="detail" color="danger" announce={problem}>
            {problem}
          </Text>
        ) : null}
        {choices ? (
          topics.map(([topic, title, detail]) => (
            <View
              key={topic}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.m,
                minHeight: 56,
                paddingVertical: space.s,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text kind="strong">{title}</Text>
                <Text kind="detail" color="muted">
                  {detail}
                </Text>
              </View>
              <Switch
                accessibilityLabel={`${title}. ${detail}`}
                value={choices[topic]}
                onValueChange={(on) => set(topic, on)}
                trackColor={{ true: theme.accent, false: theme.edge }}
                thumbColor={theme.dark ? theme.ink : theme.raised}
                {...(process.env.EXPO_OS === 'web'
                  ? { activeThumbColor: theme.dark ? theme.ink : theme.raised }
                  : {})}
              />
            </View>
          ))
        ) : saved.problem ? (
          <Message
            title="We can’t load your choices"
            detail={saved.problem}
            action={{ label: 'Try again', onPress: saved.again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading your choices" />
        )}
        <Text kind="detail" color="muted">
          Turn one off and it still shows in your inbox, and the important things come by email.
          Codes and safety notices always reach you.
        </Text>
      </Section>
    </Page>
  );
}
