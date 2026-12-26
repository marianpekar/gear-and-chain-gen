import { strToU8, zipSync } from 'fflate';
import type { ManifoldToplevel } from 'manifold-3d';
import { linkDims, linkSizes, solveChain } from '../core/chain';
import { passesClearance } from '../core/clearance';
import { baseName, type FileKind } from '../core/files';
import { gearDims } from '../core/gear';
import { layoutPlates, linkFootprint } from '../core/layout';
import { DEFAULT_SETUP, PROFILES } from '../core/profiles';
import type { Setup, Solution } from '../core/types';
import { linkPolygons } from './shapes';
import { buildGear, buildLink, type Mesh, toMesh } from './solids';
import { writeStl } from './stl';

export interface Model { gear: Mesh; link: Mesh; contactArea: number }
export interface OutputFile { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }

export function gearMesh(wasm: ManifoldToplevel, setup: Setup, solution: Solution): Mesh {
  const solid = buildGear(wasm, setup, solution);
  try { return toMesh(solid); } finally { solid.delete(); }
}

export function linkMesh(wasm: ManifoldToplevel, setup: Setup, solution: Solution): { mesh: Mesh; contactArea: number } {
  const { solid, contactArea } = buildLink(wasm, setup, solution);
  try { return { mesh: toMesh(solid), contactArea }; } finally { solid.delete(); }
}

export function buildModel(wasm: ManifoldToplevel, setup: Setup, solution: Solution): Model {
  const { mesh, contactArea } = linkMesh(wasm, setup, solution);
  return { gear: gearMesh(wasm, setup, solution), link: mesh, contactArea };
}

/** Link sizes that follow the rules. Larger ones may still hit the gear. */
export function candidateSizes(setup: Setup): number[] {
  const gear = gearDims(setup.od, setup.teeth);
  return linkSizes(gear, PROFILES[setup.nozzle]).filter(
    (k) => solveChain(gear, PROFILES[setup.nozzle], setup.length, k).ok,
  );
}

/** Runs the clearance simulation for one link size. Takes about 50 ms. */
export function sizeClears(wasm: ManifoldToplevel, setup: Setup, k: number): boolean {
  const gear = gearDims(setup.od, setup.teeth);
  const profile = PROFILES[setup.nozzle];
  const solved = solveChain(gear, profile, setup.length, k);
  if (!solved.ok) return false;
  const link = linkPolygons(wasm, linkDims(gear, profile, solved.chain, DEFAULT_SETUP.trim));
  return passesClearance(gear, solved.chain, link);
}

export function buildFile(wasm: ManifoldToplevel, kind: FileKind, setup: Setup, solution: Solution): OutputFile {
  const base = baseName(kind, setup, solution);
  if (kind === 'gear') {
    return { name: `${base}.stl`, type: 'model/stl', bytes: writeStl(gearMesh(wasm, setup, solution)) };
  }
  const { mesh } = linkMesh(wasm, setup, solution);
  const size = linkFootprint(solution.link, setup.thickness);
  const count = kind === 'link' ? 1 : solution.chain.links + setup.spares;
  // The link's own pin is at x = 0, so shift each copy to center its footprint.
  const offset = size.x / 2 - solution.link.rr;
  const plates = layoutPlates(size, count, setup.bed).map((plate) =>
    writeStl(mesh, plate.map(({ x, y }) => ({ x: x - offset, y }))),
  );
  if (plates.length === 1) return { name: `${base}.stl`, type: 'model/stl', bytes: plates[0] };
  const entries: Record<string, Uint8Array> = {};
  plates.forEach((bytes, i) => { entries[`${base}_plate${i + 1}of${plates.length}.stl`] = bytes; });
  entries['README.txt'] = strToU8(`${plates.length} plates, ${count} links in total. Print every plate once.\n`);
  return { name: `${base}.zip`, type: 'application/zip', bytes: zipSync(entries, { level: 6 }) };
}
