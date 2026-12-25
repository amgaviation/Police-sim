import { space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useService, useSettings, type FoundWorker } from '@/lib/catalog';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { usePlans, whenWords, type Plan, type WorkPlan } from '@/lib/plans';
import { dayWords, moment, monthDay, type Day } from '@/lib/time';
import { answered, count, priceWords, usd, within } from '@/lib/words';
import { Button } from '@/ui/controls';
import { Avatar, Rating, ratingWords } from '@/ui/person';
import { ListRow, Message, More, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { Page, PageTitle } from './form';

export function PlanScreen({ id }: { id: string }) {
  const router = useRouter();
  const gate = useGate();
  const { data, problem, again, fresh } = usePlans(gate.me);
  if (!gate.me) {
    return (
      <Page>
        <Message
          title="Sign in to see this"
          detail="Repeating jobs are only shown to the people involved."
          action={{ label: 'Sign in or join', onPress: () => gate.pass() }}
        />
      </Page>
    );
  }
  const mine = data?.hired.find((p) => p.id === id);
  const work = data?.work.find((p) => p.id === id);
  if (!data || (!mine && !work && !fresh)) {
    return (
      <Page>
        {problem ? (
          <Message
            title="We can’t load this"
            detail={problem}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={5} label="Loading" />
        )}
      </Page>
    );
  }
  if (mine) {
    return <CustomerPlan plan={mine} people={data.people} stale={Boolean(problem)} />;
  }
  if (work) return <WorkerPlan plan={work} stale={Boolean(problem)} />;
  return (
    <Page>
      <Message
        title="This has ended"
        detail="Visits that were already booked are still under Plans."
        action={{ label: 'See your plans', onPress: () => router.dismissTo('/plans') }}
      />
    </Page>
  );
}

const pausedWords: Record<NonNullable<Plan['paused_for']>, string> = {
  customer: 'You paused this. Nothing new is booked until you start it again.',
  declined: 'Nobody is lined up for this now. Ask someone, or let people nearby take it.',
  card: 'We couldn’t use your card. Fix that, then start it again.',
  account: 'This stopped with your account. Start it again when you’re ready.',
  place: 'Something about the address needs fixing. Check it under Your places.',
  price: 'Our service fee changed. Check the new total, then start it again.',
  service: 'We don’t offer this there anymore.',
  terms: 'Our terms changed. Read and agree to them under You, then start it again.',
  other: 'We couldn’t book the next visit. Try starting it again.',
};

function Problem({ text }: { text: string | undefined }) {
  return text ? (
    <Text kind="detail" color="danger" announce={text}>
      {text}
    </Text>
  ) : null;
}

/** A one-time post for a visit nobody could be booked for. */
const postAgain = (router: ReturnType<typeof useRouter>, plan: Plan | WorkPlan) =>
  router.push({ pathname: '/post/[service]', params: { service: plan.service_id } });

function LoadFailed({
  what,
  problem,
  again,
}: {
  what: string;
  problem: string;
  again: () => void;
}) {
  return (
    <ListRow
      title={`We can’t load ${what}`}
      detail={`${problem} Tap to try again`}
      label={`We can’t load ${what}. Try again`}
      onPress={again}
    />
  );
}

/** The days coming up, each with what can be done about it. */
function Visits({ plan, customer }: { plan: Plan | WorkPlan; customer: boolean }) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const visits = useLoad(plan.kind === 'repeat' ? `visits:${plan.id}` : null, () =>
    ask('next_visits', { plan: plan.id }),
  );
  if (plan.kind !== 'repeat') return null;
  if (!visits.data) {
    return visits.problem ? (
      <LoadFailed what="the dates" problem={visits.problem} again={visits.again} />
    ) : (
      <SkeletonRows count={3} label="Loading dates" />
    );
  }
  const change = (name: 'skip_visit' | 'unskip_visit', day: Day) =>
    void act(day, () => ask(name, { plan: plan.id, day })).then(visits.again);
  const words: Record<string, string> = {
    coming: 'Not booked yet',
    made: 'Posted',
    skipped: 'Skipped',
    missed: 'They can’t make it',
  };
  return (
    <Section title="Coming up">
      <Problem text={problem} />
      {visits.data.map((v) => {
        const when = moment(v.starts, plan.time_zone);
        const job = v.job_id as string | null;
        const said = words[v.state] ?? '';
        return (
          <View key={v.day} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <View style={{ flex: 1 }}>
              <ListRow
                title={when}
                detail={job ? 'See this visit' : said}
                label={`${when}. ${job ? 'See this visit' : said}`}
                trailing={job ? <More /> : undefined}
                onPress={
                  job
                    ? () => router.push({ pathname: '/job/[id]', params: { id: job } })
                    : undefined
                }
              />
            </View>
            {customer && v.state === 'missed' ? (
              <Button
                small
                kind="secondary"
                label="Post it"
                say={`Post the visit of ${when} for someone else`}
                onPress={() => postAgain(router, plan)}
              />
            ) : null}
            {customer && (v.state === 'coming' || v.state === 'skipped') ? (
              <Button
                small
                kind="secondary"
                label={v.state === 'coming' ? 'Skip' : 'Bring back'}
                say={`${v.state === 'coming' ? 'Skip' : 'Bring back'} ${when}`}
                busy={busy === v.day}
                onPress={() => change(v.state === 'coming' ? 'skip_visit' : 'unskip_visit', v.day)}
              />
            ) : null}
          </View>
        );
      })}
    </Section>
  );
}

