import { expect, it } from 'vitest';
import { failures, randomCases } from './helpers';

// Split over several files so they run in parallel.
it('clearance simulation: random setups 100 to 200, 0.4 mm profile, module 0.8 to 3', async () => {
  const cases = randomCases(20260104, 0.4, 200, 0.8, 3).slice(100, 200);
  expect(await failures(cases)).toEqual([]);
}, 60_000);
