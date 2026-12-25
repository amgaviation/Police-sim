import { AppState } from 'react-native';
import { signedOut } from './changes';
import { emptyPocket, readPocket, writePocket } from './pocket';

/** The last answer to each question, so a screen shows it at once, and still shows it where there is no signal. */
interface Answer {
  at: number;
  data: unknown;
}
const kept = new Map<string, Answer>();

/** What is worth having at someone's door with no signal. Money, checks, and staff things stay in memory only. */
const pocketed =
  /^(member|mine|job|inbox|chat|plans|visits|notices|addresses|things|people:mine|work|ready|area|settings|service|categories|category|category-name|zone)(:|$)/;
const most = 80;
const longest = 14 * 24 * 60 * 60 * 1000;

let writing: ReturnType<typeof setTimeout> | undefined;
/** Counts sign-outs, so nothing of the last person is written after they left. */
let person = 0;
function write() {
  clearTimeout(writing);
  writing = undefined;
  const mine = person;
  const all = [...kept]
    .filter(([key]) => pocketed.test(key))
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, most);
  // Losing this costs a skeleton next time, nothing more.
  writePocket(JSON.stringify(all))
    .then(() => (mine === person ? undefined : emptyPocket()))
    .catch(() => undefined);
}
AppState.addEventListener('change', (state) => {
  if (state !== 'active' && writing) write();
});
signedOut.on(() => {
  person++;
  clearTimeout(writing);
  writing = undefined;
  kept.clear();
  void emptyPocket().catch(() => undefined);
});

export const recall = (key: string): unknown => kept.get(key)?.data;
export function keep(key: string, data: unknown): void {
  kept.set(key, { at: Date.now(), data });
  if (pocketed.test(key)) writing ??= setTimeout(write, 2000);
}

let opened: Promise<void> | undefined;
/** Brings back what was kept before the app was closed. Anything newer wins. */
export const openPocket = () =>
  (opened ??= readPocket().then((text) => {
    if (!text) return;
    try {
      for (const [key, answer] of JSON.parse(text) as [string, Answer][]) {
        if (!kept.has(key) && Date.now() - answer.at < longest) kept.set(key, answer);
      }
    } catch {
      // Written by a version that kept it differently.
    }
  }));
