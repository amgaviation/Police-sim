import { space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSettings } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import { useJob } from '@/lib/jobs';
import { lengthWords, moment } from '@/lib/time';
import { cancelWords, useCards } from '@/lib/money';
import { count, usd } from '@/lib/words';
import { Bill, type BillLine } from '@/ui/bill';
import { Button } from '@/ui/controls';
import { column, Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { PayWith } from './cards';

/** The last look before booking: who, when, and the whole price. */
export function AcceptScreen({ offer: id, job }: { offer: string; job: string }) {
  const theme = useTheme();
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { me } = useGate();
  const view = useJob(job, me);
  const settings = useSettings();
  const cards = useCards();
  const carded = cards.data?.some((c) => c.chosen);
  const { act, busy, problem } = useAct();
  const offer = view.data?.offers.find((o) => o.id === id && o.state === 'sent');
  const fee = settings.data?.customer_fee_cents;
  const failed = view.problem ?? settings.problem;
  const zone = view.data?.job?.time_zone;
  const name = offer ? (view.data?.people[offer.worker_id]?.name ?? 'them') : '';

  let body;
  if (view.data && !offer && !busy) {
    body = (
      <Message
        title="That offer isn’t open anymore"
        detail="They took it back or changed it. Check the list again."
        action={{ label: 'See the offers', onPress: () => router.back() }}
      />
    );
  } else if (!offer || fee === undefined) {
    body = failed ? (
      <Message
        title="We can’t load this offer"
        detail={failed}
        action={{
          label: 'Try again',
          onPress: () => {
            view.again();
            settings.again();
          },
        }}
      />
    ) : (
      <SkeletonRows count={3} label="Loading the offer" />
    );
  } else {
    const total = offer.price_cents + fee;
    const stages = offer.stages ?? [];
    const lines: BillLine[] = [
      ...(stages.length > 0
        ? stages.map((stage) => ({
            what: stage.title,
            amount: usd(stage.cents),
            note: `Held shortly before ${moment(stage.starts_at, zone)}`,
          }))
        : [
            {
              what: offer.hours ? `${name}, ${count(offer.hours, 'hour')}` : name,
              amount: usd(offer.price_cents),
            },
          ]),
      ...(fee > 0 ? [{ what: 'Service fee', amount: usd(fee) }] : []),
    ];
    const free = cancelWords(settings.data, offer.starts_at, zone ?? '');
    body = (
      <>
        <Text heading kind="title">
          Book {name}?
        </Text>
        <Text>
          {moment(offer.starts_at, zone)}, about {lengthWords(offer.minutes)}
        </Text>
        <Bill lines={lines} total={{ what: 'Total', amount: usd(total) }} />
        <PayWith cards={cards} />
        <Text color="muted">
          {stages.length > 0
            ? 'Each stage is charged when it’s done.'
            : 'Your card is held shortly before the start and charged when the work is done.'}
          {offer.hours ? ' If it takes fewer hours, you pay less.' : ''} {free}
        </Text>
        <Text color="muted">
          They’ll get your address and any notes on how to get in. The other offers are let go.
        </Text>
        {problem ? (
          <Text kind="detail" color="danger" announce={problem}>
            {problem}
          </Text>
        ) : null}
        <Button
          label={busy ? 'Booking' : carded ? `Book for ${usd(total)} total` : 'Add a card to book'}
          busy={Boolean(busy)}
          disabled={!cards.data}
          onPress={() => {
            if (!carded) {
              router.push('/card');
              return;
            }
            void act('book', () => ask('accept_offer', { offer: id, seen_total: total })).then(
              (ok) => ok && router.back(),
            );
          }}
        />
        <Button kind="secondary" label="Not yet" onPress={() => router.back()} />
      </>
    );
  }
  return (
    <ScrollView
      style={{ backgroundColor: theme.raised }}
      contentContainerStyle={{
        padding: space.xl,
        paddingTop: space.xxl,
        paddingBottom: space.xl + bottom,
      }}
    >
      <View style={[column, { gap: space.l }]}>{body}</View>
    </ScrollView>
  );
}