const visitWords: Record<string, string> = {
  made: 'We set up a visit',
  missed: 'They couldn’t make it',
  called_off: 'Called off. Less came than forecast',
  over_limit: 'Past your limit for the month',
};
/** What the weather did so far, and what we did about it. */
function Storms({ plan }: { plan: Plan }) {
  const router = useRouter();
  const seen = useLoad(plan.kind === 'weather' ? `storms:${plan.id}` : null, () =>
    rows(
      backend
        .from('plan_visits')
        .select('id, state, estimate, job_id, at')
        .eq('plan_id', plan.id)
        .order('id', { ascending: false })
        .limit(10),
    ),
  );
  if (plan.kind !== 'weather') return null;
  if (!seen.data) {
    return seen.problem ? (
      <LoadFailed what="what happened so far" problem={seen.problem} again={seen.again} />
    ) : (
      <SkeletonRows count={1} label="Loading what happened so far" />
    );
  }
  const unit = { snow: 'in', rain: 'in', wind: 'mph', freeze: '°F' }[plan.weather];
  return (
    <Section title="So far">
      {seen.data.length === 0 ? (
        <Text color="muted">Nothing yet. We check the forecast every hour.</Text>
      ) : null}
      {seen.data.map((v, i) => {
        const said = `${visitWords[v.state] ?? ''}${v.estimate === null ? '' : `, about ${v.estimate} ${unit}`}`;
        const job = v.job_id;
        return (
          <View key={v.id} style={{ gap: space.s }}>
            <ListRow
              title={dayWords(v.at, plan.time_zone)}
              detail={said}
              label={`${dayWords(v.at, plan.time_zone)}. ${said}`}
              trailing={job ? <More /> : undefined}
              onPress={
                job ? () => router.push({ pathname: '/job/[id]', params: { id: job } }) : undefined
              }
            />
            {i === 0 && (v.state === 'missed' || v.state === 'over_limit') ? (
              <Button
                small
                kind="secondary"
                label="Post this one"
                onPress={() => postAgain(router, plan)}
              />
            ) : null}
          </View>
        );
      })}
    </Section>
  );
}

