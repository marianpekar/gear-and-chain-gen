import type { GearDims, Pt } from './types';

const PRESSURE_ANGLE = (20 * Math.PI) / 180;
const inv = (a: number): number => Math.tan(a) - a;

export function gearDims(od: number, teeth: number): GearDims {
  const m = od / (teeth + 2);
  const r = (m * teeth) / 2;
  return { od, teeth, m, r, ra: r + m, rf: r - 1.25 * m, rb: r * Math.cos(PRESSURE_ANGLE) };
}

/** Half the tooth's angle at radius x. The last term thins each tooth by 0.05 mm. */
export function halfAngle(g: GearDims, x: number): number {
  return (
    Math.PI / (2 * g.teeth) + inv(PRESSURE_ANGLE) - inv(Math.acos(Math.min(1, g.rb / x))) - 0.025 / x
  );
}

/** Width between teeth at radius x. */
export function gapWidth(g: GearDims, x: number): number {
  return 2 * x * (Math.PI / g.teeth - halfAngle(g, x));
}

/** Counterclockwise gear outline. Tooth 0 is centered on the +x axis. */
export function gearOutline(g: GearDims, flankPoints = 14): Pt[] {
  const start = Math.max(g.rb, g.rf);
  const flank: Pt[] = []; // [radius, half angle]
  if (start > g.rf) flank.push([g.rf, halfAngle(g, start)]);
  for (let i = 0; i < flankPoints; i++) {
    const x = start + ((g.ra - start) * i) / (flankPoints - 1);
    flank.push([x, halfAngle(g, x)]);
  }
  const back = [...flank].reverse();
  const out: Pt[] = [];
  for (let t = 0; t < g.teeth; t++) {
    const c = (2 * Math.PI * t) / g.teeth;
    for (const [x, a] of flank) out.push([x * Math.cos(c - a), x * Math.sin(c - a)]);
    for (const [x, a] of back) out.push([x * Math.cos(c + a), x * Math.sin(c + a)]);
  }
  return out;
}
