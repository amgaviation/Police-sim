import { space } from '@illdoit/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { fullDay } from '@/lib/time';
import { tradeWords } from '@/lib/words';
import { Button, Choice, Choices, TextField } from '@/ui/controls';
import { ListRow, Message, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { Page, PageTitle } from './form';

const reasons: Record<string, string> = {
  not_found: 'We couldn’t find this number in the state’s records. Check it and add it again.',
  other_name: 'The state has it under another name. Add one in your own name.',
  expired: 'The state says this one has expired.',
  wrong_trade: 'This license is for different work.',
  not_active: 'The state says this one isn’t active.',
  other: 'We couldn’t confirm this one. Contact support for help.',
};

/** Number pads have no slash, so it goes in by itself. */
export const slashed = (typed: string) => {
  const digits = typed.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
};

/** Reads a date typed as 12/31/2027. Null when it isn't one, or has passed. */
export function expiryOf(typed: string): string | null {
  const [, month = '', day = '', year = ''] =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim()) ?? [];
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return date.getTime() > Date.now() ? iso : null;
}

export function LicensesScreen() {
  const { me } = useGate();
  const { act, busy, problem, setProblem } = useAct();
  const [trade, setTrade] = useState<string>();
  const [number, setNumber] = useState('');
  const [expires, setExpires] = useState('');
  const [removing, setRemoving] = useState<string>();
  const {
    data,
    problem: failed,
    again,
  } = useLoad(me && `licenses:${me}`, async () => {
    const mine = me ?? '';
    const [licenses, profile, all, theirs] = await Promise.all([
      rows(
        backend
          .from('worker_licenses')
          .select('id, trade, state, number, expires_on, status, problem')
          .eq('worker_id', mine)
          .order('expires_on', { ascending: false }),
      ),
      rows(backend.from('worker_profiles').select('state').eq('user_id', mine)),
      rows(backend.from('services').select('trade').not('trade', 'is', null)),
      rows(backend.from('worker_services').select('services(trade)').eq('worker_id', mine)),
    ]);
    const every = all.flatMap((s) => s.trade ?? []);
    const does = theirs.flatMap((s) => s.services.trade ?? []);
    return {
      licenses,
      state: profile[0]?.state ?? null,
      trades: [...new Set(does.length > 0 ? does : every)].sort(),
    };
  });
  if (!data) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load your licenses"
            detail={failed}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading your licenses" />
        )}
      </Page>
    );
  }
  const { state } = data;
  const add = async () => {
    const until = expiryOf(expires);
    const same = data.licenses.some(
      (l) => l.trade === trade && l.number === number.trim() && l.expires_on === until,
    );
    if (!trade) {
      setProblem('Pick the kind of work it’s for.');
      return;
    }
    if (number.trim().length < 2) {
      setProblem('Enter the license number as it’s written.');
      return;
    }
    if (!until) {
      setProblem('Enter the day it expires, like 12/31/2027. It has to be ahead.');
      return;
    }
    if (same) {
      setProblem('That one is already on your list. For a renewal, enter the new date.');
      return;
    }
    const done = await act('add', () =>
      rows(
        backend
          .from('worker_licenses')
          .insert({ trade, state: state ?? '', number: number.trim(), expires_on: until })
          .select('id'),
      ),
    );
    if (!done) return;
    setTrade(undefined);
    setNumber('');
    setExpires('');
    changed.tell();
    again();
  };
  const remove = (id: string) =>
    act(id, () => rows(backend.from('worker_licenses').delete().eq('id', id).select('id'))).then(
      () => {
        changed.tell();
        again();
      },
    );
  return (
    <Page>
      {failed ? <StaleNote /> : null}
      <PageTitle
        title="Your licenses"
        detail="Plumbing, electrical, and some other work needs a state license. A person looks yours up in the state’s records."
      />
      {data.licenses.map((l) => {
        const over = l.expires_on < new Date().toISOString().slice(0, 10);
        const said =
          l.status === 'pending'
            ? 'We’re checking it'
            : l.status === 'approved' && !over
              ? `Confirmed. Expires ${fullDay(`${l.expires_on}T12:00:00Z`)}`
              : over
                ? 'Expired. Add your new one'
                : (reasons[l.problem ?? 'other'] ?? '');
        return (
          <View key={l.id} style={{ gap: space.xs }}>
            <ListRow
              title={`${tradeWords(l.trade)}, ${l.state}`}
              detail={`${l.number}. ${said}`}
              label={`${tradeWords(l.trade)}, ${l.state}, number ${l.number}. ${said}`}
              trailing={
                <Button
                  small
                  kind="secondary"
                  label="Remove"
                  say={`Remove your ${tradeWords(l.trade)} license`}
                  disabled={removing === l.id}
                  onPress={() => setRemoving(l.id)}
                />
              }
            />
            {removing === l.id ? (
              <View style={{ gap: space.s }}>
                <Text announce="Remove this license?">
                  {l.status === 'approved' && !over
                    ? 'Remove it? Jobs that need this license close to you right away. For a renewal, add the new one below and keep this until it’s confirmed.'
                    : 'Remove it from your list?'}
                </Text>
                <Button
                  small
                  kind="danger"
                  label={busy === l.id ? 'Removing' : 'Remove it'}
                  busy={busy === l.id}
                  onPress={() => void remove(l.id)}
                />
                <Button
                  small
                  kind="secondary"
                  label="Keep it"
                  onPress={() => setRemoving(undefined)}
                />
              </View>
            ) : null}
          </View>
        );
      })}
      {state ? (
        <Section title="Add a license" detail={`For work in ${state}`}>
          <View style={{ gap: space.l }}>
            <Choices label="Kind of work">
              {data.trades.map((t) => (
                <Choice
                  key={t}
                  label={tradeWords(t)}
                  basis={130}
                  selected={t === trade}
                  onPress={() => {
                    setTrade(t);
                    setProblem(undefined);
                  }}
                />
              ))}
            </Choices>
            <TextField
              label="License number"
              value={number}
              onChange={setNumber}
              autoCapitalize="characters"
              maxLength={40}
            />
            <TextField
              label="Day it expires"
              hint="12/31/2027"
              value={expires}
              onChange={(text) => setExpires(slashed(text))}
              inputMode="numeric"
              maxLength={10}
            />
            {problem ? (
              <Text kind="detail" color="danger" announce={problem}>
                {problem}
              </Text>
            ) : null}
            <Button
              label={busy === 'add' ? 'Sending' : 'Send it to be checked'}
              busy={busy === 'add'}
              onPress={() => void add()}
            />
          </View>
        </Section>
      ) : (
        <Text color="muted">Set up where you work first, so we know which state to ask.</Text>
      )}
    </Page>
  );
}
