const encoder = new TextEncoder();

export async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Takes the same time wherever the first difference is. */
export function same(a: string, b: string): boolean {
  let different = a.length ^ b.length;
  for (let i = 0; i < a.length; i++)
    different |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return different === 0;
}

export async function sign(body: string, secret: string, at: number): Promise<string> {
  return `t=${at},v1=${await hmac(secret, `${at}.${body}`)}`;
}

/**
 * Checks a "t=<seconds>,v1=<hex>" header over "<seconds>.<raw body>". Stripe and RevenueCat both use this form.
 * Every v1 counts, because two are sent while a secret is being replaced.
 */
export async function isSigned(
  body: string,
  header: string | null,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  const parts = (header ?? '')
    .split(',')
    .map((part) => part.trim().split('=') as [string, string?]);
  const at = parts.find(([name]) => name === 't')?.[1] ?? '';
  if (!/^\d{1,12}$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const expected = await hmac(secret, `${at}.${body}`);
  return parts.some(([name, value]) => name === 'v1' && same(expected, value ?? ''));
}
