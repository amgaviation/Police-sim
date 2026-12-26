import { describe, expect, it, vi } from 'vitest';
import { resolveServerConfig } from './config.ts';
import { asHtml, messengers } from './messages.ts';

const env = {
  APP_ENV: 'preview',
  PROVIDER_SMS: 'twilio',
  PROVIDER_EMAIL: 'resend',
  TWILIO_ACCOUNT_SID: 'account',
  TWILIO_MESSAGING_SERVICE_SID: 'service',
  TWILIO_API_KEY_SID: 'key',
  TWILIO_API_KEY_SECRET: 'word',
  RESEND_API_KEY: 'mail',
  EMAIL_FROM: 'hello@example.com',
};
const answers = (status: number) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status })));
const build = (send: typeof fetch, from: Record<string, string> = env) =>
  messengers(resolveServerConfig(from).providers, from, send);
const message = { id: 7, recipient: '+13135550123', subject: null, body: 'Your code is 123456' };

describe('server guard', () => {
  it('refuses a hosted function that does not name its environment', () => {
    expect(() => resolveServerConfig({ SUPABASE_URL: 'https://x.supabase.co' })).toThrow('APP_ENV');
  });
  it('allows fakes on a developer’s computer', () => {
    expect(resolveServerConfig({ SUPABASE_URL: 'http://kong:8000' }).providers.sms).toBe('fake');
  });
  it('refuses a real provider with a missing key', () => {
    expect(() => build(answers(200), { ...env, TWILIO_API_KEY_SECRET: '' })).toThrow(
      'TWILIO_API_KEY_SECRET is not set.',
    );
  });
});

describe('messengers', () => {
  it('texts through Twilio', async () => {
    const send = answers(201);
    await build(send).sms.send(message);
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/account/Messages.json');
    expect(Object.fromEntries(init?.body as URLSearchParams)).toMatchObject({
      To: message.recipient,
      Body: message.body,
      MessagingServiceSid: 'service',
    });
  });
  it('emails through Resend once per message', async () => {
    const send = answers(200);
    await build(send).email.send({ ...message, recipient: 'a@example.com', subject: 'Hi' });
    expect(send.mock.calls[0]?.[1]?.headers).toMatchObject({ 'idempotency-key': 'outbox-7' });
  });
  it('shows a code large and escapes the rest', () => {
    const html = asHtml('A <b> & c\n\n123456');
    expect(html).toContain('A &lt;b&gt; &amp; c');
    expect(html).toMatch(/font-size:32px[^>]*>123456</);
  });
  it('fails without repeating personal details', async () => {
    const failed = build(answers(400)).sms.send(message);
    await expect(failed).rejects.toThrow(/^Twilio answered 400$/);
  });
  it('spots keys that do not work', async () => {
    await expect(build(answers(401)).sms.check()).rejects.toThrow('401');
    await expect(build(answers(401)).email.check()).rejects.toThrow('401');
    await expect(build(answers(422)).email.check()).resolves.toBeUndefined();
  });
});
