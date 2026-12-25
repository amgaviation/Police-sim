import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSaved } from '@/lib/saved';
import { Button, TextField } from '@/ui/controls';
import { FormScreen } from './form';

/** Where to look for people. Works without an account. */
export function AreaScreen() {
  const router = useRouter();
  const saved = useSaved();
  const [typed, setTyped] = useState<string>();
  const { act, busy, problem, setProblem } = useAct();
  const zip = typed ?? saved.zip ?? '';
  const save = async () => {
    if (!/^\d{5}$/.test(zip)) {
      setProblem('A ZIP code is five numbers.');
      return;
    }
    const done = await act('save', async () => {
      const states = (await ask('zip_states', { zip })) as string[] | null;
      if (!states?.length) throw new Error('zip_unknown');
      saved.setZip(zip);
    });
    if (done) router.back();
  };
  return (
    <FormScreen
      title="Where’s the work?"
      detail="We use the middle of your ZIP code to find people close by. Never your exact location."
      action={
        <Button
          label={busy ? 'Checking' : 'Look here'}
          busy={Boolean(busy)}
          onPress={() => void save()}
        />
      }
    >
      <TextField
        label="ZIP code"
        value={zip}
        onChange={(text) => setTyped(text.replace(/\D/g, '').slice(0, 5))}
        problem={problem}
        onSubmit={() => void save()}
        inputMode="numeric"
        autoComplete="postal-code"
        textContentType="postalCode"
        autoFocus
      />
    </FormScreen>
  );
}
