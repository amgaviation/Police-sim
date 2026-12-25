import { space } from '@illdoit/shared';
import Ban from 'lucide-react-native/icons/ban';
import { useState } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { changed } from '@/lib/changes';
import { Button } from '@/ui/controls';
import { Text } from '@/ui/text';

/** What blocking does, then the button that does it. */
export function ConfirmBlock({
  id,
  name,
  onDone,
  onCancel,
}: {
  id: string;
  name: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { act, busy, problem } = useAct();
  return (
    <View style={{ gap: space.s }}>
      <Text heading kind="heading" announce={`Block ${name}?`}>
        Block {name}?
      </Text>
      <Text color="muted">
        You won’t see each other or get each other’s jobs. Anything you’ve booked together that
        hasn’t started is cancelled. They aren’t told you blocked them. You can undo it under You.
      </Text>
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <Button
        small
        kind="danger"
        label={busy ? 'Blocking' : `Block ${name}`}
        busy={Boolean(busy)}
        onPress={() =>
          void act('block', () => ask('block_member', { member: id })).then((ok) => {
            if (!ok) return;
            changed.tell();
            onDone();
          })
        }
      />
      <Button small kind="secondary" label="Never mind" onPress={onCancel} />
    </View>
  );
}

export function BlockPerson(props: { id: string; name: string; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <ConfirmBlock {...props} onCancel={() => setAsking(false)} />
  ) : (
    <Button
      small
      kind="secondary"
      icon={Ban}
      label={`Block ${props.name}`}
      onPress={() => setAsking(true)}
    />
  );
}
