import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSession } from '@/lib/session';
import { Button } from '@/ui/controls';
import { Text } from '@/ui/text';
import { Agree, LegalLinks } from './agree';
import { FormScreen } from './form';

/** Working here means running your own business. Said plainly before the document. */
export function WorkAgreementScreen() {
  const router = useRouter();
  const { session, refresh } = useSession();
  const { act, busy, problem } = useAct();
  const [agreed, setAgreed] = useState(false);
  if (session.state !== 'member' || session.worksUnder) {
    return (
      <FormScreen
        title="You’ve agreed to this"
        detail="You can read it again anytime."
        action={<Button label="Done" onPress={() => router.back()} />}
      >
        <LegalLinks show={['worker-agreement', 'cancellation']} />
      </FormScreen>
    );
  }
  const { terms } = session;
  return (
    <FormScreen
      title="Before you work"
      detail="You’re your own boss here, not our employee."
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy ? 'Saving' : 'Agree and continue'}
            busy={Boolean(busy)}
            disabled={!agreed}
            onPress={() =>
              void act('agree', () => ask('agree', { seen: terms.work, to_work: true })).then(
                async (ok) => {
                  await refresh();
                  if (ok) router.back();
                },
              )
            }
          />
        </>
      }
    >
      <Text>You choose the jobs, set your prices, and pick your hours.</Text>
      <Text>You bring your own tools, and any license or insurance the work needs.</Text>
      <Text>We take a commission from each job. You handle your own taxes.</Text>
      <Text>You take payment for these jobs only through the app.</Text>
      <Agree
        show={['worker-agreement', 'cancellation']}
        label="I’ve read these and I agree"
        agreed={agreed}
        onChange={setAgreed}
      />
    </FormScreen>
  );
}
