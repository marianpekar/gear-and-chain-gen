import { expect, it } from 'vitest';
import { assemble, layoutPlates } from '../../src/core/layout';
import { GOLDEN, makeCase } from './helpers';

it('splits parts over plates without overlap', () => {
  const plates = layoutPlates({ x: 20, y: 16 }, 100, { x: 180, y: 180 });
  expect(plates.flat()).toHaveLength(100);
  for (const plate of plates) {
    plate.forEach((a, i) => {
      expect(Math.abs(a.x) + 10).toBeLessThanOrEqual(87);
      expect(Math.abs(a.y) + 8).toBeLessThanOrEqual(87);
      for (const b of plate.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 22 - 1e-9 || Math.abs(a.y - b.y) >= 18 - 1e-9).toBe(true);
      }
    });
  }
  expect(layoutPlates({ x: 10, y: 11 }, 1, { x: 180, y: 180 })).toEqual([[{ x: 0, y: 0 }]]);
  expect(layoutPlates({ x: 200, y: 10 }, 1, { x: 180, y: 180 })).toEqual([]);
});

it.each(GOLDEN)('closes the loop: %d mm, %d teeth, C %d', (od, z, c) => {
  const { chain, gear } = makeCase(od, z, c, 0.2)!;
  const { links, gears } = assemble(chain, z);
  links.forEach((a, i) => {
    const b = links[(i + 1) % links.length];
    // Only the links where the chain leaves an arc are off, and only slightly.
    expect(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - chain.pitch)).toBeLessThan(0.06 * chain.pitch);
  });
  // Every joint seated on a gear sits in the middle of a tooth gap.
  for (const g of gears) {
    const seated = links.filter((l) => (l.x - g.x) * Math.sign(g.x) > 0.01);
    expect(seated.length).toBeGreaterThan(2);
    for (const l of seated) {
      const gaps = ((Math.atan2(l.y, l.x - g.x) - g.gapAngle) * z) / (2 * Math.PI);
      expect(Math.abs(gaps - Math.round(gaps))).toBeLessThan(1e-6);
    }
  }
  expect(gear.teeth).toBe(z);
});
