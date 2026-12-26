import type { LinkDims, Polygons, Pt } from './types';

/** A 2D shape as plain data. The worker evaluates it with manifold-3d. */
export type Shape =
  | { op: 'polygon'; points: Pt[] }
  | { op: 'union'; items: Shape[] }
  | { op: 'intersect'; items: Shape[] }
  | { op: 'subtract'; from: Shape; items: Shape[] };

export const FEATURES = ['bar', 'tie', 'hook', 'pin', 'web', 'rail'] as const;
export type Feature = (typeof FEATURES)[number];
export type FeaturePolygons = Record<Feature, Polygons>;

const CIRCLE_SEGMENTS = 96;
const FAR = 1000;
const RELIEF_START = 1;
const RELIEF_SLOPE = Math.tan((3 * Math.PI) / 180);

const polygon = (points: Pt[]): Shape => ({ op: 'polygon', points });
const union = (...items: Shape[]): Shape => ({ op: 'union', items });
const intersect = (...items: Shape[]): Shape => ({ op: 'intersect', items });

const circle = (r: number, cx: number, cy: number): Shape =>
  polygon(
    Array.from({ length: CIRCLE_SEGMENTS }, (_, i): Pt => {
      const a = (2 * Math.PI * i) / CIRCLE_SEGMENTS;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }),
  );

const rect = (x0: number, y0: number, x1: number, y1: number): Shape =>
  polygon([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

/** Moves both ends in by 3 degrees from y = 1 outward, so links can bend backward. */
function relieve(shape: Shape, x0: number, x1: number, D: number): Shape {
  const cut = RELIEF_SLOPE * Math.max(0, D - RELIEF_START);
  return intersect(
    shape,
    polygon([
      [x0, -FAR], [x1, -FAR], [x1, RELIEF_START], [x1 - cut, D], [x0 + cut, D], [x0, RELIEF_START],
    ]),
  );
}

export function linkOutlines(q: LinkDims): Record<Feature, Shape> {
  const { s, play, hx, rj, rh, rr, xw, web, D, f0, f1, fw } = q;
  const b = q.bar / 2;
  const end = xw + web;

  const bar = union(circle(b, 0, 0), rect(-b, 0, b, D));
  if (f1 < D && bar.op === 'union') {
    bar.items.push(polygon([[-b, f0], [b, f0], [fw, f1], [fw, D], [-fw, D], [-fw, f1]]));
  }
  const pin = intersect(circle(rj, 0, 0), rect(-2 * s, -0.95 * s, 2 * s, 0.95 * s));
  const rail = union(circle(rr, 0, 0), rect(-rr, 0, end, D), rect(0, -1.3 * s, end, 0));
  const hook = intersect(
    {
      op: 'subtract',
      from: union(circle(rh, hx, 0), rect(xw, 0, hx + rh - 0.1 * s, D), rect(xw, -1.3 * s, xw + 1.8 * s, 0)),
      items: [circle(rj + play, hx, 0), rect(hx - 1.15 * s, -9 * s, hx + 1.15 * s, 0)],
    },
    rect(0, -2.5 * s, hx + rh + 1, D),
  );
  return {
    bar,
    pin,
    rail: relieve(rail, -rr, end, D),
    hook: relieve(hook, xw, hx + rh, D),
    web: relieve(rect(xw, -1.3 * s, end, D), xw, end, D),
    tie: relieve(rect(xw, D - 1.4 * s, end, D), xw, end, D),
  };
}

/** Where each feature starts and ends across the chain; mirrored to -w. */
export function featureWidths(thickness: number, s: number): Record<Feature, [number, number]> {
  const h = thickness / 2;
  const a = Math.min(2, Math.max(1, s));
  return {
    bar: [0, h + 0.3],
    tie: [0, h + 0.7 + 1.7 * a],
    hook: [h + 0.5, h + 0.5 + 1.7 * a],
    pin: [h + 0.3, h + 1.0 + 1.7 * a],
    web: [h + 1.7 * a - 0.2, h + 1.2 + 1.7 * a],
    rail: [h + 0.8 + 1.7 * a, h + 0.8 + 3.1 * a],
  };
}
