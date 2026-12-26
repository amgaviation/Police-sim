import { AppState } from 'react-native';
import { signedOut } from './changes';
import { emptyPocket, readPocket, writePocket } from './pocket';

/** The last answer to each question, so a screen shows it at once, and still shows it where there is no signal. */
interface Answer {
  at: number;
  data: unknown;
}
const kept = new Map<string, Answer>();

/** What is worth having at someone's door with no signal. Cards, earnings, payouts, checks, and licenses stay in memory only. */
const pocketed =
  /^(member|mine|job|inbox|chat|plans|visits|notices|addresses|things|people:mine|ready|area|settings|service|categories|category|category-name|zone)(:|$)/;
/** Raise this when what a screen keeps changes shape. Anything kept another way is dropped. */
const shape = 1;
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
  writePocket(JSON.stringify({ shape, all }))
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

/** After a screen could not be drawn, what the phone remembers may be why. */
export function forget() {
  kept.clear();
  void emptyPocket().catch(() => undefined);
}
export const recall = (key: string): unknown => kept.get(key)?.data;
/** Take this before asking, and give it back with the answer. An answer for someone who has since left is dropped. */
export const whoAsks = () => person;
export function keep(key: string, data: unknown, asker = person): void {
  if (asker !== person) return;
  kept.set(key, { at: Date.now(), data });
  if (pocketed.test(key)) writing ??= setTimeout(write, 2000);
}

let opened: Promise<void> | undefined;
/** Brings back what was kept before the app was closed. Anything newer wins. */
export const openPocket = () =>
  (opened ??= readPocket().then((text) => {
    if (!text) return;
    try {
      const found = JSON.parse(text) as { shape?: number; all: [string, Answer][] };
      if (found.shape !== shape) return;
      for (const [key, answer] of found.all) {
        if (!kept.has(key) && Date.now() - answer.at < longest) kept.set(key, answer);
      }
    } catch {
      // Written by a version that kept it differently.
    }
  }));
