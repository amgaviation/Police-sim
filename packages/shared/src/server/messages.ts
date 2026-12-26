import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';

export interface Message {
  id: number;
  recipient: string;
  subject: string | null;
  body: string;
}
/** Sends one kind of message. Errors never include the recipient or the text. */
export interface Messenger {
  /** Rejects when the keys do not work. */
  check(): Promise<void>;
  send(message: Message): Promise<void>;
  /** True when nothing really leaves, so the text must stay readable. */
  fake: boolean;
}
type Env = Readonly<Record<string, string | undefined>>;
type Fetch = typeof fetch;

const fake: Messenger = {
  check: () => Promise.resolve(),
  send: () => Promise.resolve(),
  fake: true,
};

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Our emails are short paragraphs. A paragraph that is only a code is shown large. */
export function asHtml(body: string): string {
  const paragraphs = body.split('\n\n').map((text) => {
    const code = /^\d{6}$/.test(text);
    return `<p style="${code ? 'font-size:32px;font-weight:700;letter-spacing:4px' : 'font-size:16px;line-height:24px'}">${escape(text)}</p>`;
  });
  return `<!doctype html><html lang="en"><body style="font-family:system-ui,sans-serif;color:#10282a;max-width:32em;margin:2em auto;padding:0 1em">${paragraphs.join('')}</body></html>`;
}

async function request(service: string, send: Fetch, url: string, init: RequestInit) {
  let response: Response;
  try {
    response = await send(url, { ...init, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new Error(`${service} did not answer`);
  }
  if (!response.ok) throw new Error(`${service} answered ${response.status}`);
}

function twilio(env: Env, send: Fetch): Messenger {
  const account = needed(env, 'TWILIO_ACCOUNT_SID');
  const service = needed(env, 'TWILIO_MESSAGING_SERVICE_SID');
  const key = `${needed(env, 'TWILIO_API_KEY_SID')}:${needed(env, 'TWILIO_API_KEY_SECRET')}`;
  const headers = { authorization: `Basic ${btoa(key)}` };
  const messages = `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`;
  return {
    fake: false,
    check: () => request('Twilio', send, `${messages}?PageSize=1`, { headers }),
    send: ({ recipient, body }) =>
      request('Twilio', send, messages, {
        method: 'POST',
        headers,
        body: new URLSearchParams({
          To: recipient,
          MessagingServiceSid: service,
          Body: body,
          ValidityPeriod: '600',
        }),
      }),
  };
}

function resend(env: Env, send: Fetch): Messenger {
  const from = needed(env, 'EMAIL_FROM');
  const headers = {
    authorization: `Bearer ${needed(env, 'RESEND_API_KEY')}`,
    'content-type': 'application/json',
  };
  return {
    fake: false,
    // A key limited to sending cannot list anything, so an empty message is the check:
    // a working key is told the message is incomplete, a bad one is refused.
    check: async () => {
      const url = 'https://api.resend.com/emails';
      const { status } = await send(url, { method: 'POST', headers, body: '{}' });
      if (status !== 422 && status !== 400) throw new Error(`Resend answered ${status}`);
    },
    send: ({ id, recipient, subject, body }) =>
      request('Resend', send, 'https://api.resend.com/emails', {
        method: 'POST',
        headers: { ...headers, 'idempotency-key': `outbox-${id}` },
        body: JSON.stringify({
          from,
          to: [recipient],
          subject: subject ?? '',
          text: body,
          html: asHtml(body),
        }),
      }),
  };
}

export function messengers(
  providers: ProviderConfig,
  env: Env,
  send: Fetch = fetch,
): Record<'sms' | 'email', Messenger> {
  return {
    sms: providers.sms === 'twilio' ? twilio(env, send) : fake,
    email: providers.email === 'resend' ? resend(env, send) : fake,
  };
}