function CustomerPlan({
  plan,
  people,
  stale,
}: {
  plan: Plan;
  people: Parameters<typeof PersonLine>[0]['people'];
  stale: boolean;
}) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const settings = useSettings().data;
  const service = useService(plan.service_id);
  const [ending, setEnding] = useState(false);
  const fee = settings?.customer_fee_cents ?? plan.fee_cents;
  const total = plan.price_cents + fee;
  const done = (ok: boolean) => {
    if (ok) changed.tell();
  };
  const resume = (open_up: boolean) =>
    void act('resume', () =>
      ask('resume_plan', { plan: plan.id, seen_total: total, open_up }),
    ).then(done);
  const nobody = plan.state === 'paused' && plan.paused_for === 'declined';
  const state =
    plan.state === 'asked'
      ? 'Waiting for an answer'
      : plan.state === 'paused'
        ? 'Paused'
        : 'Running';
  return (
    <Page
      action={
        plan.state === 'paused' && plan.paused_for !== 'service' ? (
          <>
            <Problem text={problem} />
            <Button
              label={
                nobody
                  ? `Let people nearby take it for ${usd(total)}`
                  : `Start again for ${usd(total)} a visit`
              }
              busy={busy === 'resume'}
              disabled={!settings}
              onPress={() => resume(nobody)}
            />
            {plan.paused_for === 'card' ? (
              <Button
                kind="secondary"
                label="See your cards"
                onPress={() => router.push('/cards')}
              />
            ) : null}
          </>
        ) : undefined
      }
    >
      {stale ? <StaleNote /> : null}
      <View style={{ gap: space.xs }}>
        <Text kind="strong" color="accent" announce={state}>
          {state}
        </Text>
        <PageTitle title={plan.title} detail={whenWords(plan)} />
      </View>
      {plan.state === 'paused' && plan.paused_for ? (
        <Text>{pausedWords[plan.paused_for]}</Text>
      ) : null}
      {plan.state === 'paused' ? null : <Problem text={problem} />}
      <PersonLine plan={plan} people={people} />
      <Visits plan={plan} customer />
      <Storms plan={plan} />
      <Section title="Each visit">
        <Text>
          {priceWords(plan.price_cents, plan.hours)}
          {fee ? ` and a ${usd(fee)} service fee` : ''}
          {plan.kind === 'weather'
            ? `, at most ${count(plan.monthly_limit, 'time')} a month, within ${plan.finish_hours} hours ${plan.weather === 'freeze' ? 'before' : 'after it stops'}`
            : ''}
          .
        </Text>
        {answered(service.data?.questions ?? [], plan.answers).map((a) => (
          <View key={a.ask} accessible accessibilityLabel={`${a.ask}: ${a.said}`}>
            <Text kind="detail" color="muted">
              {a.ask}
            </Text>
            <Text>{a.said}</Text>
          </View>
        ))}
        {plan.details ? <Text>{plan.details}</Text> : null}
      </Section>
      {plan.state === 'on' ? (
        <Button
          small
          kind="secondary"
          label="Pause it"
          busy={busy === 'pause'}
          onPress={() => void act('pause', () => ask('pause_plan', { plan: plan.id })).then(done)}
        />
      ) : null}
      {ending ? (
        <View style={{ gap: space.s }}>
          <Text heading kind="heading" announce="End this?">
            End this?
          </Text>
          <Text color="muted">
            Nothing new is booked, and visits nobody took come down. Visits that are already booked
            stay. Cancel those one by one if you don’t need them.
          </Text>
          <Button
            small
            kind="danger"
            label="End it"
            busy={busy === 'end'}
            onPress={() =>
              void act('end', () => ask('end_plan', { plan: plan.id })).then((ok) => {
                if (!ok) return;
                changed.tell();
                router.dismissTo('/plans');
              })
            }
          />
          <Button small kind="secondary" label="Keep it" onPress={() => setEnding(false)} />
        </View>
      ) : (
        <Button small kind="secondary" label="End it" onPress={() => setEnding(true)} />
      )}
    </Page>
  );
}

