import { iconSize, identity, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Car from 'lucide-react-native/icons/car';
import Landmark from 'lucide-react-native/icons/landmark';
import { useState } from 'react';
import { View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend, extra } from '@/lib/backend';
import { changed } from '@/lib/changes';
import { useSettings } from '@/lib/catalog';
import { csv, dollars } from '@/lib/csv';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { provePhone } from '@/lib/phone-proof';
import { shareFile } from '@/lib/share-file';
import { dayOf, monthDay, moment, monthYear } from '@/lib/time';
import { needsSignIn } from '@/lib/problems';
import { count, usd } from '@/lib/words';
import { wallet } from '@/lib/wallet';
import { Button } from '@/ui/controls';
import { ListRow, Message, More, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Page, PageTitle } from './form';
import { SignInAgain } from './sign-in-again';

export function usePayouts() {
  const { me } = useGate();
  return useLoad(me && `payouts:${me}`, async () => {
    const [status, sent] = await Promise.all([
      ask('payout_status'),
      rows(
        backend
          .from('payouts')
          .select('id, cents, state, arrives_on, at')
          .order('at', { ascending: false })
          .limit(20),
      ),
    ]);
    return { status: status[0] ?? null, sent };
  });
}
type Payouts = NonNullable<ReturnType<typeof usePayouts>['data']>;
type Bank = NonNullable<Payouts['status']>;

const span = (hours: number) =>
  hours % 24 === 0 ? count(hours / 24, 'day') : count(hours, 'hour');

/** The generated types leave out that these can be null. */
const bankOf = (status: Bank) => status.bank_last4 as string | null;
const holdOf = (status: Bank) => status.hold_until as string | null;

function bankWords(status: Bank): string {
  const bank = bankOf(status);
  if (!status.started) return 'Not set up. Needed before we can pay you';
  if (status.needs_more) return 'Our payment service needs something from you';
  if (!status.ready) return 'Being checked. This usually takes a few minutes';
  const hold = holdOf(status);
  const to = bank ? `your bank ending in ${bank}` : 'your bank';
  return hold ? `To ${to}. Payouts restart ${moment(hold)}` : `To ${to}`;
}

const columns =
  'id, job_id, kind, title, gross_cents, commission_cents, net_cents, offset_cents, refunded_cents, state, earned_at, jobs(title)';
const page = 1000;
/** Every payment since a moment, however many there are. */
async function earningsSince(from: string, to: string) {
  const ask = (at: number) =>
    rows(
      backend
        .from('earnings')
        .select(columns)
        .gte('earned_at', from)
        .lt('earned_at', to)
        .order('earned_at', { ascending: false })
        .order('id')
        .range(at, at + page - 1),
    );
  const all = await ask(0);
  for (let more = all; more.length === page; all.push(...more)) more = await ask(all.length);
  return all;
}
type Earned = Awaited<ReturnType<typeof earningsSince>>[number];
/** Old jobs are hidden without Pro, so their name may be missing. The money never is. */
const nameOf = (e: Earned) => {
  const job = (e.jobs as { title: string } | null)?.title;
  return e.kind === 'work' && e.title && e.title !== job && job
    ? `${job}: ${e.title}`
    : (job ?? e.title);
};

export function EarningsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const gate = useGate();
  const payouts = usePayouts();
  const { act, busy, problem } = useAct();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const earned = useLoad(gate.me && `earnings:${gate.me}:${year}`, () =>
    earningsSince(new Date(year, 0, 1).toISOString(), new Date(year + 1, 0, 1).toISOString()),
  );
  if (!gate.joined) {
    return (
      <Page>
        <Message
          title="Sign in to see your earnings"
          detail="Everything you make here is listed in one place."
          action={{ label: 'Sign in or join', onPress: () => gate.pass() }}
        />
      </Page>
    );
  }
  const status = payouts.data?.status;
  const failed = payouts.problem ?? earned.problem;
  if (!status || !earned.data) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load your earnings"
            detail={failed}
            action={{
              label: 'Try again',
              onPress: () => {
                payouts.again();
                earned.again();
              },
            }}
          />
        ) : (
          <SkeletonRows count={5} label="Loading your earnings" />
        )}
      </Page>
    );
  }
  const list = earned.data;
  const kept = list.reduce((sum, e) => sum + e.net_cents - e.refunded_cents, 0);
  const months = [...new Set(list.map((e) => monthYear(e.earned_at)))];
  const save = () =>
    act('save', () =>
      shareFile(
        `earnings-${year}.csv`,
        csv([
          ['Date', 'Job', 'Type', 'Customer paid', 'Our share', 'You earned', 'Taken back'],
          ...list.map((e) => [
            dayOf(new Date(e.earned_at)),
            nameOf(e),
            e.kind === 'tip' ? 'Tip' : e.kind === 'fee' ? 'Cancellation fee' : 'Work',
            dollars(e.gross_cents),
            dollars(e.commission_cents),
            dollars(e.net_cents),
            dollars(e.refunded_cents),
          ]),
        ]),
      ),
    );
  return (
    <Page>
      {failed ? <StaleNote /> : null}
      <View style={{ gap: space.xs }}>
        <Text color="muted">
          {year === thisYear ? 'You’ve made this year' : `You made in ${year}`}
        </Text>
        <Text heading kind="hero">
          {usd(kept)}
        </Text>
        {status.waiting_cents > 0 ? (
          <Text>
            {usd(status.waiting_cents)} of it{' '}
            {status.ready ? 'is still on its way to you.' : 'is waiting for your bank details.'}
          </Text>
        ) : null}
        {status.owed_cents > 0 ? (
          <Text color="danger">
            A customer was sent money back after you were paid. {usd(status.owed_cents)} comes out
            of your next jobs.
          </Text>
        ) : null}
      </View>
      <View>
        <ListRow
          leading={
            <Landmark
              size={iconSize.control}
              color={status.ready && !status.needs_more ? theme.ink : theme.accent}
            />
          }
          title="Where you’re paid"
          detail={bankWords(status)}
          label={`Where you’re paid. ${bankWords(status)}`}
          trailing={<More />}
          onPress={() => router.push('/payouts')}
        />
        <ListRow
          leading={<Car size={iconSize.control} color={theme.ink} />}
          title="Miles and expenses"
          detail="Your own record, for tax time"
          label="Miles and expenses. Your own record, for tax time"
          trailing={<More />}
          onPress={() => router.push('/records')}
        />
      </View>
      {list.length === 0 ? (
        <Text color="muted">
          {year === thisYear
            ? 'Nothing yet. Each job shows up here once the customer approves it.'
            : 'Nothing that year.'}
        </Text>
      ) : (
        months.map((month) => {
          const those = list.filter((e) => monthYear(e.earned_at) === month);
          return (
            <Section
              key={month}
              title={month}
              detail={usd(those.reduce((sum, e) => sum + e.net_cents - e.refunded_cents, 0))}
            >
              <View>
                {those.map((e) => {
                  const detail = [
                    e.kind === 'tip' ? 'Tip' : e.kind === 'fee' ? 'Cancellation fee' : null,
                    monthDay(e.earned_at),
                    e.refunded_cents > 0
                      ? `${usd(e.refunded_cents)} taken back`
                      : e.state === 'sent'
                        ? 'Sent'
                        : 'Not sent yet',
                  ]
                    .filter(Boolean)
                    .join('. ');
                  const amount = usd(e.net_cents - e.refunded_cents);
                  return (
                    <ListRow
                      key={e.id}
                      title={nameOf(e)}
                      detail={detail}
                      label={`${nameOf(e)}, ${amount}, ${detail}`}
                      trailing={<Text kind="strong">{amount}</Text>}
                      onPress={
                        (e.jobs as object | null)
                          ? () => router.push({ pathname: '/job/[id]', params: { id: e.job_id } })
                          : undefined
                      }
                    />
                  );
                })}
              </View>
            </Section>
          );
        })
      )}
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      {list.length > 0 ? (
        <Button
          small
          kind="secondary"
          label={`Save ${year} as a spreadsheet`}
          busy={busy === 'save'}
          onPress={() => void save()}
        />
      ) : null}
      <Button
        small
        kind="secondary"
        label={year === thisYear ? `See ${thisYear - 1}` : `Back to ${thisYear}`}
        onPress={() => setYear(year === thisYear ? thisYear - 1 : thisYear)}
      />
    </Page>
  );
}

