import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { place, sessionCookie, siteKey } from '@/lib/backend';

/** Only scripts we sent run, on every page. Keeps the console's session fresh too. */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  // Where Cloudflare's check runs, on the pages that ask for one.
  // The console keeps the policy of the page it was opened with, so all of it counts.
  const asks = /^\/(human$|delete-account$|admin(\/|$))/.test(request.nextUrl.pathname);
  const check = siteKey && asks ? ' https://challenges.cloudflare.com' : '';
  // These pages ask Auth for a code from the visitor's own browser.
  const backend = asks ? ` ${new URL(place.url).origin}` : '';
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "media-src 'self'",
    "font-src 'self'",
    `connect-src 'self'${backend}${check}`,
    ...(check ? [`frame-src${check}`] : []),
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', policy);
  const answer = () => {
    // Read again each time: a refreshed session changes the cookies the page should see.
    headers.set('cookie', request.cookies.toString());
    const response = NextResponse.next({ request: { headers } });
    response.headers.set('content-security-policy', policy);
    return response;
  };
  let response = answer();
  if (request.nextUrl.pathname.startsWith('/admin')) {
    const client = createServerClient(place.url, place.key, {
      cookieOptions: sessionCookie,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (all) => {
          for (const { name, value } of all) request.cookies.set(name, value);
          response = answer();
          for (const { name, value, options } of all) {
            response.cookies.set(name, value, {
              ...options,
              ...(value ? { maxAge: undefined } : {}),
            });
          }
        },
      },
    });
    await client.auth.getClaims();
    response.headers.set('cache-control', 'private, no-store');
    response.headers.set('x-robots-tag', 'noindex');
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
