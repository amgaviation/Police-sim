/**
 * Copies an MP4 or MOV without anything the phone wrote into it: place, time, device, comments, and extra tracks.
 *
 * It starts from an empty file of the same size and copies over only the tables that describe the picture and sound
 * tracks, and only the bytes of the file those tables point to. A phone records where it was as a third track among
 * the picture data, so removing the labels alone is not enough. Everything keeps its place, so no table has to change.
 *
 * Returns null for anything it does not fully understand.
 */
export function cleanVideo(
  file: Uint8Array,
): { file: Uint8Array<ArrayBuffer>; seconds: number } | null {
  try {
    return copy(file);
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

class Unreadable extends Error {}
function need(right: unknown): asserts right {
  if (!right) throw new Unreadable();
}

interface Box {
  type: string;
  start: number;
  /** Where its contents begin. */
  body: number;
  end: number;
}
/** What is copied as it is, and what is opened to copy only some of its parts. */
const plain: Record<string, readonly string[]> = {
  file: ['ftyp'],
  moov: ['mvhd'],
  trak: ['tkhd'],
  edts: ['elst'],
  mdia: ['mdhd', 'hdlr'],
  minf: ['vmhd', 'smhd', 'hdlr'],
  dinf: ['dref'],
  stbl: 'stsd stts ctts cslg stss stps stsc stsz stz2 stco co64 sdtp sgpd sbgp'.split(' '),
};
const opened: Record<string, readonly string[]> = {
  file: ['moov'],
  moov: ['trak'],
  trak: ['edts', 'mdia'],
  edts: [],
  mdia: ['minf'],
  minf: ['dinf', 'stbl'],
  dinf: [],
  stbl: [],
};
const mostSamples = 500_000;

function copy(file: Uint8Array): { file: Uint8Array<ArrayBuffer>; seconds: number } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const u32 = (at: number) => {
    need(at >= 0 && at + 4 <= file.length);
    return view.getUint32(at);
  };
  const u64 = (at: number) => u32(at) * 2 ** 32 + u32(at + 4);
  const name = (at: number) => {
    need(at + 4 <= file.length);
    return String.fromCharCode(...file.subarray(at, at + 4));
  };
  const boxes = (from: number, to: number): Box[] => {
    const found: Box[] = [];
    let at = from;
    // QuickTime may end a list with four zero bytes.
    while (at + 8 <= to) {
      let size = u32(at);
      let body = at + 8;
      if (size === 1) {
        need(at + 16 <= to);
        size = u64(at + 8);
        body = at + 16;
      } else if (size === 0) {
        size = to - at;
      }
      need(size >= body - at && at + size <= to);
      found.push({ type: name(at + 4), start: at, body, end: at + size });
      at += size;
      need(found.length < 2000);
    }
    return found;
  };
  const inside = (box: Box) => boxes(box.body, box.end);
  const the = (list: Box[], type: string) => {
    const all = list.filter((b) => b.type === type);
    need(all.length === 1 && all[0]);
    return all[0];
  };

  const clean = new Uint8Array(file.length);
  const keep = (from: number, to: number) => {
    clean.set(file.subarray(from, to), from);
  };
  /** An empty box of the same size, which players skip. */
  const blank = (box: Box) => {
    keep(box.start, box.body);
    for (const [i, letter] of [0x66, 0x72, 0x65, 0x65].entries()) clean[box.start + 4 + i] = letter;
  };
  const walk = (list: Box[], parent: string, skip: (box: Box) => boolean = () => false) => {
    for (const box of list) {
      if (skip(box)) blank(box);
      else if (plain[parent]?.includes(box.type)) keep(box.start, box.end);
      else if (opened[parent]?.includes(box.type)) {
        keep(box.start, box.body);
        walk(inside(box), box.type, skip);
      } else if (parent === 'file' && box.type === 'mdat') keep(box.start, box.body);
      else blank(box);
    }
  };

  const top = boxes(0, file.length);
  need(top[0]?.type === 'ftyp');
  // A file sent in pieces keeps its tables elsewhere.
  need(!top.some((b) => b.type === 'moof'));
  const data = top.filter((b) => b.type === 'mdat');
  const moov = the(top, 'moov');
  const parts = inside(moov);
  need(!parts.some((b) => b.type === 'mvex' || b.type === 'cmov'));

  let samples = 0;
  let pictures = 0;
  const dropped = new Set<number>();
  const seen = (box: Box) => ({ version: file[box.body] ?? 0, at: box.body + 4 });
  const forgetTimes = (box: Box) => {
    // When it was made and last changed.
    const { version, at } = seen(box);
    need(version <= 1 && at + 16 <= box.end);
    clean.fill(0, at, at + (version === 1 ? 16 : 8));
  };
  const length = (box: Box) => {
    const { version, at } = seen(box);
    const unit = u32(version === 1 ? at + 16 : at + 8);
    need(unit > 0);
    return (version === 1 ? u64(at + 20) : u32(at + 12)) / unit;
  };
  const kept: { track: Box[]; media: Box[] }[] = [];
  for (const trak of parts.filter((b) => b.type === 'trak')) {
    const track = inside(trak);
    const media = inside(the(track, 'mdia'));
    const kind = name(the(media, 'hdlr').body + 8);
    if (kind !== 'vide' && kind !== 'soun') {
      dropped.add(trak.start);
      continue;
    }
    if (kind === 'vide') pictures += 1;
    kept.push({ track, media });
  }
  need(pictures === 1);
  walk(top, 'file', (box) => dropped.has(box.start));
  forgetTimes(the(parts, 'mvhd'));
  let seconds = length(the(parts, 'mvhd'));

  for (const { track, media } of kept) {
    forgetTimes(the(track, 'tkhd'));
    const header = the(media, 'mdhd');
    forgetTimes(header);
    seconds = Math.max(seconds, length(header));
    const info = inside(the(media, 'minf'));
    // Their names, which some apps fill with their own.
    for (const handler of [...media, ...info].filter((b) => b.type === 'hdlr')) {
      if (handler.end > handler.body + 24) clean.fill(0, handler.body + 24, handler.end);
    }
    const places = the(inside(the(info, 'dinf')), 'dref');
    // All in this file. A link here would make a phone fetch it.
    need(
      u32(places.body + 4) === 1 &&
        (u32(places.body + 16) & 1) === 1 &&
        u32(places.body + 8) === 12,
    );

    const tables = inside(the(info, 'stbl'));
    const sizes = the(tables, 'stsz');
    const same = u32(sizes.body + 4);
    const count = u32(sizes.body + 8);
    need(same > 0 || sizes.body + 12 + count * 4 <= sizes.end);
    const wide = tables.some((b) => b.type === 'co64');
    const starts = the(tables, wide ? 'co64' : 'stco');
    const chunks = u32(starts.body + 4);
    need(starts.body + 8 + chunks * (wide ? 8 : 4) <= starts.end);
    const groups = the(tables, 'stsc');
    const groupCount = u32(groups.body + 4);
    need(groups.body + 8 + groupCount * 12 <= groups.end);
    samples += (same > 0 ? 0 : count) + chunks;
    need(samples <= mostSamples);

    let sample = 0;
    let group = -1;
    for (let chunk = 1; chunk <= chunks && sample < count; chunk += 1) {
      while (group + 1 < groupCount && u32(groups.body + 8 + (group + 1) * 12) <= chunk) group += 1;
      need(group >= 0);
      const many = Math.min(u32(groups.body + 8 + group * 12 + 4), count - sample);
      let bytes = 0;
      if (same > 0) bytes = many * same;
      else for (let i = 0; i < many; i += 1) bytes += u32(sizes.body + 12 + (sample + i) * 4);
      sample += many;
      const at = starts.body + 8 + (chunk - 1) * (wide ? 8 : 4);
      const from = wide ? u64(at) : u32(at);
      need(data.some((b) => from >= b.body && from + bytes <= b.end));
      keep(from, from + bytes);
    }
  }
  return { file: clean, seconds };
}
