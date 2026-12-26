import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';
import type { FakeStore } from './payments/fake.ts';

/** `hold` keeps the picture for a person to look at. `refuse` never stores it. */
export interface Verdict {
  verdict: 'ok' | 'hold' | 'refuse';
  why: string | null;
}
export interface Moderation {
  fake: boolean;
  /** `id` only tells the stand-in which picture it is. */
  look(jpeg: Uint8Array<ArrayBuffer>, id: string): Promise<Verdict>;
}

type Env = Readonly<Record<string, string | undefined>>;
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (value: string) =>
  hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
async function mac(
  key: ArrayBuffer | Uint8Array<ArrayBuffer>,
  value: string,
): Promise<ArrayBuffer> {
  const made = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return crypto.subtle.sign('HMAC', made, encoder.encode(value));
}

/** AWS Signature Version 4, for a request whose path needs no escaping. */
export async function signAws(
  asked: { method: string; url: string; headers: Record<string, string>; body: string },
  who: { id: string; secret: string; region: string; service: string },
  now = new Date(),
): Promise<Record<string, string>> {
  const url = new URL(asked.url);
  const time = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const day = time.slice(0, 8);
  const headers: Record<string, string> = {
    ...asked.headers,
    host: url.host,
    'x-amz-date': time,
  };
  const names = Object.keys(headers).sort();
  const signed = names.join(';');
  url.searchParams.sort();
  const request = [
    asked.method,
    url.pathname,
    url.searchParams.toString(),
    ...names.map((name) => `${name}:${headers[name]?.trim()}`),
    '',
    signed,
    await digest(asked.body),
  ].join('\n');
  const scope = `${day}/${who.region}/${who.service}/aws4_request`;
  let key: ArrayBuffer | Uint8Array<ArrayBuffer> = encoder.encode(`AWS4${who.secret}`);
  for (const step of [day, who.region, who.service, 'aws4_request']) key = await mac(key, step);
  const signature = hex(
    await mac(key, ['AWS4-HMAC-SHA256', time, scope, await digest(request)].join('\n')),
  );
  return {
    ...asked.headers,
    'x-amz-date': time,
    authorization: `AWS4-HMAC-SHA256 Credential=${who.id}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
  };
}

interface Label {
  Name?: string;
  ParentName?: string;
  Confidence?: number;
}
/** Job photos show tools, cuts, pests, and wrecked cars, so most labels only ask for a person. */
export function judgeLabels(labels: Label[]): Verdict {
  const sure = (names: string[], from: number) =>
    labels.find(
      (l) =>
        (l.Confidence ?? 0) >= from &&
        (names.includes(l.Name ?? '') || names.includes(l.ParentName ?? '')),
    );
  const explicit = sure(['Explicit'], 90);
  if (explicit) return { verdict: 'refuse', why: explicit.Name ?? 'Explicit' };
  const odd = sure(
    [
      'Explicit',
      'Non-Explicit Nudity of Intimate parts and Kissing',
      'Violence',
      'Visually Disturbing',
      'Hate Symbols',
    ],
    75,
  );
  return odd ? { verdict: 'hold', why: odd.Name ?? 'Unknown' } : { verdict: 'ok', why: null };
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 32_768) {
    text += String.fromCharCode(...bytes.subarray(at, at + 32_768));
  }
  return btoa(text);
}

export function rekognition(env: Env, send: typeof fetch = fetch): Moderation {
  const region = needed(env, 'AWS_REKOGNITION_REGION');
  const id = needed(env, 'AWS_REKOGNITION_KEY_ID');
  const secret = needed(env, 'AWS_REKOGNITION_SECRET');
  return {
    fake: false,
    async look(jpeg) {
      const asked = {
        method: 'POST',
        url: `https://rekognition.${region}.amazonaws.com/`,
        headers: {
          'content-type': 'application/x-amz-json-1.1',
          'x-amz-target': 'RekognitionService.DetectModerationLabels',
        },
        body: JSON.stringify({ Image: { Bytes: base64(jpeg) }, MinConfidence: 60 }),
      };
      const response = await send(asked.url, {
        method: 'POST',
        headers: await signAws(asked, { id, secret, region, service: 'rekognition' }),
        body: asked.body,
        signal: AbortSignal.timeout(20_000),
      });
      const body = (await response.json()) as { ModerationLabels?: Label[]; __type?: string };
      // Too small for it to judge. A person can.
      if (response.status === 400 && /InvalidImage|ImageTooLarge/.test(body.__type ?? '')) {
        return { verdict: 'hold', why: 'Could not be checked' };
      }
      if (!response.ok || !body.ModerationLabels) {
        throw new Error(`Rekognition answered ${response.status} ${body.__type ?? ''}`);
      }
      return judgeLabels(body.ModerationLabels);
    },
  };
}

export const moderation = (providers: ProviderConfig, env: Env, store: FakeStore): Moderation =>
  providers.image_moderation === 'rekognition'
    ? rekognition(env)
    : {
        fake: true,
        // Everything is fine unless a test said otherwise beforehand.
        async look(_, id) {
          const [found] = await store.list('moderation', `look_${id}`);
          return (found as unknown as Verdict | undefined) ?? { verdict: 'ok', why: null };
        },
      };
