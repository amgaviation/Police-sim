import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Circle from 'lucide-react-native/icons/circle';
import Copy from 'lucide-react-native/icons/copy';
import Trash2 from 'lucide-react-native/icons/trash-2';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useService } from '@/lib/catalog';
import { changed } from '@/lib/changes';
import type { CheckKind } from '@/lib/checks';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { provePhone } from '@/lib/phone-proof';
import { usePro } from '@/lib/pro';
import { useSaved } from '@/lib/saved';
import { useServiceSearch } from '@/lib/search';
import { clock, lengthWords, monthDay } from '@/lib/time';
import { count, pricingNames, rateWords, workDays } from '@/lib/words';
import {
  Button,
  Choice,
  Choices,
  IconButton,
  MoneyField,
  SearchField,
  Stepper,
  TextField,
} from '@/ui/controls';
import { ListRow, Message, More, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTextScale, useTheme } from '@/ui/theme';
import { FormScreen, Page, PageTitle } from './form';
import { OfferNotices } from './notices';

const needs: Record<number, string> = {
  1: 'You need a passed ID check before you can take these jobs.',
  2: 'You need a passed ID check and background check before you can take these jobs.',
  3: 'You need passed ID and background checks, and a license where your state asks for one.',
  4: 'You need passed ID and background checks before you can take these jobs.',
};

const week = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function useWork() {
  const { me } = useGate();
  return useLoad(me && `work:${me}`, async () => {
    const mine = me ?? '';
    const [profiles, area, services, live, hours, passed, licenses] = await Promise.all([
      rows(
        backend
          .from('worker_profiles')
          .select('about, state, radius_miles, accepting, status')
          .eq('user_id', mine),
      ),
      ask('my_worker_area'),
      rows(
        backend
          .from('worker_services')
          .select(
            'service_id, pricing, rate_cents, instant_book, minutes, services(name, tier, trade)',
          )
          .eq('worker_id', mine),
      ),
      ask('my_live_services'),
      rows(
        backend
          .from('worker_hours')
          .select('id, weekday, starts, ends')
          .eq('worker_id', mine)
          .order('weekday')
          .order('starts'),
      ),
      rows(
        backend
          .from('verifications')
          .select('kind, status, problem, recheck_by')
          .eq('user_id', mine),
      ),
      rows(backend.from('worker_licenses').select('status, expires_on').eq('worker_id', mine)),
    ]);
    const on = new Set(live.filter((l) => l.live).map((l) => l.service_id));
    return {
      profile: profiles[0] ?? null,
      zip: area[0]?.zip ?? null,
      services: services.map((s) => ({ ...s, live: on.has(s.service_id) })),
      hours,
      checks: Object.fromEntries(passed.map((v) => [v.kind, v])),
      licensed: licenses.some(
        (l) => l.status === 'approved' && l.expires_on >= new Date().toISOString().slice(0, 10),
      ),
    };
  });
}

function Waiting({ work }: { work: ReturnType<typeof useWork> }) {
  return (
    <Page>
      {work.problem ? (
        <Message
          title="We can’t load your work page"
          detail={work.problem}
          action={{ label: 'Try again', onPress: work.again }}
        />
      ) : (
        <SkeletonRows count={4} label="Loading your work page" />
      )}
    </Page>
  );
}

