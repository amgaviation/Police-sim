import { describe, expect, it } from 'vitest';
import { palettes, typeScale } from './design.ts';

function luminance(hex: string) {
  const channel = (at: number) => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe.each(['light', 'dark'] as const)('%s palette', (name) => {
  const p = palettes[name];
  const surfaces = ['bg', 'raised', 'fill'] as const;

  it.each(['ink', 'muted', 'accent', 'danger'] as const)('%s reads as text everywhere', (text) => {
    for (const s of surfaces) expect(contrast(p[text], p[s]), s).toBeGreaterThanOrEqual(4.5);
  });
  it('reads on filled buttons', () => {
    expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.onDanger, p.danger)).toBeGreaterThanOrEqual(4.5);
  });
  it('gives controls a visible edge', () => {
    for (const s of surfaces) expect(contrast(p.edge, p[s]), s).toBeGreaterThanOrEqual(3);
  });
  it('separates a selected area from the plan it sits on', () => {
    expect(contrast(p.accent, p.map.yard)).toBeGreaterThanOrEqual(3);
  });
});

it('never sets type below 13 points', () => {
  for (const s of Object.values(typeScale)) expect(s.size).toBeGreaterThanOrEqual(13);
});
