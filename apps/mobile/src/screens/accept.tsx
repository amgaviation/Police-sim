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
import { priceWords, usd } from '@/lib/words';
import { Button } from '@/ui/controls';
import { column, Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

/** The last look before booking: who, when, and the whole price. */
export function AcceptScreen({ offer: id, job }: { offer: string; job: string }) {
  const theme = useTheme();
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { me } = useGate();
  const view = useJob(job, me);
  const settings = useSettings();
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
    const lines: [string, string][] = [
      ['When', `${moment(offer.starts_at, zone)}, about ${lengthWords(offer.minutes)}`],
      [name, priceWords(offer.price_cents, offer.hours)],
      ...(fee > 0 ? [['Service fee', usd(fee)] as [string, string]] : []),
      ['Total', usd(total)],
    ];
    body = (
      <>
        <Text heading kind="title">
          Book {name}?
        </Text>
        <View style={{ gap: space.m }}>
          {lines.map(([what, value], i) => (
            <View
              key={what}
              accessible
              accessibilityLabel={`${what}: ${value}`}
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.l }}
            >
              <Text kind={i === lines.length - 1 ? 'heading' : 'body'}>{what}</Text>
              <Text
                kind={i === lines.length - 1 ? 'heading' : 'body'}
                style={{ flexShrink: 1, textAlign: 'right' }}
              >
                {value}
              </Text>
            </View>
          ))}
        </View>
        <Text color="muted">
          They’ll get your address and any notes on how to get in. The other offers are let go.
        </Text>
        {problem ? (
          <Text kind="detail" color="danger" announce={problem}>
            {problem}
          </Text>
        ) : null}
        <Button
          label={busy ? 'Booking' : `Book for ${usd(total)} total`}
          busy={Boolean(busy)}
          onPress={() =>
            void act('book', () => ask('accept_offer', { offer: id, seen_total: total })).then(
              (ok) => ok && router.back(),
            )
          }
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
