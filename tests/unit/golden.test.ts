import { describe, expect, it } from 'vitest';
import { gapWidth, gearDims, gearOutline } from '../../src/core/gear';
import { DEFAULT_SETUP } from '../../src/core/profiles';
import { validTeeth } from '../../src/core/suggest';
import { GOLDEN, makeCase } from './helpers';

const near = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThanOrEqual(0.01);

describe('golden values, 0.2 mm profile', () => {
  it.each(GOLDEN)('%d mm, %d teeth, C %d', (od, z, c, k, n, p, rj, bar, real) => {
    const r = makeCase(od, z, c, 0.2)!.chain;
    expect(r.k).toBe(k);
    expect(r.links).toBe(n);
    near(r.pitch, p);
    near(r.jointRadius, rj);
    near(r.bar, bar);
    near(r.centers, real);
  });
  it('rejects what must be rejected', () => {
    expect(makeCase(16, 14, 100, 0.2)).toBeNull();
    expect(makeCase(24, 30, 100, 0.2)).toBeNull();
    expect(makeCase(60, 75, 100, 0.2)).toBeNull();
    expect(makeCase(26, 24, 100, 0.4)).toBeNull();
    expect(makeCase(32.5, 24, 100, 0.4)).not.toBeNull();
  });
  it('finds the valid tooth counts of section 4.1', () => {
    expect(validTeeth(DEFAULT_SETUP)).toEqual([9, 10, 11, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30]);
    expect(validTeeth({ ...DEFAULT_SETUP, nozzle: 0.4 })).toEqual([18]);
  });
});

it('draws a gear outline between root and tip', () => {
  const g = gearDims(26, 24);
  const radii = gearOutline(g).map(([x, y]) => Math.hypot(x, y));
  expect(Math.max(...radii)).toBeCloseTo(13, 6);
  expect(Math.min(...radii)).toBeCloseTo(g.rf, 6);
  expect(gapWidth(g, g.r)).toBeCloseTo((Math.PI * g.m) / 2 + 0.05, 6);
});
