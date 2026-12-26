import { expect, test } from 'vitest';
import { isSigned, sign } from './signature.ts';

const now = 1_790_000_000_000;
const at = now / 1000;
const body = '{"id":"evt_1"}';

test('accepts a message signed with the secret, among several signatures', async () => {
  const good = await sign(body, 'secret', at);
  expect(await isSigned(body, good, 'secret', now)).toBe(true);
  expect(
    await isSigned(body, `t=${at},v1=${'0'.repeat(64)},${good.split(',')[1]}`, 'secret', now),
  ).toBe(true);
});

test.each([
  ['another secret', async () => [body, await sign(body, 'other', at)] as const],
  ['a changed body', async () => [body + ' ', await sign(body, 'secret', at)] as const],
  ['an old message', async () => [body, await sign(body, 'secret', at - 301)] as const],
  ['a message from the future', async () => [body, await sign(body, 'secret', at + 301)] as const],
  [
    'a time that was changed',
    async () => [body, (await sign(body, 'secret', at)).replace(`${at}`, `${at + 1}`)] as const,
  ],
  ['an empty signature', () => Promise.resolve([body, `t=${at},v1=`] as const)],
  ['no time', async () => [body, (await sign(body, 'secret', at)).split(',')[1] ?? ''] as const],
  ['nothing', () => Promise.resolve([body, null] as const)],
])('refuses %s', async (_name, make) => {
  const [sent, header] = await make();
  expect(await isSigned(sent, header, 'secret', now)).toBe(false);
});
