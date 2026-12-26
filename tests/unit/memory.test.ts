import type { Manifold } from 'manifold-3d';
import { expect, it } from 'vitest';
import { DEFAULT_SETUP } from '../../src/core/profiles';
import { validate } from '../../src/core/validate';
import { buildModel } from '../../src/worker/engine';
import { buildLink } from '../../src/worker/solids';
import { loadWasm } from './helpers';

it('frees WASM memory between edits', async () => {
  const wasm = await loadWasm();
  const r = validate(DEFAULT_SETUP);
  if (!r.ok) throw new Error('default setup must be valid');
  /** Growth of process memory in MB while running `fn` n times. */
  const growth = (n: number, fn: () => void): number => {
    const before = process.memoryUsage().rss;
    for (let i = 0; i < n; i++) fn();
    return (process.memoryUsage().rss - before) / 1e6;
  };
  growth(60, () => buildModel(wasm, DEFAULT_SETUP, r.solution)); // warm up
  const clean = growth(100, () => buildModel(wasm, DEFAULT_SETUP, r.solution));
  // The same number of undeleted solids shows that the measurement notices a leak.
  const kept: Manifold[] = [];
  const leaking = growth(100, () => { kept.push(buildLink(wasm, DEFAULT_SETUP, r.solution).solid); });
  kept.forEach((m) => m.delete());
  console.log(`growth: ${clean.toFixed(1)} MB clean, ${leaking.toFixed(1)} MB leaking`);
  expect(leaking).toBeGreaterThan(25);
  expect(clean).toBeLessThan(leaking / 2);
}, 40_000);