/** Everything someone sets up to take jobs, and whether they can be found yet. */
export function WorkScreen() {
  const theme = useTheme();
  const router = useRouter();
  const gate = useGate();
  const saved = useSaved();
  const work = useWork();
  const pro = usePro();
  const { act, busy, problem } = useAct();
  if (!gate.ready) {
    return (
      <Page>
        <Message
          title="Get paid to help nearby"
          detail="Pick what you’re good at, set your own prices and hours, and say yes to the jobs you want."
          action={{
            label: gate.joined ? 'Add your phone number' : 'Sign in or join',
            onPress: () => gate.pass(),
          }}
        />
      </Page>
    );
  }
  if (!work.data) return <Waiting work={work} />;
  const { profile, zip, services, hours } = work.data;
  if (!profile) {
    return (
      <Page
        action={<Button label="Set up where you work" onPress={() => router.push('/work/area')} />}
      >
        <PageTitle
          title="Get paid to help nearby"
          detail="Three things to set up: where you work, what you do, and when. You choose every job."
        />
        <Text>
          Before anyone can book you, we check your ID. Work inside homes and with pets also needs a
          background check.
        </Text>
      </Page>
    );
  }
  const live = services.filter((s) => s.live);
  const agreed = gate.worksUnder;
  const active = profile.status === 'active';
  const status =
    profile.status === 'suspended'
      ? 'Your work page is paused. Contact support for help.'
      : active && !agreed
        ? 'The worker agreement changed. Read it and agree before you take another job.'
        : active
          ? profile.accepting
            ? 'You’re on the block. People can find and book you.'
            : 'You’re taking a break. Nobody can book you on the spot.'
          : live.length > 0
            ? 'You’re ready. Go live when you want jobs.'
            : 'Not visible yet. Finish the steps below.';
  const step = (done: boolean) =>
    done ? (
      <CircleCheck size={iconSize.control} color={theme.accent} />
    ) : (
      <Circle size={iconSize.control} color={theme.muted} />
    );
  const tiers = services.map((s) => s.services.tier);
  const licensed = services.some((s) => s.services.trade);
  const checkRow = (kind: CheckKind, title: string, idle: string) => {
    const found = work.data?.checks[kind];
    const face = found?.status === 'passed' && found.recheck_by;
    const detail = face
      ? `Show it’s still you by ${monthDay(found.recheck_by ?? '')}`
      : found?.status === 'passed'
        ? 'Passed'
        : found?.status === 'review'
          ? found.problem === 'pre_adverse'
            ? 'Something needs your answer'
            : 'A person is taking a look'
          : found?.status === 'failed'
            ? 'Didn’t go through. See why'
            : found?.status === 'pending' && found.problem !== 'needs_you'
              ? 'We’re waiting to hear back'
              : found
                ? 'Started, not finished'
                : idle;
    return (
      <ListRow
        leading={step(found?.status === 'passed' && !face)}
        title={title}
        detail={detail}
        label={`${title}: ${detail}`}
        trailing={<More />}
        onPress={() => router.push({ pathname: '/check/[kind]', params: { kind } })}
      />
    );
  };
  return (
    <Page
      action={
        !agreed && (active || (live.length > 0 && profile.status === 'draft')) ? (
          <Button
            label={active ? 'Read the new agreement' : 'Read the worker agreement'}
            onPress={() => router.push('/work/agreement')}
          />
        ) : !active && live.length > 0 && profile.status === 'draft' ? (
          <Button
            label="Go live"
            busy={busy === 'live'}
            onPress={() =>
              void act('live', async () => {
                // A phone we have not seen before asks for a quick face check later.
                await provePhone();
                await ask('go_live');
              }).then((ok) => {
                if (!ok) return;
                saved.setWorking(true);
                changed.tell();
              })
            }
          />
        ) : undefined
      }
    >
      {work.problem ? <StaleNote /> : null}
      <PageTitle title="Work on the block" detail={status} />
      {problem ? (
        <Text color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <OfferNotices why="Want to hear about jobs near you the moment they’re posted?" />
      <View>
        <ListRow
          leading={step(true)}
          title="Where you work"
          detail={`Within ${count(profile.radius_miles, 'mile')} of ${zip ?? 'your ZIP code'}`}
          label={`Where you work: within ${count(profile.radius_miles, 'mile')} of ${zip ?? 'your ZIP code'}. Change it`}
          onPress={() => router.push('/work/area')}
        />
        <ListRow
          leading={step(hours.length > 0)}
          title="When you work"
          detail={
            hours.length > 0
              ? workDays(hours.map((h) => h.weekday))
              : 'Needed for people to book you on the spot'
          }
          label={`When you work: ${hours.length > 0 ? workDays(hours.map((h) => h.weekday)) : 'not set'}. Change it`}
          onPress={() => router.push('/work/hours')}
        />
        {checkRow('identity', 'ID check', 'About two minutes. Needed before anyone can book you')}
        {tiers.some((t) => t > 1)
          ? checkRow('background', 'Background check', 'Needed for work in homes and with pets')
          : null}
        {licensed ? (
          <ListRow
            leading={step(work.data.licensed)}
            title="Licenses"
            detail={
              work.data.licensed
                ? 'Confirmed'
                : 'Some of what you do can need one, depending on your state'
            }
            label="Your licenses"
            trailing={<More />}
            onPress={() => router.push('/licenses')}
          />
        ) : null}
        <ListRow
          leading={step(agreed)}
          title="Worker agreement"
          detail={agreed ? 'Agreed' : 'You work for yourself here. Read and agree'}
          label={`Worker agreement: ${agreed ? 'agreed' : 'read and agree'}`}
          trailing={<More />}
          onPress={() => router.push('/work/agreement')}
        />
      </View>
      <Section title="What you do">
        {services.length === 0 ? (
          <Text color="muted">Add the jobs you’d say yes to. You can change these anytime.</Text>
        ) : (
          <View>
            {services.map((s) => {
              const rate = rateWords(s.pricing, s.rate_cents);
              const state = s.live ? 'Ready' : 'Waiting on checks';
              return (
                <ListRow
                  key={s.service_id}
                  title={s.services.name}
                  detail={`${state}${s.instant_book ? '. Instant booking on' : ''}`}
                  label={`${s.services.name}, ${rate}, ${state}${s.instant_book ? ', instant booking on' : ''}. Change it`}
                  trailing={<Text kind="strong">{rate}</Text>}
                  onPress={() =>
                    router.push({ pathname: '/work/[service]', params: { service: s.service_id } })
                  }
                />
              );
            })}
          </View>
        )}
        <Button
          small
          kind="secondary"
          label="Add something you do"
          onPress={() => router.push('/work/add')}
        />
      </Section>
      <View>
        <ListRow
          title="What you’ve earned"
          detail="Earnings, payouts, miles, and expenses"
          label="What you’ve earned. Earnings, payouts, miles, and expenses"
          trailing={<More />}
          onPress={() => router.push('/earnings')}
        />
        <ListRow
          title={pro.data?.on ? 'Your Pro tools' : 'Go Pro'}
          detail={
            pro.data?.on
              ? 'Months, customers, and saved offers'
              : 'Keep more of every job, with tools for regulars'
          }
          label={
            pro.data?.on
              ? 'Your Pro tools. Months, customers, and saved offers'
              : 'Go Pro. Keep more of every job'
          }
          trailing={<More />}
          onPress={() => router.push('/pro')}
        />
      </View>
      {active ? (
        <>
          <Button
            small
            kind="secondary"
            label={profile.accepting ? 'Take a break' : 'Start taking bookings again'}
            busy={busy === 'pause'}
            onPress={() =>
              void act('pause', () =>
                rows(
                  backend
                    .from('worker_profiles')
                    .update({ accepting: !profile.accepting })
                    .eq('user_id', gate.me ?? '')
                    .select('accepting'),
                ),
              ).then(work.again)
            }
          />
          <Button
            small
            kind="secondary"
            label="See your page as others do"
            onPress={() => router.push({ pathname: '/worker/[id]', params: { id: gate.me ?? '' } })}
          />
        </>
      ) : null}
    </Page>
  );
}

export function WorkAreaScreen() {
  const router = useRouter();
  const { me } = useGate();
  const saved = useSaved();
  const work = useWork();
  const { act, busy, problem, setProblem } = useAct();
  const [typed, setTyped] = useState<{
    zip?: string;
    radius?: number;
    about?: string;
    state?: string;
  }>({});
  const profile = work.data?.profile;
  const zip = typed.zip ?? work.data?.zip ?? saved.zip ?? '';
  const radius = typed.radius ?? profile?.radius_miles ?? 10;
  const about = typed.about ?? profile?.about ?? '';
  const states = useLoad(
    /^\d{5}$/.test(zip) ? `states:${zip}` : null,
    async () => ((await ask('zip_states', { zip })) as string[] | null) ?? [],
  );
  if (!work.data) return <Waiting work={work} />;
  const options = states.data ?? [];
  const wanted = typed.state ?? profile?.state ?? '';
  const state = options.includes(wanted) ? wanted : options[0];
  const save = async () => {
    const done = await act('save', async () => {
      const [first] = ((await ask('zip_states', { zip })) as string[] | null) ?? [];
      const found = state ?? first;
      if (!found) throw new Error('zip_unknown');
      const row = {
        zip,
        state: found,
        radius_miles: radius,
        about: about.trim() || null,
      };
      await rows(
        profile
          ? backend
              .from('worker_profiles')
              .update(row)
              .eq('user_id', me ?? '')
              .select('state')
          : backend.from('worker_profiles').insert(row).select('state'),
      );
      changed.tell();
    });
    if (done) router.back();
  };
  return (
    <FormScreen
      title="Where do you work?"
      detail="Customers see about how far away you are. Never your ZIP code or address."
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy ? 'Saving' : 'Save'}
            busy={Boolean(busy)}
            onPress={() => void save()}
          />
        </>
      }
    >
      <TextField
        label="Your ZIP code"
        value={zip}
        onChange={(text) => {
          setTyped({ ...typed, zip: text.replace(/\D/g, '').slice(0, 5) });
          setProblem(undefined);
        }}
        problem={
          states.data?.length === 0 ? 'We don’t know that ZIP code. Check the numbers.' : undefined
        }
        inputMode="numeric"
        autoComplete="postal-code"
        textContentType="postalCode"
      />
      {options.length > 1 ? (
        <Choices label="State">
          {options.map((s) => (
            <Choice
              key={s}
              label={s}
              selected={s === state}
              onPress={() => setTyped({ ...typed, state: s })}
            />
          ))}
        </Choices>
      ) : null}
      <View style={{ gap: space.s }}>
        <Text kind="strong">How far will you go?</Text>
        <Stepper
          label="distance"
          value={radius}
          text={count(radius, 'mile')}
          min={1}
          max={100}
          step={radius >= 20 ? 5 : 1}
          onChange={(next) => setTyped({ ...typed, radius: next })}
        />
      </View>
      <TextField
        label="About you (optional)"
        hint="What you’re good at and how you work"
        value={about}
        onChange={(text) => setTyped({ ...typed, about: text })}
        lines={3}
        maxLength={600}
        autoCapitalize="sentences"
      />
    </FormScreen>
  );
}

