import { identity } from '@illdoit/shared';
import { Share, View } from 'react-native';
import { rows } from '@/lib/ask';
import { backend } from '@/lib/backend';
import { useGate } from '@/lib/gate';
import { useJob } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { cardWords } from '@/lib/money';
import { fullDay } from '@/lib/time';
import { usd } from '@/lib/words';
import { Bill, type BillLine } from '@/ui/bill';
import { Button } from '@/ui/controls';
import { Message, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { Page, PageTitle } from './form';

const kinds: Record<string, string> = { tip: 'Tip', fee: 'Cancellation fee' };

/** Everything this customer paid for one job, and anything sent back. */
export function ReceiptScreen({ job: id }: { job: string }) {
  const { me } = useGate();
  const view = useJob(id, me);
  const paid = useLoad(me && `receipt:${id}`, async () => {
    const [payments, parts] = await Promise.all([
      rows(
        backend
          .from('payments')
          .select(
            'id, part_id, kind, cents, fee_cents, paid_at, cards(brand, last4, wallet), refunds(id, cents, state, at)',
          )
          .eq('job_id', id)
          .eq('state', 'captured')
          .order('paid_at'),
      ),
      rows(backend.from('job_parts').select('id, title').eq('job_id', id)),
    ]);
    const titles = Object.fromEntries(parts.map((p) => [p.id, p.title]));
    return payments.map((p) => ({
      ...p,
      title: kinds[p.kind] ?? titles[p.part_id ?? ''] ?? 'Work',
    }));
  });
  const job = view.data?.job;
  const failed = view.problem ?? paid.problem;
  if (!job || !paid.data) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load this receipt"
            detail={failed}
            action={{
              label: 'Try again',
              onPress: () => {
                view.again();
                paid.again();
              },
            }}
          />
        ) : (
          <SkeletonRows count={4} label="Loading the receipt" />
        )}
      </Page>
    );
  }
  if (paid.data.length === 0) {
    return (
      <Page>
        <Message
          title="Nothing to show yet"
          detail="Your receipt is here once you’ve been charged."
        />
      </Page>
    );
  }
  const worker = view.data?.people[job.worker_id ?? '']?.name;
  const lines: BillLine[] = paid.data.flatMap((p) => [
    {
      what: p.title,
      amount: usd(p.cents - p.fee_cents),
      note: [p.paid_at ? fullDay(p.paid_at) : '', p.cards ? cardWords(p.cards) : '']
        .filter(Boolean)
        .join(', '),
    },
    ...(p.fee_cents > 0 ? [{ what: 'Service fee', amount: usd(p.fee_cents) }] : []),
    ...p.refunds.map((r) => ({
      what:
        r.state === 'failed'
          ? 'We still owe you'
          : r.state === 'by_bank'
            ? 'Returned by your bank'
            : 'Sent back to you',
      amount: `−${usd(r.cents)}`,
      note:
        r.state === 'failed'
          ? 'Your bank didn’t take it. We’re sorting it out'
          : r.state === 'by_bank'
            ? undefined
            : `${fullDay(r.at)}. Banks take 5 to 10 business days to show it`,
    })),
  ]);
  const sum = paid.data.reduce(
    (all, p) => all + p.cents - p.refunds.reduce((back, r) => back + r.cents, 0),
    0,
  );
  const total: BillLine = { what: 'Total paid', amount: usd(sum) };
  const share = () => {
    const text = [
      `${identity.name} receipt`,
      job.title,
      worker ? `Done by ${worker}` : '',
      ...[...lines, total].map((l) =>
        [l.note ? `${l.what} (${l.note})` : l.what, l.amount].join(': '),
      ),
      `Job ${job.id}`,
    ];
    void Share.share({ message: text.filter(Boolean).join('\n') }).catch(() => undefined);
  };
  return (
    <Page>
      {failed ? <StaleNote /> : null}
      <PageTitle title="Receipt" detail={worker ? `${job.title}, by ${worker}` : job.title} />
      <Bill lines={lines} total={total} />
      <View>
        <Text kind="detail" color="muted">
          Job number
        </Text>
        <Text kind="detail" selectable>
          {job.id}
        </Text>
      </View>
      {process.env.EXPO_OS === 'web' ? null : (
        <Button small kind="secondary" label="Share this receipt" onPress={share} />
      )}
    </Page>
  );
}
