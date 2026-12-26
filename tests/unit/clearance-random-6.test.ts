import { expect, it } from 'vitest';
import { failures, randomCases } from './helpers';

// Split over several files so they run in parallel.
it('clearance simulation: random setups 0 to 50, 0.4 mm profile, module 3 to 15', async () => {
  const cases = randomCases(20260108, 0.4, 50, 3, 15).slice(0, 50);
  expect(await failures(cases)).toEqual([]);
}, 60_000);
