import 'server-only';
import { headers } from 'next/headers';

/** Tries of each internet address, on this copy of the server. It slows someone down. Auth has the real limits. */
const tries = new Map<string, { count: number; until: number }>();
export async function tooMany(most = 10, minutes = 10): Promise<boolean> {
  const from = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'none';
  const now = Date.now();
  if (tries.size > 5000) for (const [who, t] of tries) if (t.until < now) tries.delete(who);
  const before = tries.get(from);
  const mine = before && before.until > now ? before : { count: 0, until: now + minutes * 60_000 };
  mine.count++;
  tries.set(from, mine);
  return mine.count > most;
}
