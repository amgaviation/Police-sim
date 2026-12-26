import { loadReleaseConfig } from '@illdoit/shared/release';
import type { NextConfig } from 'next';

// Stops an unsafe release build: see resolveReleaseConfig.
loadReleaseConfig(process.cwd());

const config: NextConfig = {
  transpilePackages: ['@illdoit/shared'],
  poweredByHeader: false,
  // The content policy needs a new value for each page, so src/proxy.ts sets it.
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]),
};

export default config;
