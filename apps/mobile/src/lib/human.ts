/** Asks the check in ui/human.tsx for proof that a person is here. Builds without one get nothing, and the server wants nothing. */
type Ask = (answer: (token: string | null) => void) => void;
let asked: Ask | undefined;
export const answerWith = (ask: Ask | undefined) => {
  asked = ask;
};

/** What to send along when asking for a code. Throws `not_a_person` when the check was closed or failed. */
export async function proof(): Promise<{ captchaToken?: string }> {
  const ask = asked;
  if (!ask) return {};
  const token = await new Promise<string | null>((answer) => {
    ask(answer);
    // Long enough to solve one by hand. Nobody is left on a button that never comes back.
    setTimeout(() => answer(null), 180_000);
  });
  if (!token) throw new Error('not_a_person');
  return { captchaToken: token };
}
