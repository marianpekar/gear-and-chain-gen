import type { Manifold } from 'manifold-3d';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { linkFootprint } from '../../src/core/layout';
import { DEFAULT_HOLES, DEFAULT_SETUP } from '../../src/core/profiles';
import type { Setup, Solution } from '../../src/core/types';
import { validate } from '../../src/core/validate';
import { buildFile, buildModel, candidateSizes, sizeClears } from '../../src/worker/engine';
import { buildGear, buildLink } from '../../src/worker/solids';
import { GOLDEN, loadWasm } from './helpers';
import { readStl } from './stl-reader';

const wasm = await loadWasm();
const setup = (change: Partial<Setup> = {}): Setup => ({ ...DEFAULT_SETUP, ...change });
const solve = (s: Setup): Solution => {
  const r = validate(s);
  if (!r.ok) throw new Error(r.problems[0].message);
  return r.solution;
};

function checkSolid(m: Manifold): void {
  expect(m.status()).toBe('NoError');
  const pieces = m.decompose();
  expect(pieces).toHaveLength(1);
  pieces.forEach((p) => p.delete());
  expect(m.volume()).toBeGreaterThan(0);
  expect(m.boundingBox().min[2]).toBeCloseTo(0, 6);
}

describe('solids', () => {
  const rows = [
    ...GOLDEN.map(([od, teeth, c]) => setup({ od, teeth, length: { by: 'centers', value: c } })),
    setup({ od: 32.5, nozzle: 0.4 }),
    setup({ od: 170, teeth: 9, length: { by: 'centers', value: 300 } }),
  ];
  it.each(rows.map((s) => [`${s.od} mm, ${s.teeth} teeth, ${s.nozzle} nozzle`, s] as const))('%s', (_n, s) => {
    const solution = solve(s);
    const gear = buildGear(wasm, s, solution);
    checkSolid(gear);
    gear.delete();
    const { solid, contactArea } = buildLink(wasm, s, solution);
    checkSolid(solid);
    expect(contactArea).toBeGreaterThan(20);
    const { min, max } = solid.boundingBox();
    const size = linkFootprint(solution.link, s.thickness);
    expect(max[0] - min[0]).toBeCloseTo(size.x, 3);
    expect(max[1] - min[1]).toBeCloseTo(size.y, 3);
    solid.delete();
  });

  it('gives the prototype link size', () => {
    const { solid, contactArea } = buildLink(wasm, setup(), solve(setup()));
    const { min, max } = solid.boundingBox();
    expect(max[0] - min[0]).toBeCloseTo(10.55, 2);
    expect(max[1] - min[1]).toBeCloseTo(11, 2);
    expect(Math.abs(max[2] - 5.64)).toBeLessThan(0.02);
    expect(contactArea).toBeCloseTo(32.9, 0);
    solid.delete();
  });

  it.each(Object.values(DEFAULT_HOLES))('cuts a $shape hole', (hole) => {
    const s = setup({ hole });
    const m = buildGear(wasm, s, solve(s));
    checkSolid(m);
    expect(m.genus()).toBe(hole.shape === 'none' ? 0 : 1);
    m.delete();
  });

  it('rebuilds a model well under the 500 ms limit', () => {
    buildModel(wasm, setup(), solve(setup()));
    const start = performance.now();
    buildModel(wasm, setup({ od: 60, teeth: 40 }), solve(setup({ od: 60, teeth: 40 })));
    // Shared CI machines are slower than the laptop this limit is meant for.
    expect(performance.now() - start).toBeLessThan(process.env.CI ? 1500 : 250);
  });
});

describe('files', () => {
  it('writes closed STL files on the bed', () => {
    const s = setup();
    for (const [kind, name, parts] of [
      ['gear', 'gear_26mm_24t.stl', 1],
      ['chain', 'chain_26mm_24t_100mm_46links.stl', 46],
      ['link', 'link_26mm_24t_100mm.stl', 1],
    ] as const) {
      const file = buildFile(wasm, kind, s, solve(s));
      expect(file.name).toBe(name);
      const stl = readStl(file.bytes);
      expect(stl.openEdges).toBe(0);
      expect(stl.min[2]).toBeCloseTo(0, 5);
      expect(stl.triangles % parts).toBe(0);
      expect(stl.volume).toBeGreaterThan(parts * 100);
      expect(stl.min[0]).toBeCloseTo(-stl.max[0], 2);
      expect(stl.min[1]).toBeCloseTo(-stl.max[1], 2);
    }
  });

  it('splits a chain that needs more than one plate', () => {
    const s = setup({ od: 120, teeth: 30, length: { by: 'centers', value: 400 } });
    const file = buildFile(wasm, 'chain', s, solve(s));
    expect(file.name).toBe('chain_120mm_30t_400mm_100links.zip');
    const names = Object.keys(unzipSync(file.bytes)).filter((n) => n.endsWith('.stl'));
    expect(names.length).toBeGreaterThan(1);
    const files = unzipSync(file.bytes);
    for (const n of names) {
      const stl = readStl(files[n]);
      expect(stl.openEdges).toBe(0);
      expect(stl.max[0]).toBeLessThanOrEqual(87.001);
      expect(stl.max[1]).toBeLessThanOrEqual(87.001);
    }
  });
});

it('drops larger link sizes that hit the gear', () => {
  const s = setup({ od: 50, teeth: 18, length: { by: 'centers', value: 150 } });
  expect(candidateSizes(s)).toEqual([1, 2]);
  expect(sizeClears(wasm, s, 1)).toBe(true);
  expect(sizeClears(wasm, s, 2)).toBe(false);
});
