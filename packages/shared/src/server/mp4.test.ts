import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanVideo } from './mp4.ts';

// A second of picture and sound, a place, an address in a comment, and a third track with a time in it.
const clip = new Uint8Array(
  readFileSync(new URL('../../../../scripts/fixtures/clip.mov', import.meta.url)),
);
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const patched = (find: string, change: (view: DataView, at: number) => void) => {
  const copy = clip.slice();
  const at = text(copy).indexOf(find);
  expect(at).toBeGreaterThan(0);
  change(new DataView(copy.buffer), at);
  return copy;
};
const cleaned = (file: Uint8Array) => {
  const result = cleanVideo(file);
  if (!result) throw new Error('not cleaned');
  return result;
};

describe('cleanVideo', () => {
  it('removes the place, the comment, and the date, and keeps the size', () => {
    expect(text(clip)).toContain('+42.4607');
    expect(text(clip)).toContain('Private Street');
    const { file, seconds } = cleaned(clip);
    expect(file.length).toBe(clip.length);
    expect(text(file)).not.toMatch(/42\.4607|Private|udta|meta|tmcd|Lavf/);
    expect(seconds).toBeGreaterThan(1);
    expect(seconds).toBeLessThan(2);
    const view = new DataView(file.buffer);
    for (const type of ['mvhd', 'tkhd', 'mdhd']) {
      expect(view.getUint32(text(file).indexOf(type) + 8)).toBe(0);
    }
  });

  it('empties what the third track kept among the pictures', () => {
    // The track holds one frame number: 1:02:03:04 at five frames a second.
    const from = text(clip).indexOf('tmcd');
    expect(from).toBeGreaterThan(0);
    const { file } = cleaned(clip);
    const number = Buffer.alloc(4);
    number.writeUInt32BE((3600 + 2 * 60 + 3) * 5 + 4);
    expect(Buffer.from(clip).indexOf(number)).toBeGreaterThan(0);
    expect(Buffer.from(file).indexOf(number)).toBe(-1);
  });

  it('gives the same file when cleaned twice', () => {
    const once = cleaned(clip).file;
    expect(cleaned(once).file).toEqual(once);
  });

  it('refuses a file cut short, a picture, and a link to another place', () => {
    expect(cleanVideo(clip.subarray(0, clip.length - 200))).toBeNull();
    expect(cleanVideo(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9))).toBeNull();
    expect(cleanVideo(new Uint8Array(0))).toBeNull();
    expect(
      cleanVideo(
        patched('dref', (v, at) => {
          v.setUint8(at + 23, 0);
        }),
      ),
    ).toBeNull();
  });

  it('refuses tables that point outside the picture data, or never end', () => {
    expect(
      cleanVideo(
        patched('stco', (v, at) => {
          v.setUint32(at + 12, 4);
        }),
      ),
    ).toBeNull();
    expect(
      cleanVideo(
        patched('stco', (v, at) => {
          v.setUint32(at + 8, 0xffffffff);
        }),
      ),
    ).toBeNull();
    expect(
      cleanVideo(
        patched('stsz', (v, at) => {
          v.setUint32(at + 12, 0xffffffff);
        }),
      ),
    ).toBeNull();
  });

  it('never fails on broken input', () => {
    for (let i = 0; i < 4000; i += 1) {
      const broken = clip.slice();
      for (let n = 0; n < 3; n += 1) {
        broken[Math.floor(Math.random() * broken.length)] = Math.floor(Math.random() * 256);
      }
      expect(() => cleanVideo(broken)).not.toThrow();
    }
  });
});
