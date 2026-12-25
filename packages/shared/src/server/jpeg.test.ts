import { describe, expect, it } from 'vitest';
import { cleanJpeg } from './jpeg.ts';

const text = (value: string) => Array.from(new TextEncoder().encode(value));
const segment = (marker: number, data: number[]) => [
  0xff,
  marker,
  (data.length + 2) >> 8,
  (data.length + 2) & 255,
  ...data,
];
const table = segment(0xdb, [0, 1, 2, 3]);
const frame = segment(0xc0, [8, 0, 1, 0, 1, 1]);
const scan = [...segment(0xda, [1, 1, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const file = (...parts: number[][]) => Uint8Array.from([0xff, 0xd8, ...parts.flat(), 0xff, 0xd9]);

describe('cleanJpeg', () => {
  it('removes location, comments, thumbnails, and trailing data', () => {
    const dirty = Uint8Array.from([
      ...file(
        segment(0xe1, text('Exif\0\0GPS 42.46,-83.13')),
        segment(0xe1, text('http://ns.adobe.com/xap/1.0/\0GPS')),
        segment(0xe2, text('MPF\0second picture')),
        segment(0xed, text('Photoshop 3.0')),
        segment(0xfe, text('a comment')),
        table,
        frame,
        scan,
      ),
      ...text('GPS after the end'),
    ]);
    expect(cleanJpeg(dirty)).toEqual(file(table, frame, scan));
  });
  it('keeps color notes and every scan of a progressive picture', () => {
    const icc = segment(0xe2, text('ICC_PROFILE\0data'));
    const adobe = segment(0xee, [...text('Adobe'), 0, 100, 0, 0, 0, 0, 1]);
    const whole = file(icc, adobe, table, frame, scan, table, scan);
    expect(cleanJpeg(whole)).toEqual(whole);
  });
  it('refuses what is not a whole JPEG', () => {
    expect(cleanJpeg(Uint8Array.from(text('<svg onload=alert(1)>')))).toBeNull();
    expect(cleanJpeg(file())).toBeNull();
    expect(cleanJpeg(file(table, frame, scan).slice(0, -2))).toBeNull();
    expect(cleanJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBeNull();
  });
});
