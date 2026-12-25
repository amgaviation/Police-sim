import { iconSize, radius } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import CloudSnow from 'lucide-react-native/icons/cloud-snow';
import Repeat from 'lucide-react-native/icons/repeat';
import { useState } from 'react';
import { View } from 'react-native';
import { useMyJobs, type Job, type Mine } from '@/lib/jobs';
import { usePlans, whenWords, type Plan, type WorkPlan } from '@/lib/plans';
import { useSession } from '@/lib/session';
import { clock, dayOf, dayWords, monthDay, windowWords } from '@/lib/time';
import { count, stateWords, usd } from '@/lib/words';
import { Button } from '@/ui/controls';
import { Hand } from '@/ui/drawings/hand';
import { Avatar } from '@/ui/person';
import { Banner, ListRow, Message, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { EmptyTab } from './empty-tab';
import { TabPage } from './tab-page';
import { Unreachable } from './unreachable';

const over = ['completed', 'cancelled', 'expired'];
const planned = ['booked', 'en_route', 'in_progress'];

export function PlansScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useSession();
  const me = session.state === 'member' ? session.member.id : null;
  const { data, problem, again } = useMyJobs(me);
  const plans = usePlans(me);
  if (session.state === 'unreachable') return <Unreachable />;
  if (
    session.state === 'guest' ||
    (data &&
      data.jobs.length + data.sent.length === 0 &&
      plans.data &&
      plans.data.hired.length + plans.data.work.length === 0)
  ) {
    return (
      <EmptyTab
        picture={<CalendarDays size={iconSize.feature} color={theme.accent} />}
        title="Nothing on the calendar"
        detail="Jobs you post, book, or take on show up here in date order."
        action={{ label: 'Pick a job to post', onPress: () => router.push('/browse') }}
      />
    );
  }
  return (
    <TabPage title="Plans">
      {problem && data ? <StaleNote /> : null}
      {data ? (
        <>
          {plans.data ? null : plans.problem ? (
            <ListRow
              title="We can’t load your repeating jobs"
              detail={`${plans.problem} Tap to try again`}
              label="We can’t load your repeating jobs. Try again"
              onPress={plans.again}
            />
          ) : (
            <SkeletonRows count={1} label="Loading your repeating jobs" />
          )}
          {(plans.data?.work ?? [])
            .filter((p) => !p.mine)
            .map((p) => (
              <Banner
                key={p.id}
                icon={Repeat}
                title={`${p.customer_name} asks you for more than once`}
                detail={`${p.title}, ${usd(p.price_cents)} a visit`}
                onPress={() => router.push({ pathname: '/plan/[id]', params: { id: p.id } })}
              />
            ))}
          <Lists
            mine={data}
            me={me ?? ''}
            plans={[
              ...(plans.data?.hired ?? []),
              ...(plans.data?.work ?? []).filter((p) => p.mine),
            ]}
          />
        </>
      ) : problem ? (
        <Message
          title="We can’t load your plans"
          detail={problem}
          action={{ label: 'Try again', onPress: again }}
        />
      ) : (
        <SkeletonRows count={5} label="Loading your plans" />
      )}
    </TabPage>
  );
}

