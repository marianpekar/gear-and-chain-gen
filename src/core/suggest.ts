import { type ChainFailure, solveChain } from './chain';
import { gearDims } from './gear';
import { PROFILES, RANGES } from './profiles';
import type { Fix, Setup } from './types';

const round2 = (x: number): number => Math.round(x * 100) / 100;
/** Drops floating point noise, so 32.5 doesn't show as 32.50000001. */
export const show = (x: number): string => String(round2(x));

/** Does the gear and chain part of this setup work? The hole isn't considered. */
export function chainWorks(s: Setup): boolean {
  return solveChain(gearDims(s.od, s.teeth), PROFILES[s.nozzle], s.length, s.linkSize).ok;
}

/** Tooth counts that work with everything else unchanged. They can have gaps. */
export function validTeeth(s: Setup): number[] {
  const out: number[] = [];
  for (let teeth = RANGES.teeth.min; teeth <= RANGES.teeth.max; teeth++) {
    if (chainWorks({ ...s, teeth })) out.push(teeth);
  }
  return out;
}

/** [9,10,11,18] -> "9 to 11, 18" */
export function formatRuns(values: number[]): string {
  const runs: [number, number][] = [];
  for (const v of values) {
    const last = runs.at(-1);
    if (last && v === last[1] + 1) last[1] = v;
    else runs.push([v, v]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} to ${b}`)).join(', ');
}

/** First value from `start` in the given direction that passes `test`. */
function scan(start: number, step: number, end: number, test: (x: number) => boolean): number | null {
  const n = Math.floor(Math.abs(end - start) / Math.abs(step) + 1e-6);
  const grid = Math.round(1 / Math.abs(step));
  const first = step > 0 ? Math.ceil(start * grid - 1e-6) : Math.floor(start * grid + 1e-6);
  for (let i = 0; i <= n; i++) {
    const x = (first + Math.sign(step) * i) / grid;
    if (step > 0 ? x > end : x < end) return null;
    if (test(x)) return x;
  }
  return null;
}

export function nearestDiameters(s: Setup): { below: number | null; above: number | null } {
  const test = (od: number): boolean => chainWorks({ ...s, od });
  return {
    below: scan(s.od, -0.1, RANGES.od.min, test),
    above: scan(s.od, 0.1, RANGES.od.max, test),
  };
}

/** Nearest center distances, below and above, that a whole number of links meets exactly. */
export function nearestCenters(s: Setup, from: number): { below: number | null; above: number | null } {
  const g = gearDims(s.od, s.teeth);
  const test = (value: number): boolean => {
    const r = solveChain(g, PROFILES[s.nozzle], { by: 'centers', value }, s.linkSize);
    return r.ok && r.chain.exact;
  };
  return {
    below: scan(from, -0.01, Math.max(RANGES.centers.min, from - 60), test),
    above: scan(from, 0.01, Math.min(RANGES.centers.max, Math.max(from, s.od) + 60), test),
  };
}

export function fewestLinks(s: Setup): number | null {
  return scan(RANGES.links.min, 1, RANGES.links.max, (value) =>
    chainWorks({ ...s, length: { by: 'links', value } }),
  );
}

export const centersFix = (value: number): Fix => ({
  label: `Use ${show(value)} mm between centers`,
  change: { length: { by: 'centers', value } },
});

/** Changes that make the chain work, each checked against the real rules. */
export function chainFixes(s: Setup, reason: ChainFailure): Fix[] {
  const fixes: Fix[] = [];
  if (s.linkSize !== 'auto' && chainWorks({ ...s, linkSize: 'auto' })) {
    fixes.push({ label: 'Use the automatic link size', change: { linkSize: 'auto' } });
  }
  if (reason === 'too-short') {
    if (s.length.by === 'links') {
      const n = fewestLinks(s);
      if (n !== null) fixes.push({ label: `Use ${n} links`, change: { length: { by: 'links', value: n } } });
    } else {
      const { above } = nearestCenters(s, s.length.value);
      if (above !== null) fixes.push(centersFix(above));
    }
    return fixes;
  }
  const teeth = validTeeth(s);
  const fewer = teeth.filter((t) => t < s.teeth).at(-1);
  const more = teeth.find((t) => t > s.teeth);
  for (const t of [fewer, more]) {
    if (t !== undefined) fixes.push({ label: `Use ${t} teeth`, change: { teeth: t } });
  }
  const { above } = nearestDiameters(s);
  if (above !== null) fixes.push({ label: `Use a ${show(above)} mm gear`, change: { od: above } });
  if (s.length.by === 'centers' && reason !== 'no-link-size') {
    const c = nearestCenters(s, s.length.value);
    for (const v of [c.below, c.above]) {
      if (v !== null && Math.abs(v - s.length.value) < 10) fixes.push(centersFix(v));
    }
  }
  if (s.nozzle === 0.4 && chainWorks({ ...s, nozzle: 0.2 })) {
    fixes.push({ label: 'Use a 0.2 mm nozzle', change: { nozzle: 0.2 } });
  }
  if (fixes.length === 0) {
    // Nothing works on its own, so change the diameter and the tooth count together.
    for (let od = Math.ceil(s.od); od <= RANGES.od.max; od++) {
      const options = validTeeth({ ...s, od, linkSize: 'auto' });
      if (options.length === 0) continue;
      const t = options.reduce((a, b) => (Math.abs(b - s.teeth) < Math.abs(a - s.teeth) ? b : a));
      fixes.push({ label: `Use a ${od} mm gear with ${t} teeth`, change: { od, teeth: t, linkSize: 'auto' } });
      break;
    }
  }
  return fixes;
}
