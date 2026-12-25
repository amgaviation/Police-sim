import { factsAbout, iconSize, type Facts } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Car from 'lucide-react-native/icons/car';
import PawPrint from 'lucide-react-native/icons/paw-print';
import { useState } from 'react';
import { useAct } from '@/lib/act';
import { rows } from '@/lib/ask';
import { backend } from '@/lib/backend';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { thingWords, useThings, type Thing } from '@/lib/things';
import { Button, TextField } from '@/ui/controls';
import { ListRow, Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { FactFields } from './facts';
import { FormScreen, Page, PageTitle } from './form';

function SignInFirst({ pass }: { pass: ReturnType<typeof useGate>['pass'] }) {
  return (
    <Page>
      <Message
        title="Sign in first"
        detail="Save your vehicles and pets, and jobs about them fill themselves in."
        action={{ label: 'Sign in or join', onPress: () => pass() }}
      />
    </Page>
  );
}

/** Cars and pets someone keeps, so a post about one fills itself in. */
export function ThingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { me, pass } = useGate();
  const { data, problem, again } = useThings(me);
  if (!me) return <SignInFirst pass={pass} />;
  const add = (kind: Thing['kind']) => router.push({ pathname: '/thing', params: { kind } });
  return (
    <Page
      action={
        <>
          <Button label="Add a pet" onPress={() => add('pet')} />
          <Button kind="secondary" label="Add a vehicle" onPress={() => add('vehicle')} />
        </>
      }
    >
      <PageTitle
        title="Vehicles and pets"
        detail="Save one once, and jobs about it fill themselves in. Workers see only what you send with a job."
      />
      {data?.length === 0 ? <Text color="muted">Nothing saved yet.</Text> : null}
      {data ? (
        data.map((t) => {
          const Icon = t.kind === 'pet' ? PawPrint : Car;
          const words = thingWords({ ...t, facts: { ...t.facts, about: '' } });
          const detail = words.slice(t.name.length + 2) || 'Add more about it';
          return (
            <ListRow
              key={t.id}
              leading={<Icon size={iconSize.control} color={theme.ink} />}
              title={t.name}
              detail={detail}
              label={`${t.name}. ${detail}. Change it`}
              onPress={() =>
                router.push({ pathname: '/thing', params: { kind: t.kind, id: t.id } })
              }
            />
          );
        })
      ) : problem ? (
        <Message
          title="We can’t load these"
          detail={problem}
          action={{ label: 'Try again', onPress: again }}
        />
      ) : (
        <SkeletonRows count={2} label="Loading your vehicles and pets" />
      )}
    </Page>
  );
}

export function ThingScreen({ kind, id }: { kind: Thing['kind']; id?: string | undefined }) {
  const router = useRouter();
  const { me, pass } = useGate();
  const { data, problem: failed, again } = useThings(me);
  const known = data?.find((t) => t.id === id);
  const [name, setName] = useState<string>();
  const [facts, setFacts] = useState<Facts>();
  const { act, busy, problem, setProblem } = useAct();
  if (!me) return <SignInFirst pass={pass} />;
  if (id && !data) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load this"
            detail={failed}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading" />
        )}
      </Page>
    );
  }
  const shown = { name: name ?? known?.name ?? '', facts: facts ?? known?.facts ?? {} };
  const save = async () => {
    if (!shown.name.trim()) {
      setProblem(kind === 'pet' ? 'Give your pet’s name.' : 'Give it a name, such as Blue truck.');
      return;
    }
    const row = { name: shown.name.trim(), facts: shown.facts };
    const done = await act('save', () =>
      rows(
        id
          ? backend.from('saved_things').update(row).eq('id', id).select('id')
          : backend
              .from('saved_things')
              .insert({ ...row, kind })
              .select('id'),
      ),
    );
    if (!done) return;
    changed.tell();
    router.back();
  };
  const remove = async () => {
    const done = await act('remove', () =>
      rows(
        backend
          .from('saved_things')
          .delete()
          .eq('id', id ?? '')
          .select('id'),
      ),
    );
    if (!done) return;
    changed.tell();
    router.back();
  };
  return (
    <FormScreen
      title={known ? known.name : kind === 'pet' ? 'Who’s this?' : 'What do you drive?'}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy === 'save' ? 'Saving' : 'Save'}
            busy={Boolean(busy)}
            onPress={() => void save()}
          />
        </>
      }
    >
      <TextField
        label="Name"
        hint={kind === 'pet' ? 'Rex' : 'Blue truck'}
        value={shown.name}
        onChange={setName}
        maxLength={40}
        autoCapitalize="words"
      />
      <FactFields facts={shown.facts} fields={factsAbout(kind)} onChange={setFacts} />
      {id ? (
        <Button
          small
          kind="secondary"
          label={`Remove ${known?.name ?? 'it'}`}
          busy={Boolean(busy)}
          onPress={() => void remove()}
        />
      ) : null}
    </FormScreen>
  );
}
