/**
 * Design tokens for "The Block", shared by the app, the website, and the admin console.
 * design.test.ts checks every text and control pairing against WCAG 2.2 AA.
 */
export interface Palette {
  /** Page background. */
  bg: string;
  /** Sheets, bars, and anything resting on the page. */
  raised: string;
  /** Fill for fields and unselected choices. */
  fill: string;
  ink: string;
  muted: string;
  /** Decorative divider. Never the only edge of a control. */
  line: string;
  /** Edge of a control. At least 3:1 on every surface. */
  edge: string;
  /** Means one thing: the main action, or what is selected. */
  accent: string;
  onAccent: string;
  danger: string;
  onDanger: string;
  map: { land: string; road: string; roof: string; yard: string; water: string };
}

export const palettes: Record<'light' | 'dark', Palette> = {
  light: {
    bg: '#F7FAF9',
    raised: '#FFFFFF',
    fill: '#E3EDEA',
    ink: '#10292B',
    muted: '#4C6564',
    line: '#CFDEDA',
    edge: '#6B8583',
    accent: '#08734A',
    onAccent: '#FFFFFF',
    danger: '#B3261E',
    onDanger: '#FFFFFF',
    map: { land: '#E4EEE6', road: '#FFFFFF', roof: '#C3D0CC', yard: '#CBE2CF', water: '#BFDDE8' },
  },
  dark: {
    bg: '#0F1B1D',
    raised: '#18272A',
    fill: '#24393C',
    ink: '#EAF3F1',
    muted: '#9DB3B1',
    line: '#2C4144',
    edge: '#7C9593',
    accent: '#4FD08F',
    onAccent: '#06231A',
    danger: '#FF9C92',
    onDanger: '#3B0A06',
    map: { land: '#152629', road: '#26393C', roof: '#33494C', yard: '#1D3A33', water: '#17384A' },
  },
};

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 28 } as const;
export const radius = { s: 10, m: 14, l: 18, sheet: 26, full: 999 } as const;
/** inline sits in a line of text, control in a button or row, feature in an empty state. */
export const iconSize = { inline: 18, control: 24, feature: 44 } as const;
/** Milliseconds. Every animation also stops when the phone asks for reduced motion. */
export const motion = { stagger: 70, pulse: 800 } as const;
/** Only for things that float over a drawing. Everything else separates by color. */
export const elevation = { floating: '0px 2px 8px rgba(6, 24, 26, 0.22)' } as const;
/** Smallest touch target: covers both 44 pt on iOS and 48 dp on Android. */
export const touchTarget = 48;

/** Display type is for headings and prices. Everything read or tapped uses the body face. */
export const typeScale = {
  hero: { face: 'display', size: 32, line: 38 },
  title: { face: 'display', size: 26, line: 32 },
  heading: { face: 'display', size: 20, line: 26 },
  body: { face: 'body', size: 17, line: 24 },
  strong: { face: 'strong', size: 17, line: 24 },
  detail: { face: 'body', size: 15, line: 21 },
  detailStrong: { face: 'strong', size: 15, line: 21 },
  label: { face: 'strong', size: 13, line: 18 },
} as const;
export type TypeStyle = keyof typeof typeScale;
