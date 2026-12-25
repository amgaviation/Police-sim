import { factsAbout, type Facts } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ask, rows } from '@/lib/ask';
import { backend } from '@/lib/backend';
import { useAct } from '@/lib/act';
import { useLoad } from '@/lib/load';
import { useSaved } from '@/lib/saved';
import { useSession } from '@/lib/session';
import { Button, Choice, Choices, TextField } from '@/ui/controls';
import { ListRow, Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { FactFields } from './facts';
import { FormScreen, Page, PageTitle } from './form';

export interface SavedAddress {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  zip: string;
  /** Things many jobs ask about a home. */
  facts: Facts;
}
export function useAddresses() {
  const { session } = useSession();
  const me = session.state === 'member' ? session.member.id : null;
  return useLoad<SavedAddress[]>(me && `addresses:${me}`, () =>
    rows(
      backend
        .from('addresses')
        .select('id, label, line1, line2, city, state, zip, facts')
        .order('label'),
    ).then((found) => found as SavedAddress[]),
  );
}

export function AddressesScreen() {
  const router = useRouter();
  const { data, problem, again } = useAddresses();
  const open = (id?: string) =>
    router.push({ pathname: '/address', params: id === undefined ? {} : { id } });
  if (data?.length === 0) {
    return (
      <Page>
        <Message
          title="No saved places"
          detail="Save your home or anywhere else you need help, and pick it with one tap when you post."
          action={{ label: 'Add a place', onPress: () => open() }}
        />
      </Page>
    );
  }
  return (
    <Page action={data ? <Button label="Add a place" onPress={() => open()} /> : undefined}>
      <PageTitle
        title="Your places"
        detail="Workers see the exact address only after you’ve booked them."
      />
      {data ? (
        data.map((a) => (
          <ListRow
            key={a.id}
            title={a.label}
            detail={`${a.line1}, ${a.city}`}
            label={`${a.label}, ${a.line1}, ${a.city}. Change it`}
            onPress={() => open(a.id)}
          />
        ))
      ) : problem ? (
        <Message
          title="We can’t load your places"
          detail={problem}
          action={{ label: 'Try again', onPress: again }}
        />
      ) : (
        <SkeletonRows count={2} label="Loading your places" />
      )}
    </Page>
  );
}

const blank = { label: 'Home', line1: '', line2: '', city: '', state: '', zip: '' };

export function AddressScreen({ id }: { id?: string | undefined }) {
  const router = useRouter();
  const saved = useSaved();
  const { data, problem: failed, again } = useAddresses();
  const known = data?.find((a) => a.id === id);
  const [typed, setTyped] = useState<Partial<typeof blank>>({});
  const [told, setTold] = useState<Facts>();
  const facts = told ?? known?.facts ?? {};
  const { act, busy, problem, setProblem } = useAct();
  const value = {
    ...blank,
    ...(known ? { ...known, line2: known.line2 ?? '' } : { zip: saved.zip ?? '' }),
    ...typed,
  };
  const set = (key: keyof typeof blank) => (text: string) =>
    setTyped((now) => ({ ...now, [key]: text }));
  // The ZIP code says which state it is. A few reach into two, and only then is there anything to pick.
  const states = useLoad(
    /^\d{5}$/.test(value.zip) ? `states:${value.zip}` : null,
    async () => ((await ask('zip_states', { zip: value.zip })) as string[] | null) ?? [],
  );
  const options = states.data ?? [];
  const state = options.includes(value.state) ? value.state : (options[0] ?? '');
  const save = async () => {
    if (value.line1.trim().length < 3 || value.city.trim().length < 2) {
      setProblem('Add the street and the city.');
      return;
    }
    const done = await act('save', async () => {
      const [found] = ((await ask('zip_states', { zip: value.zip })) as string[] | null) ?? [];
      if (!found) throw new Error('zip_unknown');
      const row = {
        label: value.label.trim() || 'Home',
        line1: value.line1.trim(),
        line2: value.line2.trim() || null,
        city: value.city.trim(),
        state: state || found,
        zip: value.zip,
        facts,
      };
      await rows(
        id
          ? backend.from('addresses').update(row).eq('id', id).select('id')
          : backend.from('addresses').insert(row).select('id'),
      );
      if (!saved.zip) saved.setZip(value.zip);
    });
    if (done) router.back();
  };
  const remove = async () => {
    const done = await act('remove', () =>
      rows(
        backend
          .from('addresses')
          .delete()
          .eq('id', id ?? '')
          .select('id'),
      ),
    );
    if (done) router.back();
  };
  if (id && !data) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load this place"
            detail={failed}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading the address" />
        )}
      </Page>
    );
  }
  return (
    <FormScreen
      title={id ? 'Change this place' : 'Where is it?'}
      detail="Workers see the exact address only after you’ve booked them. Until then they see the city and about how far it is."
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy === 'save' ? 'Saving' : 'Save this place'}
            busy={Boolean(busy)}
            onPress={() => void save()}
          />
        </>
      }
    >
      <TextField
        label="Street address"
        value={value.line1}
        onChange={set('line1')}
        maxLength={100}
        autoComplete="address-line1"
        textContentType="streetAddressLine1"
        autoCapitalize="words"
      />
      <TextField
        label="Apartment or unit, if any"
        value={value.line2}
        onChange={set('line2')}
        maxLength={60}
        autoComplete="address-line2"
        textContentType="streetAddressLine2"
      />
      <TextField
        label="City"
        value={value.city}
        onChange={set('city')}
        maxLength={60}
        textContentType="addressCity"
        autoCapitalize="words"
      />
      <TextField
        label="ZIP code"
        value={value.zip}
        onChange={(text) => set('zip')(text.replace(/\D/g, '').slice(0, 5))}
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
            <Choice key={s} label={s} selected={s === state} onPress={() => set('state')(s)} />
          ))}
        </Choices>
      ) : null}
      <TextField
        label="What do you call it?"
        value={value.label}
        onChange={set('label')}
        maxLength={40}
        autoCapitalize="words"
      />
      <Section
        title="About this home"
        detail="Leave out what you like. What you add answers those questions when you post."
      >
        <FactFields facts={facts} fields={factsAbout('home')} onChange={setTold} />
      </Section>
      {id ? (
        <Button
          small
          kind="secondary"
          label="Delete this place"
          busy={Boolean(busy)}
          onPress={() => void remove()}
        />
      ) : null}
    </FormScreen>
  );
}
