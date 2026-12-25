import { iconSize, space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import ChartNoAxesColumn from 'lucide-react-native/icons/chart-no-axes-column';
import Check from 'lucide-react-native/icons/check';
import MessageSquareText from 'lucide-react-native/icons/message-square-text';
import Trash2 from 'lucide-react-native/icons/trash-2';
import UsersRound from 'lucide-react-native/icons/users-round';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useSettings } from '@/lib/catalog';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { usePro } from '@/lib/pro';
import { buyPro, managePlan, realStore, restorePro, storePrice } from '@/lib/store';
import { monthDay, monthYear } from '@/lib/time';
import { count, usd } from '@/lib/words';
import { wallet } from '@/lib/wallet';
import { Bill } from '@/ui/bill';
import { Button, IconButton, TextField } from '@/ui/controls';
import { Avatar } from '@/ui/person';
import { ListRow, Message, More, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { LegalLinks } from './agree';
import { Page, PageTitle } from './form';

const shop = process.env.EXPO_OS === 'ios' ? 'App Store' : 'Google Play';

/** Buying Pro, and what comes with it. It never changes who shows up first in search. */
export function ProScreen() {
  const theme = useTheme();
  const router = useRouter();
  const gate = useGate();
  const pro = usePro();
  const settings = useSettings().data;
  const store = useLoad(realStore && gate.me ? `store:${gate.me}` : null, () =>
    storePrice(gate.me ?? ''),
  );
  const { act, busy, problem } = useAct();
  const [nothing, setNothing] = useState(false);
  if (!gate.joined) {
    return (
      <Page>
        <Message
          title="Sign in to go Pro"
          detail="Pro belongs to your account, so it works on any phone you sign in on."
          action={{ label: 'Sign in or join', onPress: () => gate.pass() }}
        />
      </Page>
    );
  }
  if (!pro.data || !settings) {
    return (
      <Page>
        {pro.problem ? (
          <Message
            title="We can’t load Pro"
            detail={pro.problem}
            action={{ label: 'Try again', onPress: pro.again }}
          />
        ) : (
          <SkeletonRows count={4} label="Loading Pro" />
        )}
      </Page>
    );
  }
  const { on, plan } = pro.data;
  const me = gate.me ?? '';
  const wrong = problem ? (
    <Text kind="detail" color="danger" announce={problem}>
      {problem}
    </Text>
  ) : null;
  const manage = () =>
    act('manage', async () => {
      if (!realStore) {
        await wallet({ do: 'fake_pro', on: false });
        changed.tell();
        return;
      }
      const link = await managePlan(me);
      if (!link) throw new Error('provider_problem');
      await Linking.openURL(link);
    });
  if (on) {
    return (
      <Page>
        {pro.problem ? <StaleNote /> : null}
        <PageTitle
          title="You’re Pro"
          detail={
            plan
              ? `${plan.renews ? 'Renews' : 'Ends'} ${monthDay(plan.until)}. We take ${settings.commission_pro_bps / 100}% of new jobs instead of ${settings.commission_bps / 100}%.`
              : undefined
          }
        />
        <View>
          <ListRow
            leading={<ChartNoAxesColumn size={iconSize.control} color={theme.ink} />}
            title="Your months"
            detail="What you made, and how often you’re picked"
            label="Your months. What you made, and how often you’re picked"
            trailing={<More />}
            onPress={() => router.push('/pro/months')}
          />
          <ListRow
            leading={<UsersRound size={iconSize.control} color={theme.ink} />}
            title="Your customers"
            detail="Everyone you’ve finished a job for"
            label="Your customers. Everyone you’ve finished a job for"
            trailing={<More />}
            onPress={() => router.push('/pro/clients')}
          />
          <ListRow
            leading={<MessageSquareText size={iconSize.control} color={theme.ink} />}
            title="Saved messages"
            detail="Reuse your best words when you make an offer"
            label="Saved messages. Reuse your best words when you make an offer"
            trailing={<More />}
            onPress={() => router.push('/pro/templates')}
          />
        </View>
        {wrong}
        {plan && !plan.renews && !realStore ? null : (
          <Button
            small
            kind="secondary"
            label={realStore ? `Change or cancel in ${shop}` : 'Cancel this test plan'}
            busy={busy === 'manage'}
            onPress={() => void manage()}
          />
        )}
      </Page>
    );
  }
  const price = realStore ? store.data : usd(settings.pro_monthly_cents);
  const kept = (bps: number) => usd(10_000 - bps);
  const buy = () =>
    act('buy', async () => {
      if (realStore) {
        if (!(await buyPro(me))) return;
        await wallet({ do: 'check_pro' });
      } else await wallet({ do: 'fake_pro', on: true });
      changed.tell();
    });
  const restore = () =>
    act('restore', async () => {
      await restorePro(me);
      await wallet({ do: 'check_pro' });
      setNothing(!(await ask('am_pro')));
      changed.tell();
    });
  const line = (text: string) => (
    <View key={text} style={{ flexDirection: 'row', gap: space.m }}>
      <Check size={iconSize.control} color={theme.accent} />
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
  return (
    <Page
      action={
        <>
          {wrong}
          {store.problem && !store.data ? (
            <Button label="Load the price again" onPress={store.again} />
          ) : (
            <Button
              label={busy === 'buy' ? 'Opening' : price ? `Go Pro for ${price} a month` : 'Go Pro'}
              busy={busy === 'buy'}
              disabled={!price}
              onPress={() => void buy()}
            />
          )}
        </>
      }
    >
      <PageTitle
        title="Keep more of every job"
        detail="Pro is for people who do this most weeks."
      />
      <Section title="On a $100 job, you keep">
        <Bill
          lines={[
            { what: 'Now', amount: kept(settings.commission_bps) },
            { what: 'With Pro', amount: kept(settings.commission_pro_bps) },
          ]}
        />
      </Section>
      <View style={{ gap: space.m }}>
        {[
          'Messages you can save and reuse in offers',
          'Your last six months: what you made, and how often you’re picked',
          'A list of everyone you’ve worked for',
          `Every job you’ve ever done, not just the last ${settings.free_history_days} days`,
        ].map(line)}
      </View>
      <Text color="muted">
        Pro doesn’t move you up in search. Customers see the same order either way. The lower share
        starts with your next booking.
      </Text>
      <Text kind="detail" color="muted">
        {realStore
          ? `Paid through ${shop}. It renews every month until you cancel, which you can do in ${shop} up to a day before.`
          : 'This is a test build. Nothing is bought and no money moves.'}
      </Text>
      {nothing ? (
        <Text announce="No plan found">We didn’t find a plan on this store account.</Text>
      ) : null}
      {realStore ? (
        <Button
          small
          kind="secondary"
          label="I already have Pro"
          busy={busy === 'restore'}
          onPress={() => void restore()}
        />
      ) : null}
      <LegalLinks show={['terms', 'privacy']} />
    </Page>
  );
}

/** Pro pages wait for their answer, or say why there is none. */
function ProPage<T>({
  title,
  detail,
  load,
  children,
}: {
  title: string;
  detail: string;
  load: { data: T | undefined; problem: string | undefined; again: () => void };
  children: (data: T) => ReactNode;
}) {
  return (
    <Page>
      {load.problem && load.data ? <StaleNote /> : null}
      <PageTitle title={title} detail={detail} />
      {load.data !== undefined ? (
        children(load.data)
      ) : load.problem ? (
        <Message
          title="We can’t load this"
          detail={load.problem}
          action={{ label: 'Try again', onPress: load.again }}
        />
      ) : (
        <SkeletonRows count={5} label={`Loading ${title.toLowerCase()}`} />
      )}
    </Page>
  );
}

export function MonthsScreen() {
  const { me } = useGate();
  const load = useLoad(me && `months:${me}`, () => ask('my_months'));
  return (
    <ProPage title="Your months" detail="After our share, tips included." load={load}>
      {(months) => (
        <Bill
          lines={[...months].reverse().map((m) => ({
            what: monthYear(`${m.month}T12:00:00`),
            amount: usd(m.net_cents),
            note: `${count(m.jobs, 'job')} done. ${m.offers > 0 ? `Picked for ${m.won} of ${count(m.offers, 'offer')}` : 'No offers sent'}`,
          }))}
          total={{
            what: 'Six months',
            amount: usd(months.reduce((sum, m) => sum + m.net_cents, 0)),
          }}
        />
      )}
    </ProPage>
  );
}

export function ClientsScreen() {
  const { me } = useGate();
  const load = useLoad(me && `clients:${me}`, () => ask('my_clients'));
  return (
    <ProPage
      title="Your customers"
      detail="People you’ve finished a job for, latest first."
      load={load}
    >
      {(clients) =>
        clients.length === 0 ? (
          <Text color="muted">Nobody yet. They’ll be here after your first finished job.</Text>
        ) : (
          <View>
            {clients.map((c) => {
              const detail = `${count(c.jobs, 'job')}. Last one ${monthDay(c.last_at)}`;
              return (
                <ListRow
                  key={c.customer_id}
                  leading={<Avatar id={c.customer_id} name={c.name} size={48} />}
                  title={c.name}
                  detail={detail}
                  label={`${c.name}, ${detail}, you made ${usd(c.net_cents)}`}
                  trailing={<Text kind="strong">{usd(c.net_cents)}</Text>}
                />
              );
            })}
          </View>
        )
      }
    </ProPage>
  );
}

export function useTemplates(on: boolean) {
  const { me } = useGate();
  return useLoad(on && me ? `templates:${me}` : null, () =>
    rows(backend.from('offer_templates').select('id, name, message').order('name')),
  );
}

export function TemplatesScreen() {
  const load = useTemplates(true);
  const { act, busy, problem, setProblem } = useAct();
  const fresh = () => ({ id: randomUUID(), name: '', message: '' });
  const [next, setNext] = useState(fresh);
  const save = async () => {
    if (!next.name.trim() || !next.message.trim()) {
      setProblem('Give it a name and a message.');
      return;
    }
    const done = await act('save', () =>
      rows(
        backend
          .from('offer_templates')
          .insert({ ...next, name: next.name.trim(), message: next.message.trim() })
          .select('id'),
      ),
    );
    if (!done) return;
    setNext(fresh());
    load.again();
  };
  return (
    <ProPage
      title="Saved messages"
      detail="Pick one when you make an offer, then change what you need to."
      load={load}
    >
      {(list) => (
        <>
          {list.map((t) => (
            <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              <View style={{ flex: 1 }} accessible>
                <Text kind="strong">{t.name}</Text>
                <Text kind="detail" color="muted">
                  {t.message}
                </Text>
              </View>
              <IconButton
                icon={Trash2}
                label={`Remove ${t.name}`}
                disabled={busy !== undefined}
                onPress={() =>
                  void act(t.id, () =>
                    rows(backend.from('offer_templates').delete().eq('id', t.id).select('id')),
                  ).then(load.again)
                }
              />
            </View>
          ))}
          <Section title="Add one">
            <TextField
              label="Name"
              hint="Mowing"
              value={next.name}
              onChange={(name) => setNext({ ...next, name })}
              maxLength={40}
              autoCapitalize="sentences"
            />
            <TextField
              label="Message"
              hint="Hi! I bring my own mower and bag the clippings."
              value={next.message}
              onChange={(message) => setNext({ ...next, message })}
              lines={3}
              maxLength={500}
              autoCapitalize="sentences"
            />
            {problem ? (
              <Text kind="detail" color="danger" announce={problem}>
                {problem}
              </Text>
            ) : null}
            <Button
              small
              label="Save this message"
              busy={busy === 'save'}
              onPress={() => void save()}
            />
          </Section>
        </>
      )}
    </ProPage>
  );
}
