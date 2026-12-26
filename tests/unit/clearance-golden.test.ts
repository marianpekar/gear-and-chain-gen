import { describe, expect, it } from 'vitest';
import { distance } from '../../src/core/clearance';
import type { Polygons } from '../../src/core/types';
import { failures, GOLDEN, makeCase, measure } from './helpers';

const cases = GOLDEN.map(([od, z, c]) => makeCase(od, z, c, 0.2)!);

it('measures distance between shapes', () => {
  const box = (x: number, r: number): Polygons => [[[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]]];
  expect(distance(box(0, 1), box(2.5, 1))).toBeCloseTo(0.5, 9);
  expect(distance(box(0, 1), box(1.5, 1))).toBe(0);
  expect(distance(box(0, 1), box(0, 0.2))).toBe(0);
  expect(distance(box(0, 0.2), box(0, 1))).toBe(0);
});

describe('clearance simulation', () => {
  it('passes for the golden table', async () => expect(await failures(cases)).toEqual([]));
  it('keeps 0.2 mm between links at the largest trim', async () => {
    for (const c of cases) expect((await measure(c, 0.2)).link).toBeGreaterThan(0.2);
  });
});
