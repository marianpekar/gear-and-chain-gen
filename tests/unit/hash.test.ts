import { expect, it } from 'vitest';
import { DEFAULT_HOLES, DEFAULT_SETUP } from '../../src/core/profiles';
import type { Setup } from '../../src/core/types';
import { decodeSetup, encodeSetup } from '../../src/ui/hash';

it('round-trips every hole shape and option', () => {
  for (const hole of Object.values(DEFAULT_HOLES)) {
    const s: Setup = {
      ...DEFAULT_SETUP, od: 47.5, teeth: 31, hole, length: { by: 'links', value: 70 }, nozzle: 0.4,
      bed: { x: 250, y: 210 }, spares: 0, trim: 0.073, linkSize: 2,
    };
    expect(decodeSetup(`#${encodeSetup(s)}`)).toEqual(s);
  }
  expect(decodeSetup(encodeSetup(DEFAULT_SETUP))).toEqual(DEFAULT_SETUP);
});

it('falls back to defaults for missing or broken values', () => {
  expect(decodeSetup('')).toEqual(DEFAULT_SETUP);
  expect(decodeSetup('#od=abc&hole=toString_5&bed=axb&size=-1&nozzle=9')).toEqual(DEFAULT_SETUP);
});