/** Who does it every time, or people to ask. */
function PersonLine({
  plan,
  people,
}: {
  plan: Plan;
  people: Record<string, { user_id: string; name: string; stars: number | null; reviews: number }>;
}) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const [asking, setAsking] = useState(false);
  const regular = plan.worker_id ? people[plan.worker_id] : undefined;
  const asked = plan.asked_id ? people[plan.asked_id] : undefined;
  const near = useLoad(asking ? `doing:${plan.service_id}:${plan.zip}` : null, async () => {
    const found = (await ask('find_workers', {
      near_zip: plan.zip,
      service: plan.service_id,
    })) as FoundWorker[];
    return found;
  });
  return (
    <Section title="Who comes">
      <Problem text={problem} />
      {regular ? (
        <ListRow
          leading={<Avatar id={regular.user_id} name={regular.name} size={48} />}
          title={regular.name}
          detail={
            plan.backup ? 'Every time. Others can step in' : 'Every time, or the visit is skipped'
          }
          label={`${regular.name} comes every time. See their page`}
          trailing={<Rating stars={regular.stars} reviews={regular.reviews} />}
          onPress={() => router.push({ pathname: '/worker/[id]', params: { id: regular.user_id } })}
        />
      ) : null}
      {asked ? (
        <Text>
          You’ve asked {asked.name} to do this every time.{' '}
          {plan.state === 'asked' ? 'Nothing is booked until they agree.' : ''}
        </Text>
      ) : null}
      {!regular && !asked ? (
        <Text>
          {plan.first_come
            ? 'The first person nearby who says yes gets each visit.'
            : 'Each visit is posted, and you pick from the offers.'}
        </Text>
      ) : null}
      {asking ? (
        <>
          {(near.data ?? [])
            .filter((w) => w.worker_id !== plan.worker_id && w.worker_id !== plan.asked_id)
            .slice(0, 8)
            .map((w) => (
              <View
                key={w.worker_id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}
              >
                <View style={{ flex: 1 }}>
                  <ListRow
                    leading={<Avatar id={w.worker_id} name={w.name} size={48} />}
                    title={w.name}
                    detail={`${w.stars === null ? 'New here' : `${w.stars.toFixed(1)} stars (${w.reviews})`}, ${within(w.miles)}`}
                    label={`${w.name}, ${ratingWords(w.stars, w.reviews)}, ${within(w.miles)}. See their page`}
                    onPress={() =>
                      router.push({ pathname: '/worker/[id]', params: { id: w.worker_id } })
                    }
                  />
                </View>
                <Button
                  small
                  kind="secondary"
                  label="Ask"
                  say={`Ask ${w.name} to do this every time`}
                  busy={busy === w.worker_id}
                  onPress={() =>
                    void act(w.worker_id, () =>
                      ask('ask_for_plan', { plan: plan.id, worker: w.worker_id }),
                    ).then((ok) => {
                      if (!ok) return;
                      setAsking(false);
                      changed.tell();
                    })
                  }
                />
              </View>
            ))}
          {near.data?.length === 0 ? <Text color="muted">Nobody close does this yet.</Text> : null}
          {near.problem ? <Text color="muted">{near.problem}</Text> : null}
          {!near.data && !near.problem ? <SkeletonRows count={2} label="Loading people" /> : null}
        </>
      ) : (
        <Button
          small
          kind="secondary"
          label={regular || asked ? 'Ask someone else' : 'Ask someone to do it every time'}
          onPress={() => setAsking(true)}
        />
      )}
    </Section>
  );
}

