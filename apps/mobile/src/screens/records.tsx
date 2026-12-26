import { iconSize, space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import Car from 'lucide-react-native/icons/car';
import ReceiptText from 'lucide-react-native/icons/receipt-text';
import Trash2 from 'lucide-react-native/icons/trash-2';
import { useState } from 'react';
import { View } from 'react-native';
import { rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { csv, dollars } from '@/lib/csv';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { shareFile } from '@/lib/share-file';
import { addDays, at, dayOf, dayWords } from '@/lib/time';
import { useDraft } from '@/lib/saved';
import { count, usd } from '@/lib/words';
import { Button, Choice, Choices, IconButton, Stepper, TextField } from '@/ui/controls';
import { ListRow, Message, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Page, PageTitle } from './form';

const amountOf = (text: string) => {
  const clean = text.replace(/[$,\s]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
};

/** Miles driven and money spent for work. Kept for the worker alone: we never use it. */
export function RecordsScreen() {
  const theme = useTheme();
  const { me, joined, pass } = useGate();
  const year = new Date().getFullYear();
  const list = useLoad(me && `records:${me}`, () =>
    rows(
      backend
        .from('expenses')
        .select('id, on_day, kind, miles, cents, note')
        .gte('on_day', `${year - 1}-01-01`)
        .order('on_day', { ascending: false })
        .order('created_at', { ascending: false }),
    ),
  );
  const { act, busy, problem, setProblem } = useAct();
  const fresh = () => ({
    id: randomUUID(),
    /** What the last try said, when nobody knows whether it was saved. */
    tried: '',
    kind: 'miles' as 'miles' | 'expense',
    amount: '',
    note: '',
    ago: 0,
  });
  const { value, change } = useDraft('record', fresh());
  const [last, setLast] = useState<string>();
  if (!joined) {
    return (
      <Page>
        <Message
          title="Sign in to keep records"
          detail="Your miles and expenses are saved to your account."
          action={{ label: 'Sign in or join', onPress: () => pass() }}
        />
      </Page>
    );
  }
  const miles = value.kind === 'miles';
  const day = addDays(dayOf(new Date()), -value.ago);
  const amount = amountOf(value.amount);
  const add = async () => {
    if (!amount || amount > (miles ? 5000 : 100_000)) {
      setProblem(
        miles ? 'Enter the miles, such as 12 or 12.5.' : 'Enter an amount, such as 24.99.',
      );
      return;
    }
    const said = JSON.stringify([value.kind, amount, value.note.trim(), day]);
    // Changed since a try that lost its answer, so it is a new record.
    const id = value.tried && value.tried !== said ? randomUUID() : value.id;
    change({ id, tried: said });
    const done = await act('add', async () => {
      const { error } = await backend.from('expenses').insert({
        id,
        on_day: day,
        kind: value.kind,
        ...(miles ? { miles: Math.round(amount * 10) / 10 } : { cents: Math.round(amount * 100) }),
        note: value.note.trim(),
      });
      // It is already there from a try that lost its answer.
      if (error && error.code !== '23505') throw error;
    });
    if (!done) return;
    setLast(miles ? `Added ${count(amount, 'mile')}` : `Added ${usd(Math.round(amount * 100))}`);
    change({ ...fresh(), kind: value.kind });
    list.again();
  };
  const all = list.data ?? [];
  const sums = (of: number) => {
    const those = all.filter((r) => r.on_day.startsWith(String(of)));
    return {
      those,
      miles: Math.round(those.reduce((sum, r) => sum + (r.miles ?? 0), 0) * 10) / 10,
      cents: those.reduce((sum, r) => sum + (r.cents ?? 0), 0),
    };
  };
  const now = sums(year);
  const before = sums(year - 1);
  const save = (of: number, those: typeof all) =>
    void act(`save${of}`, () =>
      shareFile(
        `miles-and-expenses-${of}.csv`,
        csv([
          ['Date', 'Type', 'Miles', 'Amount', 'Note'],
          ...those.map((r) => [
            r.on_day,
            r.kind === 'miles' ? 'Miles' : 'Expense',
            r.miles,
            r.cents === null ? null : dollars(r.cents),
            r.note,
          ]),
        ]),
      ),
    );
  return (
    <Page
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : last ? (
            <Text kind="detail" color="muted" announce={last}>
              {last}
            </Text>
          ) : null}
          <Button
            label={busy === 'add' ? 'Adding' : miles ? 'Add these miles' : 'Add this expense'}
            busy={busy === 'add'}
            onPress={() => void add()}
          />
        </>
      }
    >
      <PageTitle
        title="Miles and expenses"
        detail={`This year: ${count(now.miles, 'mile')} and ${usd(now.cents)}. Only you can see this. Ask a tax preparer what you can deduct.`}
      />
      <Choices label="What to add">
        <Choice
          label="Miles"
          basis={130}
          selected={miles}
          onPress={() => change({ kind: 'miles', amount: '' })}
        />
        <Choice
          label="Expense"
          basis={130}
          selected={!miles}
          onPress={() => change({ kind: 'expense', amount: '' })}
        />
      </Choices>
      <TextField
        label={miles ? 'How many miles?' : 'How much, in dollars?'}
        hint={miles ? '12.5' : '24.99'}
        value={value.amount}
        onChange={(text) => {
          change({ amount: text });
          setProblem(undefined);
        }}
        inputMode="decimal"
        maxLength={9}
      />
      <TextField
        label="What for? (optional)"
        hint={miles ? 'Mowing on Maple Street' : 'Trash bags'}
        value={value.note}
        onChange={(note) => change({ note })}
        maxLength={200}
        autoCapitalize="sentences"
      />
      <View style={{ flexDirection: 'row' }}>
        <Stepper
          label="day"
          spread
          value={-value.ago}
          text={dayWords(at(day, 12))}
          min={-365}
          max={0}
          step={1}
          onChange={(next) => change({ ago: -next })}
        />
      </View>
      {list.problem && list.data ? <StaleNote /> : null}
      {!list.data ? (
        list.problem ? (
          <ListRow
            title="We can’t load your records"
            detail={`${list.problem} Tap to try again`}
            label="We can’t load your records. Try again"
            onPress={list.again}
          />
        ) : (
          <SkeletonRows count={3} label="Loading your records" />
        )
      ) : (
        [
          [year, now],
          [year - 1, before],
        ].map((entry) => {
          const [of, { those, ...sum }] = entry as [number, typeof now];
          if (those.length === 0) return null;
          return (
            <Section
              key={of}
              title={String(of)}
              detail={`${count(sum.miles, 'mile')} and ${usd(sum.cents)}`}
            >
              <View>
                {those.map((r) => {
                  const what = r.miles === null ? usd(r.cents ?? 0) : count(r.miles, 'mile');
                  const when = dayWords(at(r.on_day, 12));
                  const Icon = r.kind === 'miles' ? Car : ReceiptText;
                  return (
                    <View
                      key={r.id}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}
                    >
                      <View style={{ flex: 1 }}>
                        <ListRow
                          leading={<Icon size={iconSize.control} color={theme.ink} />}
                          title={what}
                          detail={r.note ? `${r.note}. ${when}` : when}
                          label={`${what}, ${r.note}, ${when}`}
                        />
                      </View>
                      <IconButton
                        icon={Trash2}
                        label={`Remove ${what} from ${when}`}
                        disabled={busy !== undefined}
                        onPress={() =>
                          void act(r.id, () =>
                            rows(backend.from('expenses').delete().eq('id', r.id).select('id')),
                          ).then(list.again)
                        }
                      />
                    </View>
                  );
                })}
              </View>
              <Button
                small
                kind="secondary"
                label={`Save ${of} as a spreadsheet`}
                busy={busy === `save${of}`}
                onPress={() => save(of, those)}
              />
            </Section>
          );
        })
      )}
    </Page>
  );
}
