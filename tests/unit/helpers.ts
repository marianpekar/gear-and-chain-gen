import Module, { type ManifoldToplevel } from 'manifold-3d';
import { linkDims, solveChain } from '../../src/core/chain';
import { linkClearance, toothClearance } from '../../src/core/clearance';
import { gearDims } from '../../src/core/gear';
import { PROFILES } from '../../src/core/profiles';
import type { Chain, GearDims, Nozzle } from '../../src/core/types';
import { linkPolygons } from '../../src/worker/shapes';

let loading: Promise<ManifoldToplevel> | undefined;
export function loadWasm(): Promise<ManifoldToplevel> {
  loading ??= Module().then((w) => { w.setup(); return w; });
  return loading;
}

/** OD, teeth, centers asked, k, N, p, Rj, bar, centers real (0.2 mm profile) */
export const GOLDEN = [
  [26, 24, 100, 2, 44, 6.25, 12.074, 1.32, 100],
  [26, 24, 101.5, 2, 44, 6.344, 12.255, 1.49, 101.5],
  [26, 23, 100, 2, 42, 6.557, 12.152, 1.49, 100],
  [20, 18, 80, 2, 35, 6.154, 8.996, 1.25, 80],
  [30, 12, 100, 1, 42, 6.667, 12.879, 2.77, 100],
  [50, 30, 200, 2, 56, 9.756, 23.462, 2.15, 200],
  [80, 60, 300, 2, 104, 8.108, 38.784, 1.77, 300],
  [120, 30, 400, 1, 98, 11.765, 56.275, 4.89, 400],
] as const;

export interface Case { gear: GearDims; chain: Chain; nozzle: Nozzle }

export function makeCase(od: number, teeth: number, centers: number, nozzle: Nozzle): Case | null {
  const gear = gearDims(od, teeth);
  const r = solveChain(gear, PROFILES[nozzle], { by: 'centers', value: centers });
  return r.ok ? { gear, chain: r.chain, nozzle } : null;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random valid setups with a fixed seed. */
export function randomCases(seed: number, nozzle: Nozzle, count: number, minModule = 0.8, maxModule = 3): Case[] {
  const random = mulberry32(seed);
  const out: Case[] = [];
  while (out.length < count) {
    const teeth = 9 + Math.floor(random() * 72);
    const od = (minModule + random() * (maxModule - minModule)) * (teeth + 2);
    const centers = od * (1.1 + 3 * random());
    if (od < 19 || od > 170) continue;
    const c = makeCase(od, teeth, centers, nozzle);
    if (c) out.push(c);
  }
  return out;
}

export async function measure(c: Case, trim = 0.1): Promise<{ bar: number; tie: number; link: number }> {
  const link = linkPolygons(await loadWasm(), linkDims(c.gear, PROFILES[c.nozzle], c.chain, trim));
  return { ...toothClearance(c.gear, c.chain, link), link: linkClearance(c.gear, c.chain, link) };
}

/** Setups that break the section 7 limits, described for the failure message. */
export async function failures(cases: Case[]): Promise<string[]> {
  const bad: string[] = [];
  const worst = { bar: 1, tie: 1, link: 1 };
  for (const c of cases) {
    const m = await measure(c);
    for (const key of ['bar', 'tie', 'link'] as const) worst[key] = Math.min(worst[key], m[key]);
    if (m.bar <= 0.03 || m.tie <= 0.03 || m.link <= 0.3) {
      bad.push(`${c.gear.od.toFixed(3)} mm, ${c.gear.teeth} teeth, C ${c.chain.centers.toFixed(2)}: ${JSON.stringify(m)}`);
    }
  }
  console.log(`worst of ${cases.length}: ${JSON.stringify(worst)}`);
  return bad;
}