function Lists({ mine, me, plans }: { mine: Mine; me: string; plans: (Plan | WorkPlan)[] }) {
  const theme = useTheme();
  const router = useRouter();
  const [all, setAll] = useState(false);
  const open = (id: string) => router.push({ pathname: '/job/[id]', params: { id } });
  const needsYou = (j: Job) =>
    j.customer_id === me && (j.state === 'submitted' || (mine.offers[j.id] ?? 0) > 0);

  const row = (j: Job) => {
    const customer = j.customer_id === me;
    const other = mine.people[(customer ? j.worker_id : j.customer_id) ?? ''];
    const offers = mine.offers[j.id] ?? 0;
    const state =
      j.state === 'open' && offers > 0
        ? count(offers, 'offer')
        : stateWords(j.state, customer ? 'customer' : 'worker');
    const who = other ? (customer ? `with ${other.name}` : `for ${other.name}`) : null;
    const time = j.starts_at
      ? planned.includes(j.state)
        ? clock(j.starts_at, j.time_zone)
        : monthDay(j.starts_at, j.time_zone)
      : monthDay(j.earliest, j.time_zone);
    const detail =
      j.state === 'submitted' && other
        ? customer
          ? `${other.name} is done. Please check it`
          : `Waiting for ${other.name} to approve it`
        : [state, who].filter(Boolean).join(' ');
    return (
      <ListRow
        key={j.id}
        leading={
          other ? (
            <Avatar id={other.user_id} name={other.name} size={48} />
          ) : (
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: radius.full,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.fill,
              }}
            >
              <Hand size={iconSize.control} color={theme.ink} />
            </View>
          )
        }
        title={j.title}
        detail={detail}
        label={`${j.title}, ${detail}, ${time}`}
        trailing={<Text kind="strong">{time}</Text>}
        onPress={() => open(j.id)}
      />
    );
  };

  const now = mine.jobs.filter(needsYou);
  const coming = mine.jobs
    .filter((j) => planned.includes(j.state) && j.starts_at)
    .sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  const dayFor = (j: Job) => dayOf(new Date(j.starts_at ?? ''), j.time_zone);
  const days = [...new Set(coming.map(dayFor))].sort();
  const waiting = mine.jobs.filter(
    (j) => !needsYou(j) && !planned.includes(j.state) && !over.includes(j.state),
  );
  const past = mine.jobs
    .filter((j) => over.includes(j.state))
    .sort((a, b) => (b.starts_at ?? b.earliest).localeCompare(a.starts_at ?? a.earliest));
  return (
    <>
      {now.length > 0 ? <Section title="Needs you">{now.map(row)}</Section> : null}
      {plans.length > 0 ? (
        <Section title="Again and again">
          {plans.map((p) => {
            const said =
              p.state === 'paused'
                ? 'Paused'
                : p.state === 'asked'
                  ? 'Waiting for an answer'
                  : whenWords(p);
            const Icon = p.kind === 'weather' ? CloudSnow : Repeat;
            return (
              <ListRow
                key={p.id}
                leading={
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: radius.full,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.fill,
                    }}
                  >
                    <Icon size={iconSize.control} color={theme.ink} />
                  </View>
                }
                title={p.title}
                detail={said}
                label={`${p.title}. ${said}. ${usd(p.price_cents)} a visit`}
                trailing={<Text kind="strong">{usd(p.price_cents)}</Text>}
                onPress={() => router.push({ pathname: '/plan/[id]', params: { id: p.id } })}
              />
            );
          })}
        </Section>
      ) : null}
      {days.map((d) => {
        const those = coming.filter((j) => dayFor(j) === d);
        return (
          <Section key={d} title={dayWords(those[0]?.starts_at ?? d, those[0]?.time_zone)}>
            {those.map(row)}
          </Section>
        );
      })}
      {waiting.length > 0 ? <Section title="Waiting">{waiting.map(row)}</Section> : null}
      {mine.sent.length > 0 ? (
        <Section title="Your offers" detail="Waiting for the customer to pick.">
          {mine.sent.map((o) => (
            <ListRow
              key={o.id}
              title={o.job?.title ?? 'A job that’s gone'}
              detail={
                o.job
                  ? windowWords(o.job.earliest, o.job.latest, o.job.time_zone)
                  : 'Someone else got it'
              }
              label={`${o.job?.title ?? 'A job that’s gone'}, you offered ${usd(o.price_cents)}`}
              trailing={<Text kind="strong">{usd(o.price_cents)}</Text>}
              onPress={() => open(o.job_id)}
            />
          ))}
        </Section>
      ) : null}
      {past.length > 0 ? (
        <Section title="Past">
          {(all ? past : past.slice(0, 5)).map(row)}
          {!all && past.length > 5 ? (
            <Button
              small
              kind="secondary"
              label={`Show all ${past.length}`}
              onPress={() => setAll(true)}
            />
          ) : null}
        </Section>
      ) : null}
    </>
  );
}
