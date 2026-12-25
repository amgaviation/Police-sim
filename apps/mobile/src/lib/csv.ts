type Cell = string | number | null;

const cell = (value: Cell) => {
  if (typeof value === 'number') return String(value);
  const text = value ?? '';
  // A spreadsheet runs text that starts like this as a formula. People choose job titles, so they can't be trusted.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
/** A spreadsheet file. Starts with a mark that makes Excel read accents correctly. */
export const csv = (rows: Cell[][]) =>
  `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
/** Cents as plain dollars, for a spreadsheet to add up. */
export const dollars = (cents: number) => Math.round(cents) / 100;
