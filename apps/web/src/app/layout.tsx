import { identity, palettes, type Palette } from '@illdoit/shared';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import './globals.css';

const display = localFont({
  src: '../../node_modules/@expo-google-fonts/gabarito/700Bold/Gabarito_700Bold.ttf',
  weight: '700',
  variable: '--display',
});
const body = localFont({
  src: [
    {
      path: '../../node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.ttf',
      weight: '500',
    },
    {
      path: '../../node_modules/@expo-google-fonts/figtree/700Bold/Figtree_700Bold.ttf',
      weight: '700',
    },
  ],
  variable: '--body',
});

export const metadata: Metadata = {
  metadataBase: new URL(`https://${identity.domain}`),
  title: { default: identity.name, template: `%s · ${identity.name}` },
  description: 'Get everyday jobs done by people nearby.',
};
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: palettes.light.bg },
    { media: '(prefers-color-scheme: dark)', color: palettes.dark.bg },
  ],
};

const colors = (palette: Palette) =>
  Object.entries(palette)
    .filter(([, value]) => typeof value === 'string')
    .map(([name, value]) => `--${name}:${value}`)
    .join(';');
const tokens = `:root{${colors(palettes.light)}}@media (prefers-color-scheme:dark){:root{${colors(palettes.dark)}}}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <head>
        {/* Browsers hide the nonce from scripts, so it never matches what React sees. */}
        <style nonce={nonce} suppressHydrationWarning>
          {tokens}
        </style>
      </head>
      <body>{children}</body>
    </html>
  );
}
