import { DEFAULT_HOLES, DEFAULT_SETUP } from '../core/profiles';
import type { Hole, HoleShape, Setup } from '../core/types';

/** The sizes of a hole in a fixed order, for the URL and the form. */
export function holeKeys(shape: HoleShape): string[] {
  return Object.keys(DEFAULT_HOLES[shape]).filter((k) => k !== 'shape');
}

export function encodeSetup(s: Setup): string {
  const sizes = holeKeys(s.hole.shape).map((k) => (s.hole as unknown as Record<string, number>)[k]);
  return new URLSearchParams({
    od: String(s.od),
    teeth: String(s.teeth),
    thick: String(s.thickness),
    hole: [s.hole.shape, ...sizes].join('_'),
    [s.length.by]: String(s.length.value),
    nozzle: String(s.nozzle),
    bed: `${s.bed.x}x${s.bed.y}`,
    spares: String(s.spares),
    trim: String(s.trim),
    size: String(s.linkSize),
  }).toString();
}

/** Reads a setup from the URL hash. Anything missing or unreadable gets its default. */
export function decodeSetup(hash: string): Setup {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const d = DEFAULT_SETUP;
  const num = (text: string | null | undefined, otherwise: number): number => {
    const v = text ? Number(text) : NaN;
    return Number.isFinite(v) ? v : otherwise;
  };
  const [shape, ...sizes] = (q.get('hole') ?? '').split('_');
  let hole: Hole = d.hole;
  if (Object.hasOwn(DEFAULT_HOLES, shape)) {
    const base = DEFAULT_HOLES[shape as HoleShape] as unknown as Record<string, number>;
    hole = {
      ...base,
      ...Object.fromEntries(holeKeys(shape as HoleShape).map((k, i) => [k, num(sizes[i], base[k])])),
    } as unknown as Hole;
  }
  const [x, y] = (q.get('bed') ?? '').split('x');
  const size = num(q.get('size'), 0);
  return {
    od: num(q.get('od'), d.od),
    teeth: num(q.get('teeth'), d.teeth),
    thickness: num(q.get('thick'), d.thickness),
    hole,
    length: q.has('links')
      ? { by: 'links', value: num(q.get('links'), 44) }
      : { by: 'centers', value: num(q.get('centers'), d.length.value) },
    nozzle: q.get('nozzle') === '0.4' ? 0.4 : 0.2,
    bed: { x: num(x, d.bed.x), y: num(y, d.bed.y) },
    spares: num(q.get('spares'), d.spares),
    trim: num(q.get('trim'), d.trim),
    linkSize: Number.isInteger(size) && size > 0 ? size : 'auto',
  };
}
