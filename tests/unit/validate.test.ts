import { describe, expect, it } from 'vitest';
import { holeOutline, holeReach } from '../../src/core/holes';
import { DEFAULT_HOLES, DEFAULT_SETUP } from '../../src/core/profiles';
import { formatRuns } from '../../src/core/suggest';
import type { Setup, Solution } from '../../src/core/types';
import { validate } from '../../src/core/validate';

const setup = (change: Partial<Setup> = {}): Setup => ({ ...DEFAULT_SETUP, ...change });
const solve = (change: Partial<Setup> = {}): Solution => {
  const r = validate(setup(change));
  if (!r.ok) throw new Error(r.problems[0].message);
  return r.solution;
};

describe('validate', () => {
  it('gives the prototype for the default setup', () => {
    const { chain, notes } = solve();
    expect(chain.links).toBe(44);
    expect(chain.pitch).toBeCloseTo(6.25, 6);
    expect(chain.centers).toBeCloseTo(100, 6);
    expect(notes).toEqual([]);
  });

  const broken: [string, Partial<Setup>][] = [
    ['too many teeth for the nozzle', { nozzle: 0.4 }],
    ['teeth in the gap', { teeth: 14 }],
    ['bar too thin', { od: 24, teeth: 30 }],
    ['0.4 profile on a small gear', { od: 20, nozzle: 0.4 }],
    ['centers too close', { length: { by: 'centers', value: 25 } }],
    ['too few links', { length: { by: 'links', value: 14 } }],
    ['hole too big', { hole: { shape: 'round', diameter: 24 } }],
    ['flat bigger than shaft', { hole: { shape: 'dshaft', diameter: 3, flat: 4 } }],
    ['fractional teeth', { teeth: 24.5 }],
    ['missing number', { od: NaN }],
    ['gear below the range', { od: 10 }],
    ['too many teeth', { teeth: 200 }],
    ['gear wider than the bed', { od: 100, bed: { x: 80, y: 80 }, length: { by: 'centers', value: 200 } }],
    ['link size that does not exist', { linkSize: 7 }],
    ['link size too small', { linkSize: 1 }],
  ];
  it.each(broken)('%s: every suggested fix works', (_name, change) => {
    const r = validate(setup(change));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    for (const p of r.problems) {
      expect(p.message).not.toMatch(/NaN|undefined/);
      expect(p.fixes.length).toBeGreaterThan(0);
      for (const f of p.fixes) {
        const after = validate({ ...setup(change), ...f.change });
        expect(after.ok, `${f.label}: ${after.ok ? '' : after.problems[0].message}`).toBe(true);
      }
    }
  });

  it('suggests 18 teeth or 32.5 mm for the 0.4 mm nozzle', () => {
    const r = validate(setup({ nozzle: 0.4 }));
    if (r.ok) throw new Error('should fail');
    expect(r.problems[0].fixes.map((f) => f.label)).toEqual(
      expect.arrayContaining(['Use 18 teeth', 'Use a 32.5 mm gear', 'Use a 0.2 mm nozzle']),
    );
  });

  it('offers reachable center distances on both sides', () => {
    let seen = 0;
    for (let c = 30; c < 60; c += 0.25) {
      const s = solve({ length: { by: 'centers', value: c } });
      const note = s.notes.find((n) => n.code === 'centers-inexact');
      expect(note === undefined).toBe(s.chain.exact);
      if (!note) continue;
      seen++;
      expect(note.fixes).toHaveLength(2);
      const values = note.fixes.map((f) => f.change.length!.value);
      expect(values[0]).toBeLessThan(c);
      expect(values[1]).toBeGreaterThan(c);
      for (const f of note.fixes) expect(solve(f.change).chain.exact).toBe(true);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('notes gears with fewer than 17 teeth', () => {
    expect(solve({ teeth: 11 }).notes.map((n) => n.code)).toContain('few-teeth');
  });
});

describe('holes', () => {
  it.each(Object.values(DEFAULT_HOLES).filter((h) => h.shape !== 'none'))('$shape is a counterclockwise loop', (hole) => {
    const pts = holeOutline(hole)!;
    let area = 0;
    pts.forEach(([x, y], i) => {
      const [u, v] = pts[(i + 1) % pts.length];
      area += (x * v - u * y) / 2;
      expect(Math.hypot(u - x, v - y)).toBeGreaterThan(1e-4);
    });
    expect(area).toBeGreaterThan(1);
  });
  it('cuts holes exactly as entered', () => {
    expect(holeReach({ shape: 'round', diameter: 3.2 })).toBeCloseTo(1.6, 6);
    expect(holeReach({ shape: 'square', acrossFlats: 4 })).toBeCloseTo(2 * Math.SQRT2, 6);
    expect(holeReach({ shape: 'hexagon', acrossFlats: 5 })).toBeCloseTo(2.5 / Math.cos(Math.PI / 6), 6);
    const d = holeOutline({ shape: 'dshaft', diameter: 3.2, flat: 2.7 })!.map((p) => p[1]);
    expect(Math.max(...d)).toBeCloseTo(1.1, 6);
    expect(Math.min(...d)).toBeCloseTo(-1.6, 2);
  });
});

it('formats runs of tooth counts', () => {
  expect(formatRuns([9, 10, 11, 18, 27, 28])).toBe('9 to 11, 18, 27, 28');
});