export function WorkAddScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const search = useServiceSearch(query);
  const work = useWork();
  const have = new Set(work.data?.services.map((s) => s.service_id));
  return (
    <Page>
      <PageTitle
        title="What do you do?"
        detail="Search in your own words. Add as many as you like."
      />
      <SearchField
        label="Search for something you do"
        hint="Mow lawns"
        value={query}
        onChange={setQuery}
      />
      {search.failed ? (
        <Message
          title="Search isn’t loading"
          detail="Check your signal, then try again."
          action={{ label: 'Try again', onPress: search.retry }}
        />
      ) : search.waiting && search.services.length === 0 ? (
        <SkeletonRows count={3} label="Searching" />
      ) : (
        <View>
          {search.services.map((s) => (
            <ListRow
              key={s.id}
              title={s.name}
              detail={have.has(s.id) ? 'Added' : s.category}
              label={`${s.name}, ${have.has(s.id) ? 'added' : s.category}`}
              onPress={() =>
                router.push({ pathname: '/work/[service]', params: { service: s.id } })
              }
            />
          ))}
        </View>
      )}
      {search.notYet ? <Text>{search.notYet} isn’t offered yet.</Text> : null}
      {query.trim().length > 1 &&
      !search.waiting &&
      !search.failed &&
      search.services.length === 0 ? (
        <Text color="muted">Nothing by that name. Try a simpler word, like mowing or pipes.</Text>
      ) : null}
    </Page>
  );
}

