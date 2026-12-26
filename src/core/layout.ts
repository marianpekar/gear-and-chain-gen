import { featureWidths } from './outline';
import type { Chain, LinkDims } from './types';

/** Gap between parts on a plate. */
export const PART_GAP = 2;
/** Room for the brim between the parts and the bed edge. */
export const BED_MARGIN = 3;

export interface Size { x: number; y: number }

/** Bed space one link takes. */
export function linkFootprint(link: LinkDims, thickness: number): Size {
  return { x: link.rr + link.hx + link.rh, y: 2 * featureWidths(thickness, link.s).rail[1] };
}

const perAxis = (bed: number, part: number): number =>
  Math.max(0, Math.floor((bed - 2 * BED_MARGIN + PART_GAP + 1e-9) / (part + PART_GAP)));

/**
 * Centers of `count` equal parts, split into as many plates as needed.
 * Each plate is centered on the origin. Empty if one part doesn't fit.
 */
export function layoutPlates(part: Size, count: number, bed: Size): Size[][] {
  const maxCols = perAxis(bed.x, part.x);
  const maxRows = perAxis(bed.y, part.y);
  const capacity = maxCols * maxRows;
  if (capacity === 0) return [];
  const plates: Size[][] = [];
  for (let left = count; left > 0; left -= capacity) {
    const n = Math.min(left, capacity);
    const square = Math.ceil(Math.sqrt((n * (part.y + PART_GAP)) / (part.x + PART_GAP)));
    const cols = Math.min(maxCols, n, Math.max(square, Math.ceil(n / maxRows)));
    const rows = Math.ceil(n / cols);
    plates.push(
      Array.from({ length: n }, (_, i) => ({
        x: ((i % cols) - (cols - 1) / 2) * (part.x + PART_GAP),
        y: ((rows - 1) / 2 - Math.floor(i / cols)) * (part.y + PART_GAP),
      })),
    );
  }
  return plates;
}

export interface Assembly {
  /** joint position and direction of travel of each link */
  links: { x: number; y: number; angle: number }[];
  /** gear centers, and the angle of one of their tooth gaps */
  gears: { x: number; gapAngle: number }[];
}

/**
 * Places the links around two gears, for display. The loop is measured in links:
 * each half circle holds teeth / 2k of them and each straight C / p, which adds up
 * to exactly N.
 */
export function assemble(chain: Chain, teeth: number): Assembly {
  const { jointRadius: R, centers: C, pitch, links: count } = chain;
  const onArc = teeth / (2 * chain.k);
  const onLine = C / pitch;
  const step = Math.PI / onArc;
  const half = onArc + onLine;

  // Clockwise, starting where the chain meets the top of the right gear.
  const joint = (i: number): { x: number; y: number } => {
    let u = ((i % count) + count) % count;
    const sign = u < half ? 1 : -1;
    if (sign < 0) u -= half;
    const a = Math.PI / 2 - u * step;
    const local = u <= onArc
      ? { x: C / 2 + R * Math.cos(a), y: R * Math.sin(a) }
      : { x: C / 2 - (u - onArc) * pitch, y: -R };
    return { x: sign * local.x, y: sign * local.y };
  };
  const links = Array.from({ length: count }, (_, i) => {
    const a = joint(i);
    const b = joint(i + 1);
    return { ...a, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  });
  const firstOnLeft = Math.ceil(half - 1e-9);
  return {
    links,
    gears: [
      { x: C / 2, gapAngle: Math.PI / 2 },
      { x: -C / 2, gapAngle: (3 * Math.PI) / 2 - (firstOnLeft - half) * step },
    ],
  };
}
