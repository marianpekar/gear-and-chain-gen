export type Pt = [number, number];
export type Polygons = Pt[][];

export type Hole =
  | { shape: 'none' }
  | { shape: 'round'; diameter: number }
  /** `flat` is measured from the flat to the opposite side of the shaft. */
  | { shape: 'dshaft'; diameter: number; flat: number }
  | { shape: 'square'; acrossFlats: number }
  | { shape: 'hexagon'; acrossFlats: number }
  | { shape: 'roundedRect'; width: number; height: number; radius: number }
  /** Two equal bars of `length` x `armWidth`, crossing at the center. */
  | { shape: 'cross'; length: number; armWidth: number }
  /** `keyDepth` is how far the keyway reaches beyond the circle. */
  | { shape: 'keyway'; diameter: number; keyWidth: number; keyDepth: number };

export type HoleShape = Hole['shape'];
export type Nozzle = 0.2 | 0.4;
export type ChainLength = { by: 'centers' | 'links'; value: number };

export interface Setup {
  od: number;
  teeth: number;
  thickness: number;
  hole: Hole;
  length: ChainLength;
  nozzle: Nozzle;
  bed: { x: number; y: number };
  spares: number;
  trim: number;
  /** Bars use every k-th tooth gap; 'auto' takes the smallest k allowed. */
  linkSize: 'auto' | number;
}

export interface Profile {
  play: number;
  barClearance: number;
  minBar: number;
  minScale: number;
}

export interface GearDims {
  od: number;
  teeth: number;
  /** module */
  m: number;
  /** pitch radius */
  r: number;
  /** tip radius */
  ra: number;
  /** root radius */
  rf: number;
  /** base radius */
  rb: number;
}

export interface Chain {
  k: number;
  links: number;
  pitch: number;
  /** radius of the joints on the gear */
  jointRadius: number;
  bar: number;
  centers: number;
  /** the requested center distance is met */
  exact: boolean;
}

export interface LinkDims {
  p: number; s: number; play: number; bar: number;
  hx: number; rj: number; rh: number; rr: number;
  xw: number; web: number; yTie: number; D: number;
  f0: number; f1: number; fw: number;
}

export interface Fix {
  label: string;
  change: Partial<Setup>;
}

export interface Problem {
  code: string;
  field: keyof Setup;
  message: string;
  fixes: Fix[];
}

export interface Note {
  code: string;
  message: string;
  fixes: Fix[];
}

export interface Solution {
  gear: GearDims;
  chain: Chain;
  link: LinkDims;
  notes: Note[];
}

export type Result = { ok: true; solution: Solution } | { ok: false; problems: Problem[] };