export function WorkServiceScreen({ id }: { id: string }) {
  const router = useRouter();
  const { me } = useGate();
  const service = useService(id);
  const work = useWork();
  const { act, busy, problem, setProblem } = useAct();
  const [typed, setTyped] = useState<{
    pricing?: string;
    rate?: number | null;
    minutes?: number;
    instant?: boolean;
  }>({});
  const info = service.data;
  if (!work.data) return <Waiting work={work} />;
  if (!info) {
    return (
      <Page>
        {info === null || service.problem ? (
          <Message
            title={info === null ? 'This job isn’t offered' : 'We can’t load this job'}
            detail={service.problem ?? 'Pick something else you do.'}
            action={{ label: 'Go back', onPress: () => router.back() }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading the job" />
        )}
      </Page>
    );
  }
  const have = work.data.services.find((s) => s.service_id === id);
  const ways = info.pricing.includes('offers') ? info.pricing : [...info.pricing, 'offers'];
  const pricing = typed.pricing ?? have?.pricing ?? ways[0] ?? 'offers';
  const priced = pricing !== 'offers';
  const rate = typed.rate !== undefined ? typed.rate : (have?.rate_cents ?? null);
  const minutes = typed.minutes ?? have?.minutes ?? 60;
  const instant = priced && (typed.instant ?? have?.instant_book ?? false);
  const save = async () => {
    if (priced && rate === null) {
      setProblem('Set what you charge, or pick Open to offers.');
      return;
    }
    const row = {
      pricing,
      rate_cents: priced ? rate : null,
      minutes,
      instant_book: instant,
    };
    const done = await act('save', () =>
      rows(
        have
          ? backend
              .from('worker_services')
              .update(row)
              .eq('worker_id', me ?? '')
              .eq('service_id', id)
              .select('service_id')
          : backend
              .from('worker_services')
              .insert({ ...row, service_id: id })
              .select('service_id'),
      ),
    );
    if (done) router.dismissTo('/work');
  };
  const remove = async () => {
    const done = await act('remove', () =>
      rows(
        backend
          .from('worker_services')
          .delete()
          .eq('worker_id', me ?? '')
          .eq('service_id', id)
          .select('service_id'),
      ),
    );
    if (done) router.dismissTo('/work');
  };
  return (
    <FormScreen
      title={info.name}
      detail={have?.live ? undefined : needs[info.tier]}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy === 'save' ? 'Saving' : have ? 'Save' : 'Add it'}
            busy={Boolean(busy)}
            onPress={() => void save()}
          />
        </>
      }
    >
      <View style={{ gap: space.s }}>
        <Text kind="strong">How do you charge?</Text>
        <Choices label="How you charge">
          {ways.map((way) => (
            <Choice
              key={way}
              label={pricingNames[way] ?? way}
              basis={130}
              selected={way === pricing}
              onPress={() => setTyped({ ...typed, pricing: way })}
            />
          ))}
        </Choices>
      </View>
      {priced ? (
        <MoneyField
          label={
            pricing === 'hourly' ? 'Per hour' : pricing === 'per_visit' ? 'Per visit' : 'Your price'
          }
          value={rate}
          onChange={(next) => {
            setTyped({ ...typed, rate: next });
            setProblem(undefined);
          }}
        />
      ) : (
        <Text color="muted">You’ll name your price on each job.</Text>
      )}
      {pricing === 'hourly' ? null : (
        <View style={{ gap: space.s }}>
          <Text kind="strong">How long does it usually take?</Text>
          <Choices label="How long it takes">
            {[30, 60, 90, 120, 180, 240].map((m) => (
              <Choice
                key={m}
                label={lengthWords(m)}
                basis={92}
                selected={m === minutes}
                onPress={() => setTyped({ ...typed, minutes: m })}
              />
            ))}
          </Choices>
        </View>
      )}
      {priced ? (
        <View style={{ gap: space.s }}>
          <Text kind="strong">Can people book you without asking?</Text>
          <Choices label="Instant booking">
            <Choice
              label="Ask me first"
              basis={150}
              selected={!instant}
              onPress={() => setTyped({ ...typed, instant: false })}
            />
            <Choice
              label="Book me"
              caption="During your hours"
              basis={150}
              selected={instant}
              onPress={() => setTyped({ ...typed, instant: true })}
            />
          </Choices>
        </View>
      ) : null}
      {have ? (
        <Button
          small
          kind="secondary"
          label="Stop offering this"
          busy={busy === 'remove'}
          onPress={() => void remove()}
        />
      ) : null}
    </FormScreen>
  );
}

