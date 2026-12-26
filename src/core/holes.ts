import type { Hole, Pt } from './types';

const SEGMENTS = 128;

/** Points on a circle from angle a0 to a1 (radians, counterclockwise), both included. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): Pt[] {
  const n = Math.max(1, Math.ceil(((a1 - a0) / (2 * Math.PI)) * SEGMENTS));
  return Array.from({ length: n + 1 }, (_, i): Pt => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

/** Counterclockwise outline of the hole. */
export function holeOutline(hole: Hole): Pt[] | null {
  switch (hole.shape) {
    case 'none':
      return null;
    case 'round':
      return arc(0, 0, hole.diameter / 2, 0, 2 * Math.PI).slice(0, -1);
    case 'dshaft': {
      const R = hole.diameter / 2;
      const y = hole.flat - hole.diameter / 2;
      if (y >= R) return arc(0, 0, R, 0, 2 * Math.PI).slice(0, -1);
      const a = Math.asin(y / R);
      return arc(0, 0, R, Math.PI - a, 2 * Math.PI + a);
    }
    case 'square': {
      const h = hole.acrossFlats / 2;
      return [[-h, -h], [h, -h], [h, h], [-h, h]];
    }
    case 'hexagon': {
      const R = hole.acrossFlats / 2 / Math.cos(Math.PI / 6);
      return Array.from({ length: 6 }, (_, i): Pt => [
        R * Math.cos((i * Math.PI) / 3),
        R * Math.sin((i * Math.PI) / 3),
      ]);
    }
    case 'roundedRect': {
      const w = hole.width / 2;
      const h = hole.height / 2;
      const r = hole.radius;
      if (r === 0) return [[-w, -h], [w, -h], [w, h], [-w, h]];
      const q = Math.PI / 2;
      const pts = [
        ...arc(w - r, h - r, r, 0, q),
        ...arc(r - w, h - r, r, q, 2 * q),
        ...arc(r - w, r - h, r, 2 * q, 3 * q),
        ...arc(w - r, r - h, r, 3 * q, 4 * q),
      ];
      // A fully rounded side makes neighboring arcs share a point.
      return pts.filter((p, i) => {
        const n = pts[(i + 1) % pts.length];
        return Math.hypot(p[0] - n[0], p[1] - n[1]) > 1e-6;
      });
    }
    case 'cross': {
      const l = hole.length / 2;
      const a = hole.armWidth / 2;
      return [
        [a, -l], [a, -a], [l, -a], [l, a], [a, a], [a, l],
        [-a, l], [-a, a], [-l, a], [-l, -a], [-a, -a], [-a, -l],
      ];
    }
    case 'keyway': {
      const R = hole.diameter / 2;
      const w = hole.keyWidth / 2;
      const top = hole.diameter / 2 + hole.keyDepth;
      const a = Math.acos(Math.min(1, w / R));
      return [...arc(0, 0, R, Math.PI - a, 2 * Math.PI + a), [w, top], [-w, top]];
    }
  }
}

/** Distance from the center to the farthest point of the hole; 0 without a hole. */
export function holeReach(hole: Hole): number {
  return Math.max(0, ...(holeOutline(hole) ?? []).map(([x, y]) => Math.hypot(x, y)));
}

export interface HoleError { message: string; fixed: Hole }

/** Checks that the sizes describe the chosen shape. Returns null when they do. */
export function holeError(hole: Hole): HoleError | null {
  for (const [key, v] of Object.entries(hole)) {
    if (key === 'shape') continue;
    const min = key === 'radius' ? 0 : 0.5;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min) {
      return {
        message: `Every hole size must be at least ${min} mm.`,
        fixed: { ...hole, [key]: min } as Hole,
      };
    }
  }
  switch (hole.shape) {
    case 'dshaft':
      if (hole.flat > hole.diameter || hole.flat <= hole.diameter / 2) {
        return {
          message: `The flat size is measured from the flat to the opposite side, so it must be more than half the diameter (${hole.diameter / 2} mm) and at most ${hole.diameter} mm.`,
          fixed: { ...hole, flat: round2(hole.diameter * (5 / 6)) },
        };
      }
      return null;
    case 'roundedRect': {
      const max = Math.min(hole.width, hole.height) / 2;
      return hole.radius > max
        ? { message: `The corner radius can be at most ${max} mm, half the shorter side.`, fixed: { ...hole, radius: max } }
        : null;
    }
    case 'cross':
      return hole.armWidth >= hole.length
        ? { message: 'The arms of the cross must be narrower than its length.', fixed: { ...hole, armWidth: round2(hole.length / 3) } }
        : null;
    case 'keyway':
      return hole.keyWidth >= hole.diameter
        ? { message: 'The keyway must be narrower than the shaft.', fixed: { ...hole, keyWidth: round2(hole.diameter / 3) } }
        : null;
    default:
      return null;
  }
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

/** The hole with every size multiplied by f, rounded down to 0.1 mm. */
export function scaleHole(hole: Hole, f: number): Hole {
  return Object.fromEntries(
    Object.entries(hole).map(([k, v]) => [k, typeof v === 'number' ? Math.floor(v * f * 10 + 1e-9) / 10 : v]),
  ) as Hole;
}
