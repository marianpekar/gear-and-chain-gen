import type { Hole, HoleShape, Nozzle, Profile, Setup } from './types';

export const PROFILES: Record<Nozzle, Profile> = {
  0.2: { play: 0.2, barClearance: 0.185, minBar: 1.0, minScale: 0.94 },
  0.4: { play: 0.25, barClearance: 0.2, minBar: 1.25, minScale: 1.25 },
};

export interface Range { min: number; max: number }

export const RANGES = {
  od: { min: 19, max: 170 },
  teeth: { min: 9, max: 80 },
  thickness: { min: 2, max: 12 },
  centers: { min: 21, max: 2000 },
  links: { min: 3, max: 800 },
  bed: { min: 60, max: 1000 },
  spares: { min: 0, max: 10 },
  trim: { min: 0, max: 0.2 },
} satisfies Record<string, Range>;

/** Holes are cut exactly as entered, so these include 0.1 mm of clearance per side. */
export const DEFAULT_HOLES: { [S in HoleShape]: Extract<Hole, { shape: S }> } = {
  none: { shape: 'none' },
  round: { shape: 'round', diameter: 3.2 },
  dshaft: { shape: 'dshaft', diameter: 3.2, flat: 2.7 },
  square: { shape: 'square', acrossFlats: 4.2 },
  hexagon: { shape: 'hexagon', acrossFlats: 5.2 },
  roundedRect: { shape: 'roundedRect', width: 6.2, height: 4.2, radius: 1.1 },
  cross: { shape: 'cross', length: 5, armWidth: 2 },
  keyway: { shape: 'keyway', diameter: 5.2, keyWidth: 2.2, keyDepth: 1 },
};

export const DEFAULT_SETUP: Setup = {
  od: 26,
  teeth: 24,
  thickness: 3.2,
  hole: DEFAULT_HOLES.dshaft,
  length: { by: 'centers', value: 100 },
  nozzle: 0.2,
  bed: { x: 180, y: 180 },
  spares: 2,
  trim: 0.1,
  linkSize: 'auto',
};

/** Layer height recommended for a nozzle. */
export const layerHeight = (nozzle: Nozzle): number => (nozzle === 0.2 ? 0.1 : 0.2);