const hourOf = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
const timeOf = (hour: number) =>
  hour >= 24 ? '23:59' : `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 ? '30' : '00'}`;
const shown = (hour: number) =>
  hour >= 24 ? 'Midnight' : clock(new Date(2026, 0, 1, Math.floor(hour), (hour % 1) * 60));

type Hours = { id?: string; weekday: number; from: number; to: number };

export function WorkHoursScreen() {
  const router = useRouter();
  const work = useWork();
  const { act, busy, problem } = useAct();
  const [edited, setEdited] = useState<Hours[]>();
  if (!work.data) return <Waiting work={work} />;
  const before: Hours[] = work.data.hours.map((h) => ({
    id: h.id,
    weekday: h.weekday,
    from: hourOf(h.starts),
    to: h.ends.startsWith('23:59') ? 24 : hourOf(h.ends),
  }));
  const hours = edited ?? before;
  const first = hours[0] ?? { from: 9, to: 17 };
  const add = (weekday: number): Hours => ({ weekday, from: first.from, to: first.to });
  const change = (at: Hours, next: Partial<Hours>) =>
    setEdited(hours.map((h) => (h === at ? { ...h, ...next } : h)));
  const save = async () => {
    const done = await act('save', async () => {
      const table = () => backend.from('worker_hours');
      const row = (h: Hours) => ({
        weekday: h.weekday,
        starts: timeOf(h.from),
        ends: timeOf(h.to),
      });
      const gone = before.flatMap((b) => (b.id && !hours.some((h) => h.id === b.id) ? [b.id] : []));
      const fresh = hours.filter((h) => !h.id);
      const moved = hours.filter((h) =>
        before.some((b) => b.id === h.id && (b.from !== h.from || b.to !== h.to)),
      );
      if (gone.length > 0) await rows(table().delete().in('id', gone).select('id'));
      for (const h of moved) {
        await rows(
          table()
            .update(row(h))
            .eq('id', h.id ?? '')
            .select('id'),
        );
      }
      if (fresh.length > 0) await rows(table().insert(fresh.map(row)).select('id'));
    });
    if (done) router.back();
    else {
      // Part of it may have been saved. Show what the server has now.
      setEdited(undefined);
      work.again();
    }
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
            label={busy ? 'Saving' : 'Save your hours'}
            busy={Boolean(busy)}
            disabled={!edited}
            onPress={() => void save()}
          />
        </>
      }
    >
      <PageTitle
        title="When do you work?"
        detail="People can book you on the spot only inside these hours. You can still offer on any job."
      />
      {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
        const name = week[weekday] ?? '';
        const mine = hours.filter((h) => h.weekday === weekday);
        return (
          <View key={weekday} style={{ gap: space.s }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }}>
              <Text heading kind="heading" style={{ flex: 1 }}>
                {name}
              </Text>
              {mine.length > 0 ? (
                <IconButton
                  icon={Trash2}
                  label={`Don’t work ${name}s`}
                  onPress={() => setEdited(hours.filter((h) => h.weekday !== weekday))}
                />
              ) : null}
            </View>
            {mine.length === 0 ? (
              <Button
                small
                kind="secondary"
                label={`Work ${name}s`}
                onPress={() => setEdited([...hours, add(weekday)])}
              />
            ) : (
              mine.map((h, i) => (
                <View key={h.id ?? `new-${i}`} style={{ gap: space.s }}>
                  <HoursRow name="Start">
                    <Stepper
                      spread
                      label={`${name} start`}
                      value={h.from}
                      text={shown(h.from)}
                      min={0}
                      max={h.to - 0.5}
                      step={0.5}
                      onChange={(from) => change(h, { from })}
                    />
                  </HoursRow>
                  <HoursRow name="Finish">
                    <Stepper
                      spread
                      label={`${name} finish`}
                      value={h.to}
                      text={shown(h.to)}
                      min={h.from + 0.5}
                      max={24}
                      step={0.5}
                      onChange={(to) => change(h, { to })}
                    />
                  </HoursRow>
                </View>
              ))
            )}
          </View>
        );
      })}
      {hours.length > 0 && [1, 2, 3, 4, 5].some((d) => !hours.some((h) => h.weekday === d)) ? (
        <Button
          small
          kind="secondary"
          icon={Copy}
          label="Same hours Monday to Friday"
          onPress={() =>
            setEdited([
              ...hours,
              ...[1, 2, 3, 4, 5].filter((d) => !hours.some((h) => h.weekday === d)).map(add),
            ])
          }
        />
      ) : null}
      <Text kind="detail" color="muted">
        Times are on the clock where you work.
      </Text>
    </Page>
  );
}

function HoursRow({ name, children }: { name: string; children: ReactNode }) {
  const scale = useTextScale();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m }}>
      <Text color="muted" style={{ width: scale >= 1.4 ? '100%' : 52 }}>
        {name}
      </Text>
      {children}
    </View>
  );
}
