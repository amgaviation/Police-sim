/**
 * Copies a JPEG without anything the camera or phone wrote into it: location, time, device, thumbnails, comments,
 * and whatever follows the picture. Keeps only what is needed to draw it. Returns null for anything that is not a whole JPEG.
 */
export function cleanJpeg(file: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (file.length < 4 || file[0] !== 0xff || file[1] !== 0xd8) return null;
  const kept: Uint8Array[] = [file.subarray(0, 2)];
  let at = 2;
  let drawn = false;
  while (at + 1 < file.length) {
    if (file[at] !== 0xff) return null;
    const marker = file[at + 1] ?? 0;
    // Padding between segments.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) {
      if (!drawn) return null;
      kept.push(Uint8Array.of(0xff, 0xd9));
      return join(kept);
    }
    const size = ((file[at + 2] ?? 0) << 8) | (file[at + 3] ?? 0);
    const end = at + 2 + size;
    if (size < 2 || end > file.length) return null;
    const segment = file.subarray(at, end);
    if (needed(marker, segment)) kept.push(segment);
    at = end;
    if (marker === 0xda) {
      // Picture data runs to the next marker. FF00 is a plain FF, and FFD0 to FFD7 are part of the data.
      const start = at;
      while (at + 1 < file.length) {
        const next = file[at + 1] ?? 0;
        if (file[at] === 0xff && next !== 0 && !(next >= 0xd0 && next <= 0xd7)) break;
        at += 1;
      }
      kept.push(file.subarray(start, at));
      drawn = true;
    }
  }
  return null;
}

/** Tables, frames, and scans, plus two color notes without which colors come out wrong. */
function needed(marker: number, segment: Uint8Array): boolean {
  const names = (text: string) =>
    new TextEncoder().encode(text).every((letter, i) => segment[4 + i] === letter);
  if (marker === 0xe2) return names('ICC_PROFILE\0');
  if (marker === 0xee) return names('Adobe') && segment.length === 16;
  return (
    (marker >= 0xc0 && marker <= 0xcf) || marker === 0xda || marker === 0xdb || marker === 0xdd
  );
}

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
