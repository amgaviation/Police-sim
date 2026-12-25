/** Counts the store texts against Apple's and Google's limits. pnpm check:store */
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../store/listing.md', import.meta.url), 'utf8');
let bad = false;
for (const [, title = '', most = '', unit, body = ''] of text.matchAll(
  /^## (.+?) \((\d+)( bytes)?\)\n+([\s\S]*?)(?=\n## )/gm,
)) {
  const said = body.trim();
  const size = unit ? Buffer.byteLength(said) : Array.from(said).length;
  const over = size > Number(most);
  bad ||= over;
  console.log(`${over ? 'FAIL' : 'ok  '} ${title}: ${size} of ${most}`);
}
if (bad) process.exit(1);
