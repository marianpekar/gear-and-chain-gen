import { type ChainFailure, linkDims, solveChain } from './chain';
import { gearDims } from './gear';
import { holeError, holeReach, scaleHole } from './holes';
import { layoutPlates, linkFootprint, type Size } from './layout';
import { DEFAULT_SETUP, PROFILES, RANGES, type Range } from './profiles';
import { centersFix, chainFixes, formatRuns, nearestCenters, nearestDiameters, show, validTeeth } from './suggest';
import type { Fix, GearDims, Hole, LinkDims, Note, Problem, Result, Setup } from './types';

/** Material kept between the hole and the bottom of the teeth. */
const HOLE_WALL = 1.5;

export function validate(s: Setup): Result {
  const ranges = rangeProblems(s);
  if (ranges.length > 0) return { ok: false, problems: ranges };

  const gear = gearDims(s.od, s.teeth);
  const problems: Problem[] = [];
  const hole = holeProblem(s, gear);
  if (hole) problems.push(hole);

  const solved = solveChain(gear, PROFILES[s.nozzle], s.length, s.linkSize);
  if (!solved.ok) {
    problems.push(chainProblem(s, solved.reason));
    return { ok: false, problems };
  }
  const { chain } = solved;
  const link = linkDims(gear, PROFILES[s.nozzle], chain, s.trim);
  const bed = bedProblem(s, link);
  if (bed) problems.push(bed);
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    solution: {
      gear,
      chain,
      link,
      notes: notes(s, chain.exact, chain.centers),
    },
  };
}

function rangeProblems(s: Setup): Problem[] {
  const out: Problem[] = [];
  const check = (
    field: keyof Setup, name: string, value: number, range: Range, unit: string,
    change: (v: number) => Partial<Setup>, integer = false,
  ): void => {
    const whole = !integer || Number.isInteger(value);
    if (Number.isFinite(value) && value >= range.min && value <= range.max && whole) return;
    // An empty field gets the default back.
    const near = Number.isFinite(value) ? Math.min(range.max, Math.max(range.min, value)) : fallback(field, s);
    const fixed = workable(s, field, integer ? Math.round(near) : near);
    out.push({
      code: 'range',
      field,
      message: `${name} must be ${integer ? 'a whole number ' : ''}from ${range.min} to ${range.max}${unit}.`,
      fixes: [{ label: `Use ${show(fixed)}${unit}`, change: change(fixed) }],
    });
  };
  check('od', 'Outside diameter', s.od, RANGES.od, ' mm', (od) => ({ od }));
  check('teeth', 'Teeth', s.teeth, RANGES.teeth, '', (teeth) => ({ teeth }), true);
  check('thickness', 'Gear thickness', s.thickness, RANGES.thickness, ' mm', (thickness) => ({ thickness }));
  if (s.length.by === 'centers') {
    check('length', 'Distance between gear centers', s.length.value, RANGES.centers, ' mm', (value) => ({ length: { by: 'centers', value } }));
  } else {
    check('length', 'Number of links', s.length.value, RANGES.links, '', (value) => ({ length: { by: 'links', value } }), true);
  }
  check('bed', 'Bed width', s.bed.x, RANGES.bed, ' mm', (x) => ({ bed: { ...s.bed, x } }));
  check('bed', 'Bed depth', s.bed.y, RANGES.bed, ' mm', (y) => ({ bed: { ...s.bed, y } }));
  check('spares', 'Spare links', s.spares, RANGES.spares, '', (spares) => ({ spares }), true);
  check('trim', 'Length trim', s.trim, RANGES.trim, ' mm', (trim) => ({ trim }));
  return out;
}

function fallback(field: keyof Setup, s: Setup): number {
  if (field === 'length') return s.length.by === 'centers' ? DEFAULT_SETUP.length.value : 44;
  if (field === 'bed') return DEFAULT_SETUP.bed.x;
  return DEFAULT_SETUP[field] as number;
}

/** Moves a suggested diameter or tooth count on to the nearest one that works. */
function workable(s: Setup, field: keyof Setup, value: number): number {
  if (field === 'od') {
    const { above, below } = nearestDiameters({ ...s, od: value });
    return above ?? below ?? value;
  }
  if (field === 'teeth') {
    const valid = validTeeth(s);
    if (valid.length > 0) return valid.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a));
  }
  return value;
}

