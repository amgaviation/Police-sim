import { useRouter } from 'expo-router';
import { rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useGate } from '@/lib/gate';
import { people } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { Button } from '@/ui/controls';
import { Avatar } from '@/ui/person';
import { ListRow, Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { Page, PageTitle } from './form';

export function BlockedScreen() {
  const router = useRouter();
  const { me } = useGate();
  const { act, busy, problem: refused } = useAct();
  const { data, problem, again } = useLoad(me && `blocked:${me}`, async () => {
    const found = await rows(backend.from('blocks').select('blocked_id'));
    const who = await people(found.map((b) => b.blocked_id));
    return found.map((b) => ({ id: b.blocked_id, name: who[b.blocked_id]?.name ?? 'Someone' }));
  });
  if (data?.length === 0) {
    return (
      <Page>
        <Message
          title="Nobody is blocked"
          detail="Block someone from their page, a job, or a chat. You won’t see each other or get each other’s jobs."
          action={{ label: 'Go back', onPress: () => router.back() }}
        />
      </Page>
    );
  }
  const unblock = (id: string) =>
    act(id, () => rows(backend.from('blocks').delete().eq('blocked_id', id).select('blocked_id')));
  return (
    <Page>
      <PageTitle title="Blocked people" detail="You don’t see each other. They aren’t told." />
      {refused ? (
        <Text color="danger" announce={refused}>
          {refused}
        </Text>
      ) : null}
      {data ? (
        data.map((b) => (
          <ListRow
            key={b.id}
            leading={<Avatar id={b.id} name={b.name} size={48} />}
            title={b.name}
            label={b.name}
            trailing={
              <Button
                small
                kind="secondary"
                label="Unblock"
                busy={busy === b.id}
                onPress={() => void unblock(b.id).then(again)}
              />
            }
          />
        ))
      ) : problem ? (
        <Message
          title="We can’t load this list"
          detail={problem}
          action={{ label: 'Try again', onPress: again }}
        />
      ) : (
        <SkeletonRows count={3} label="Loading blocked people" />
      )}
    </Page>
  );
}
