import { gearOutline } from './gear';
import type { Feature, FeaturePolygons } from './outline';
import type { Chain, GearDims, Polygons, Pt } from './types';

export const MIN_TOOTH_DISTANCE = 0.03;
export const MIN_LINK_DISTANCE = 0.3;
/** Distances are only measured up to this; anything farther reports this value. */
const HORIZON = 1;

type Segment = [Pt, Pt];

function transform(polys: Polygons, angle: number, x: number, y: number, flip = false): Polygons {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return polys.map((poly) =>
    poly.map(([px, v]): Pt => {
      const u = flip ? -px : px;
      return [x + u * c - v * s, y + u * s + v * c];
    }),
  );
}

function pointToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
  const u = Math.min(1, Math.max(0, t));
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}

function contains(polys: Polygons, [x, y]: Pt): boolean {
  let inside = false;
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
  }
  return inside;
}

const side = (a: Pt, b: Pt, c: Pt): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const segments = (polys: Polygons): Segment[] =>
  polys.flatMap((poly) => poly.map((p, i): Segment => [p, poly[(i + 1) % poly.length]]));

/** Smallest distance between two shapes: 0 if they overlap, at most HORIZON. */
export function distance(p: Polygons, q: Polygons): number {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of p) {
    for (const [x, y] of poly) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  const near = segments(q).filter(
    ([a, b]) =>
      Math.max(a[0], b[0]) > x0 - HORIZON && Math.min(a[0], b[0]) < x1 + HORIZON &&
      Math.max(a[1], b[1]) > y0 - HORIZON && Math.min(a[1], b[1]) < y1 + HORIZON,
  );
  // One point per loop is enough: a loop that is only partly inside also crosses an edge.
  if (p.some((poly) => contains(q, poly[0])) || q.some((poly) => contains(p, poly[0]))) return 0;
  let best = HORIZON;
  for (const [a, b] of segments(p)) {
    for (const [c, d] of near) {
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
      best = Math.min(
        best,
        pointToSegment(a, c, d), pointToSegment(b, c, d),
        pointToSegment(c, a, b), pointToSegment(d, a, b),
      );
    }
  }
  return best;
}

/** Bar and tie against the gear while links enter and leave it, in both directions. */
export function toothClearance(g: GearDims, chain: Chain, link: FeaturePolygons): { bar: number; tie: number } {
  const step = (2 * Math.PI * chain.k) / g.teeth;
  const R = chain.jointRadius;
  const teeth: Polygons = [gearOutline(g)];
  const worst = { bar: HORIZON, tie: HORIZON };
  for (let i = 0; i < 25; i++) {
    const phi = -step / 2 + (step * i) / 24; // clockwise from the top
    const last: Pt = [R * Math.sin(phi), R * Math.cos(phi)];
    const joints: Pt[] = [
      [R * Math.sin(phi - step), R * Math.cos(phi - step)],
      last,
      ...[1, 2, 3].map((n): Pt => [last[0] + n * chain.pitch, last[1]]),
    ];
    // Center a gap on the last seated joint.
    const gear = transform(teeth, Math.PI / 2 - phi + Math.PI / g.teeth, 0, 0);
    for (let n = 0; n < 4; n++) {
      const a = joints[n];
      const b = joints[n + 1];
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (const f of ['bar', 'tie'] as const) {
        const forward = transform(link[f], angle, a[0], a[1]);
        const backward = transform(link[f], angle, b[0], b[1], true);
        worst[f] = Math.min(worst[f], distance(forward, gear), distance(backward, gear));
      }
    }
  }
  return worst;
}

/** Only features that overlap across the chain can touch. */
const PAIRS: [Feature, Feature][] = [
  ['hook', 'hook'], ['hook', 'tie'], ['tie', 'hook'], ['tie', 'tie'],
  ['rail', 'rail'], ['tie', 'bar'], ['bar', 'tie'],
];

/** One link against the next, turned about their shared joint. */
export function linkClearance(g: GearDims, chain: Chain, link: FeaturePolygons): number {
  const max = (360 * chain.k) / g.teeth + 10;
  const angles = [90, max];
  for (let a = -5; a < max; a++) angles.push(a);
  let worst = HORIZON;
  for (const deg of angles) {
    for (const [held, turned] of PAIRS) {
      const next = transform(link[turned], (-deg * Math.PI) / 180, chain.pitch, 0);
      worst = Math.min(worst, distance(next, link[held]));
    }
  }
  return worst;
}

/** The full simulation of section 7. `link` must be built with the default trim. */
export function passesClearance(g: GearDims, chain: Chain, link: FeaturePolygons): boolean {
  const tooth = toothClearance(g, chain, link);
  return (
    tooth.bar > MIN_TOOTH_DISTANCE &&
    tooth.tie > MIN_TOOTH_DISTANCE &&
    linkClearance(g, chain, link) > MIN_LINK_DISTANCE
  );
}