function holeProblem(s: Setup, gear: GearDims): Problem | null {
  const wrong = holeError(s.hole);
  if (wrong) {
    return {
      code: 'hole-shape', field: 'hole', message: wrong.message,
      fixes: [{ label: `Use ${describeHole(wrong.fixed)}`, change: { hole: wrong.fixed } }],
    };
  }
  const limit = gear.rf - HOLE_WALL;
  const fits = (h: Hole, max: number): boolean => holeReach(h) <= max;
  if (fits(s.hole, limit)) return null;

  const fixes: Fix[] = [];
  for (let f = 0.99; f > 0.05; f -= 0.01) {
    const hole = scaleHole(s.hole, f);
    if (holeError(hole) || !fits(hole, limit)) continue;
    fixes.push({ label: `Use ${describeHole(hole)}`, change: { hole } });
    break;
  }
  for (let i = Math.ceil(s.od * 2); i <= RANGES.od.max * 2; i++) {
    const od = i / 2;
    if (!fits(s.hole, gearDims(od, s.teeth).rf - HOLE_WALL)) continue;
    // The larger gear must also leave the chain working.
    const better = nearestDiameters({ ...s, od }).above;
    if (better !== null) fixes.push({ label: `Use a ${show(better)} mm gear`, change: { od: better } });
    break;
  }
  if (fixes.length === 0) fixes.push({ label: 'Make no hole', change: { hole: { shape: 'none' } } });
  return {
    code: 'hole-too-big',
    field: 'hole',
    message: `The hole is too big for this gear. It reaches ${show(holeReach(s.hole))} mm from the center, and the limit is ${show(Math.max(0, limit))} mm.`,
    fixes,
  };
}

/** The sizes that a suggested hole would have, in words. */
function describeHole(h: Hole): string {
  switch (h.shape) {
    case 'none': return 'no hole';
    case 'round': return `a ${h.diameter} mm hole`;
    case 'dshaft': return `a ${h.diameter} mm hole with a ${h.flat} mm flat size`;
    case 'square': return `a ${h.acrossFlats} mm square`;
    case 'hexagon': return `a ${h.acrossFlats} mm hexagon`;
    case 'roundedRect': return `${h.width} x ${h.height} mm with a ${h.radius} mm radius`;
    case 'cross': return `a ${h.length} mm cross with ${h.armWidth} mm arms`;
    case 'keyway': return `a ${h.diameter} mm hole with a ${h.keyWidth} x ${h.keyDepth} mm keyway`;
  }
}

function bedProblem(s: Setup, link: LinkDims): Problem | null {
  const part = linkFootprint(link, s.thickness);
  const fits = (bed: Size): boolean =>
    Math.min(bed.x, bed.y) >= s.od && layoutPlates(part, 1, bed).length > 0;
  if (fits(s.bed)) return null;
  let side = Math.ceil(Math.max(s.od, s.bed.x, s.bed.y) / 10) * 10;
  while (!fits({ x: side, y: side })) side += 10;
  return {
    code: 'bed-too-small',
    field: 'bed',
    message: `The parts don't fit on a ${show(s.bed.x)} x ${show(s.bed.y)} mm bed.`,
    fixes: [{ label: `Use a ${side} x ${side} mm bed`, change: { bed: { x: side, y: side } } }],
  };
}

function chainProblem(s: Setup, reason: ChainFailure): Problem {
  const fixes = chainFixes(s, reason);
  const gear = `${show(s.od)} mm gear with ${s.teeth} teeth`;
  if (reason === 'too-short') {
    const min = `The gears would touch or nearly touch. Their centers must be at least ${show(s.od + 2)} mm apart.`;
    return {
      code: reason,
      field: 'length',
      message: s.length.by === 'links' ? `${s.length.value} links are too few. ${min}` : min,
      fixes,
    };
  }
  if (s.linkSize !== 'auto') {
    return {
      code: reason, field: 'linkSize',
      message: `Links that use every ${ordinal(s.linkSize)} tooth gap don't work on a ${gear}.`,
      fixes,
    };
  }
  const why = {
    'no-link-size': 'Links short enough to bend around this gear would be too small to print',
    'bar-too-thin': 'The gaps between the teeth are too narrow for a printable link',
    'root-too-close': 'The links would sit too close to the bottom of the teeth',
  }[reason];
  const teeth = validTeeth(s);
  const counts = teeth.length > 0 ? ` Tooth counts that work at this diameter: ${formatRuns(teeth)}.` : '';
  return {
    code: reason,
    field: 'teeth',
    message: `A ${gear} doesn't work with a ${s.nozzle} mm nozzle. ${why}.${counts}`,
    fixes,
  };
}

export function ordinal(n: number): string {
  return n === 1 ? 'single' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

function notes(s: Setup, exact: boolean, centers: number): Note[] {
  const out: Note[] = [];
  if (!exact && s.length.by === 'centers') {
    const { below, above } = nearestCenters(s, s.length.value);
    out.push({
      code: 'centers-inexact',
      message: `No whole number of links gives exactly ${show(s.length.value)} mm between centers. This chain needs ${centers.toFixed(2)} mm.`,
      fixes: [below, above].filter((v) => v !== null).map(centersFix),
    });
  }
  if (s.teeth < 17) {
    out.push({
      code: 'few-teeth',
      message: 'With fewer than 17 teeth the gear drives this chain well, but it may bind against another gear.',
      fixes: [],
    });
  }
  return out;
}