export function PayoutsScreen() {
  const router = useRouter();
  const gate = useGate();
  const payouts = usePayouts();
  const settings = useSettings().data;
  const { act, busy, problem } = useAct();
  const [stale, setStale] = useState(false);
  const status = payouts.data?.status;
  if (stale) return <SignInAgain why="Changing where you’re paid needs a fresh sign-in." />;
  if (!gate.joined || !status) {
    return (
      <Page>
        {!gate.joined ? (
          <Message
            title="Sign in first"
            detail="Your bank details belong to your account."
            action={{ label: 'Sign in or join', onPress: () => gate.pass() }}
          />
        ) : payouts.problem ? (
          <Message
            title="We can’t load your payouts"
            detail={payouts.problem}
            action={{ label: 'Try again', onPress: payouts.again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading your payouts" />
        )}
      </Page>
    );
  }
  const open = () =>
    act('open', async () => {
      let link: string | null;
      // Without this, a new bank waits longer before we pay into it.
      await provePhone();
      try {
        ({ link } = await wallet<{ link: string | null }>({ do: 'open_payouts' }));
      } catch (error) {
        if (!needsSignIn(error)) throw error;
        setStale(true);
        return;
      }
      if (link) {
        await WebBrowser.openAuthSessionAsync(link, `${identity.scheme}://payouts`);
        await wallet({ do: 'check_payouts' });
      }
      changed.tell();
    });
  const done = status.ready && !status.needs_more;
  const sent = payouts.data?.sent ?? [];
  const words = {
    on_the_way: 'On the way',
    paid: 'In your bank',
    failed: 'Your bank sent it back',
  };
  return (
    <Page
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            kind={done ? 'secondary' : 'primary'}
            label={
              busy
                ? 'Opening'
                : done
                  ? 'Change your bank or details'
                  : status.started
                    ? 'Finish setting up'
                    : 'Set up payouts'
            }
            busy={Boolean(busy)}
            onPress={() => void open()}
          />
        </>
      }
    >
      <PageTitle title="Where you’re paid" detail={bankWords(status)} />
      {!status.started ? (
        <Text>
          Stripe, our payment service, asks for your legal name, date of birth, tax number, and
          bank. We never see your tax number or full bank number. At tax time they send you any 1099
          you’re due.
        </Text>
      ) : null}
      {status.started ? (
        <Text color="muted">
          If you change your bank, payouts pause for{' '}
          {span(settings?.payout_change_hold_hours ?? 72)}, or twice that if we can’t confirm this
          phone runs our real app. That way nobody else can point your money at theirs.
        </Text>
      ) : null}
      {settings ? (
        <Text color="muted">
          Money from your first {settings.new_worker_jobs} paid jobs waits{' '}
          {span(settings.new_worker_hold_hours)} after each is approved. After that it’s sent right
          away.
        </Text>
      ) : null}
      {extra.stripe ? null : (
        <Text kind="detail" color="muted">
          This is a test build. Setting up adds a made-up bank account, and no money moves.
        </Text>
      )}
      {sent.length > 0 ? (
        <Section title="Sent to your bank">
          <View>
            {sent.map((p) => {
              const state = words[p.state as keyof typeof words];
              const when = p.arrives_on ? monthDay(`${p.arrives_on}T12:00:00`) : monthDay(p.at);
              return (
                <ListRow
                  key={p.id}
                  title={usd(p.cents)}
                  detail={`${state}, ${when}`}
                  label={`${usd(p.cents)}, ${state}, ${when}`}
                />
              );
            })}
          </View>
        </Section>
      ) : null}
      <Button
        small
        kind="secondary"
        label="See your earnings"
        onPress={() => router.dismissTo('/earnings')}
      />
    </Page>
  );
}
