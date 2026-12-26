import { expect, test } from 'vitest';
import { csv, dollars } from './csv';

test('quotes what needs it and never lets text run as a formula', () => {
  expect(
    csv([
      ['a', 'b, "c"'],
      ['=1+1', dollars(-1250)],
    ]),
  ).toBe('\uFEFFa,"b, ""c"""\r\n\'=1+1,-12.5\r\n');
});