function WorkerPlan({ plan, stale }: { plan: WorkPlan; stale: boolean }) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const settings = useSettings().data;
  const service = useService(plan.service_id);
  const [leaving, setLeaving] = useState(false);
  const answer = (agree: boolean) =>
    void act(agree ? 'yes' : 'no', () =>
      ask('answer_plan', { plan: plan.id, agree, seen_price: plan.price_cents }),
    ).then((ok) => {
      if (!ok) return;
      changed.tell();
      if (!agree) router.dismissTo('/plans');
    });
  const state = plan.mine
    ? plan.state === 'on'
      ? 'You do this every time'
      : 'Paused for now'
    : `${plan.customer_name} asked you`;
  return (
    <Page
      action={
        plan.mine ? undefined : (
          <>
            <Problem text={problem} />
            <Button
              label={`Yes, ${usd(plan.price_cents)} a visit`}
              busy={busy === 'yes'}
              onPress={() => answer(true)}
            />
            <Button
              kind="secondary"
              label="No thanks"
              busy={busy === 'no'}
              onPress={() => answer(false)}
            />
          </>
        )
      }
    >
      {stale ? <StaleNote /> : null}
      <View style={{ gap: space.xs }}>
        <Text kind="strong" color="accent" announce={state}>
          {state}
        </Text>
        <PageTitle title={plan.title} detail={whenWords(plan)} />
      </View>
      <ListRow
        leading={<Avatar id={plan.customer_id} name={plan.customer_name} size={48} />}
        title={plan.customer_name}
        detail={`${plan.city}, ${within(plan.miles)}`}
        label={`${plan.customer_name}, ${plan.city}, ${within(plan.miles)}, ${ratingWords(plan.customer_stars, plan.customer_reviews)}`}
        trailing={<Rating stars={plan.customer_stars} reviews={plan.customer_reviews} />}
      />
      <Section title="What you’d agree to">
        <Text>
          {priceWords(plan.price_cents, plan.hours)} a visit, before our{' '}
          {(settings?.commission_bps ?? 1500) / 100}% share, or{' '}
          {(settings?.commission_pro_bps ?? 800) / 100}% with Pro.{' '}
          {plan.kind === 'repeat'
            ? `Visits are booked for you ${count(settings?.plan_ahead_days ?? 7, 'day')} ahead.`
            : `We book you when the forecast calls for it, to come within ${plan.finish_hours} hours ${plan.weather === 'freeze' ? 'before' : 'after it stops'}. At most ${count(plan.monthly_limit, 'time')} a month.`}{' '}
          If you can’t make one, say so on that visit. You can stop doing this any time.
        </Text>
        <Text color="muted">You get the address with each visit.</Text>
      </Section>
      <Visits plan={plan} customer={false} />
      <Section title="The job">
        {answered(service.data?.questions ?? [], plan.answers).map((a) => (
          <View key={a.ask} accessible accessibilityLabel={`${a.ask}: ${a.said}`}>
            <Text kind="detail" color="muted">
              {a.ask}
            </Text>
            <Text>{a.said}</Text>
          </View>
        ))}
        {plan.details ? <Text>{plan.details}</Text> : null}
        {plan.kind === 'repeat' ? (
          <Text color="muted">Starts {monthDay(`${plan.first_day}T12:00:00`)}</Text>
        ) : null}
      </Section>
      {plan.mine ? (
        leaving ? (
          <View style={{ gap: space.s }}>
            <Text heading kind="heading" announce="Stop doing this?">
              Stop doing this?
            </Text>
            <Text color="muted">
              We tell {plan.customer_name}. Visits that are already booked stay yours, unless you
              cancel them one by one.
            </Text>
            <Problem text={problem} />
            <Button
              small
              kind="danger"
              label="Stop doing it"
              busy={busy === 'leave'}
              onPress={() =>
                void act('leave', () => ask('leave_plan', { plan: plan.id })).then((ok) => {
                  if (!ok) return;
                  changed.tell();
                  router.dismissTo('/plans');
                })
              }
            />
            <Button small kind="secondary" label="Keep going" onPress={() => setLeaving(false)} />
          </View>
        ) : (
          <Button
            small
            kind="secondary"
            label="I can’t keep doing this"
            onPress={() => setLeaving(true)}
          />
        )
      ) : null}
    </Page>
  );
}
