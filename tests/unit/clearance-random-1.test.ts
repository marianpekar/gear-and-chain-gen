import { expect, it } from 'vitest';
import { failures, randomCases } from './helpers';

// Split over several files so they run in parallel.
it('clearance simulation: random setups 0 to 100, 0.2 mm profile, module 0.8 to 3', async () => {
  const cases = randomCases(20260102, 0.2, 200, 0.8, 3).slice(0, 100);
  expect(await failures(cases)).toEqual([]);
}, 60_000);
