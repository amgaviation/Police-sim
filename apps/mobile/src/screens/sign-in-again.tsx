import { useRouter } from 'expo-router';
import { backend } from '@/lib/backend';
import { Button } from '@/ui/controls';
import { FormScreen } from './form';

/** For the few things a phone left unlocked on a table must not be able to do. */
export function SignInAgain({ why }: { why: string }) {
  const router = useRouter();
  return (
    <FormScreen
      title="Let’s make sure it’s you"
      detail={`${why} We’ll email you a code.`}
      action={
        <Button
          label="Sign in again"
          onPress={() => {
            void backend.auth.signOut({ scope: 'local' }).then(() => router.replace('/sign-in'));
          }}
        />
      }
    >
      {null}
    </FormScreen>
  );
}
