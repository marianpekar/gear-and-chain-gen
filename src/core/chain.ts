import { gapWidth } from './gear';
import type { Chain, ChainLength, GearDims, LinkDims, Profile } from './types';

export type ChainFailure = 'no-link-size' | 'bar-too-thin' | 'root-too-close' | 'too-short';
export type ChainResult = { ok: true; chain: Chain } | { ok: false; reason: ChainFailure };

const EPS = 1e-9;

export function pitchFor(g: GearDims, k: number): number {
  return 2 * (g.r + 0.075 * g.m) * Math.sin((Math.PI * k) / g.teeth);
}

/** Every k whose links are large enough to print and don't bend too far. */
export function linkSizes(g: GearDims, profile: Profile): number[] {
  const out: number[] = [];
  for (let k = 1; (360 * k) / g.teeth <= 40 + EPS; k++) {
    if (pitchFor(g, k) >= 6.25 * profile.minScale) out.push(k);
  }
  return out;
}

export function solveChain(
  g: GearDims,
  profile: Profile,
  length: ChainLength,
  linkSize: 'auto' | number = 'auto',
): ChainResult {
  const sizes = linkSizes(g, profile);
  const k = linkSize === 'auto' ? sizes[0] : sizes.find((x) => x === linkSize);
  if (k === undefined) return { ok: false, reason: 'no-link-size' };

  const turns = g.teeth / k;
  const nominal = pitchFor(g, k);
  const half = Math.sin((Math.PI * k) / g.teeth);
  let pitch = nominal;
  let exact = true;
  let links: number;
  if (length.by === 'centers') {
    links = Math.round((2 * length.value) / nominal + turns);
    const wanted = (2 * length.value) / (links - turns);
    const offset = (wanted / (2 * half) - g.r) / g.m;
    exact = links > turns && offset >= -0.12 - EPS && offset <= 0.3 + EPS;
    if (exact) pitch = wanted;
  } else {
    links = length.value;
  }
  const jointRadius = pitch / (2 * half);
  const centers = (pitch * (links - turns)) / 2;
  const bar = Math.min(gapWidth(g, jointRadius) - 2 * profile.barClearance, (2.6 * pitch) / 6.25);

  if (bar < profile.minBar) return { ok: false, reason: 'bar-too-thin' };
  if (jointRadius - bar / 2 - g.rf < 0.2) return { ok: false, reason: 'root-too-close' };
  if (centers < g.od + 2 - EPS) return { ok: false, reason: 'too-short' };
  return { ok: true, chain: { k, links, pitch, jointRadius, bar, centers, exact } };
}

export function linkDims(g: GearDims, profile: Profile, chain: Chain, trim: number): LinkDims {
  const { pitch: p, jointRadius: Rj, bar, k } = chain;
  const { play } = profile;
  const s = p / 6.25;
  const hx = p - play + trim;
  const rj = 1.3 * s;
  const rh = rj + play + 1.2 * s;
  const rr = 1.7 * s;
  const xw = rh + 0.3;
  const web = p - rr - 0.45 - xw;
  const d = Rj * Math.cos((Math.PI * k) / g.teeth);
  const mid = p / 2;
  const dx = xw <= mid && mid <= xw + web ? 0 : Math.min(Math.abs(xw - mid), Math.abs(xw + web - mid));
  const yTie = Math.max(Math.sqrt((g.ra + 0.45) ** 2 - dx * dx) - d, 0.5);
  const D = Math.max(yTie + 1.4 * s, rh + 0.3);
  const f0 = g.ra - Rj;
  const f1 = f0 + 0.8 * s;
  const fw = Math.max(bar / 2, Math.min(bar / 2 + 0.45 * s, bar < 2 * s ? 1.1 * s : bar / 2));
  return { p, s, play, bar, hx, rj, rh, rr, xw, web, yTie, D, f0, f1, fw };
}
