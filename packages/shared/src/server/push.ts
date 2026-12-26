import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';

export interface Push {
  id: number;
  /** The phone's token. */
  recipient: string;
  subject: string | null;
  body: string;
  /** The screen a tap opens. */
  link: string | null;
  /** A newer one with the same name takes the place of the last. */
  replaces: string | null;
}
/** `gone` means the app was removed from that phone, so its token is forgotten. */
export type Pushed = { ticket: string | null } | { gone: true } | { problem: string };
export interface Pusher {
  /** True when nothing really leaves. */
  fake: boolean;
  /** One answer for each, in the same order. Rejects when none were sent. At most 100. */
  send(pushes: Push[]): Promise<Pushed[]>;
  /** What became of earlier ones. Those not listed are not known yet. `problems` are ours to fix. */
  receipts(tickets: string[]): Promise<{ arrived: string[]; gone: string[]; problems: string[] }>;
}
type Env = Readonly<Record<string, string | undefined>>;
interface Said {
  status: 'ok' | 'error';
  id?: string;
  details?: { error?: string };
}

// https://docs.expo.dev/push-notifications/sending-notifications/
function expo(env: Env, ask: typeof fetch): Pusher {
  const token = needed(env, 'EXPO_ACCESS_TOKEN');
  const post = async (path: string, body: unknown) => {
    const response = await ask(`https://exp.host/--/api/v2/push/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Expo answered ${response.status}`);
    return ((await response.json()) as { data: unknown }).data;
  };
  const why = (said: Said) => said.details?.error ?? 'refused';
  return {
    fake: false,
    async send(pushes) {
      const said = (await post(
        'send',
        pushes.map((p) => ({
          to: p.recipient,
          title: p.subject ?? '',
          body: p.body,
          data: { url: p.link },
          sound: 'default',
          channelId: p.link?.startsWith('/chat/') ? 'messages' : 'jobs',
          priority: 'high',
          ttl: 43_200,
          ...(p.replaces ? { collapseId: p.replaces.slice(0, 64), tag: p.replaces } : {}),
        })),
      )) as Said[];
      return pushes.map((_, i) => {
        const answer = said[i];
        if (!answer) return { problem: 'Expo left it out' };
        if (answer.status === 'ok') return { ticket: answer.id ?? null };
        return why(answer) === 'DeviceNotRegistered' ? { gone: true } : { problem: why(answer) };
      });
    },
    async receipts(tickets) {
      const said = (await post('getReceipts', { ids: tickets })) as Record<string, Said>;
      const failed = Object.entries(said).filter(([, answer]) => answer.status === 'error');
      const gone = failed.filter(([, a]) => why(a) === 'DeviceNotRegistered').map(([id]) => id);
      return {
        gone,
        arrived: Object.keys(said).filter((id) => !gone.includes(id)),
        // Bad credentials or a rate limit is ours to fix, and shows only here.
        problems: [...new Set(failed.map(([, a]) => why(a)))].filter(
          (problem) => problem !== 'DeviceNotRegistered',
        ),
      };
    },
  };
}

const fake: Pusher = {
  fake: true,
  send: (pushes) =>
    Promise.resolve(
      pushes.map((p) => (p.recipient.includes('gone') ? { gone: true } : { ticket: null })),
    ),
  receipts: (tickets) => Promise.resolve({ arrived: tickets, gone: [], problems: [] }),
};

export const pusher = (providers: ProviderConfig, env: Env, ask: typeof fetch = fetch): Pusher =>
  providers.push === 'expo' ? expo(env, ask) : fake;
