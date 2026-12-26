import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { gearOutline } from '../core/gear';
import { holeOutline } from '../core/holes';
import { type Feature, FEATURES, featureWidths, linkOutlines } from '../core/outline';
import { layerHeight } from '../core/profiles';
import type { Setup, Solution } from '../core/types';
import { evaluate } from './shapes';

export interface Mesh {
  /** x, y, z per vertex */
  positions: Float32Array;
  /** three vertex indices per triangle */
  indices: Uint32Array;
}

/** The link's outline is pulled in by up to this much where it meets the bed. */
const RELIEF = 0.2;

type Deletable = { delete(): void };

/** Runs `fn` and frees every WASM object passed to `keep`, even if it throws. */
function scoped<T>(fn: (keep: <D extends Deletable>(object: D) => D) => T): T {
  const objects: Deletable[] = [];
  try {
    return fn((o) => { objects.push(o); return o; });
  } finally {
    for (const o of objects) o.delete();
  }
}

/** One gear, flat on the bed. The caller must delete the result. */
export function buildGear(wasm: ManifoldToplevel, setup: Setup, { gear }: Solution): Manifold {
  return scoped((keep) => {
    let section: CrossSection = keep(new wasm.CrossSection([gearOutline(gear)]));
    const hole = holeOutline(setup.hole);
    if (hole) section = keep(section.subtract(keep(new wasm.CrossSection([hole]))));
    return section.extrude(setup.thickness);
  });
}

/** One link, outer face on the bed. The caller must delete the solid. */
export function buildLink(
  wasm: ManifoldToplevel,
  setup: Setup,
  { link }: Solution,
): { solid: Manifold; contactArea: number } {
  return scoped((keep) => {
    const { Manifold } = wasm;
    const shapes = linkOutlines(link);
    const widths = featureWidths(setup.thickness, link.s);
    const sections = {} as Record<Feature, CrossSection>;
    for (const f of FEATURES) sections[f] = keep(evaluate(wasm, shapes[f]));

    const parts = FEATURES.flatMap((f) => {
      const [w0, w1] = widths[f];
      if (w0 === 0) return [keep(keep(sections[f].extrude(2 * w1)).translate([0, 0, -w1]))];
      const upper = keep(keep(sections[f].extrude(w1 - w0)).translate([0, 0, w0]));
      return [upper, keep(upper.mirror([0, 0, 1]))];
    });
    const upright = keep(keep(Manifold.union(parts)).rotate([-90, 0, 0]));
    const body = keep(upright.translate([0, 0, link.D]));

    // First-layer relief, in steps one layer high. Each step reaches a little way
    // into the material above it, so that the union has no faces that only touch.
    const layer = layerHeight(setup.nozzle);
    const steps = Math.round(RELIEF / layer);
    const pieces = [keep(body.trimByPlane([0, 0, 1], RELIEF))];
    let contactArea = 0;
    for (let i = 0; i < steps; i++) {
      const outline = keep(body.slice((i + 0.5) * layer));
      const inset = keep(outline.offset(-RELIEF * (1 - i / steps), 'Miter'));
      if (i === 0) contactArea = inset.area();
      pieces.push(keep(keep(inset.extrude(1.5 * layer)).translate([0, 0, i * layer])));
    }
    return { solid: Manifold.union(pieces), contactArea };
  });
}

export function toMesh(solid: Manifold): Mesh {
  const mesh = solid.getMesh();
  const n = mesh.numProp;
  const count = mesh.vertProperties.length / n;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) positions[3 * i + c] = mesh.vertProperties[n * i + c];
  }
  return { positions, indices: mesh.triVerts.slice() };
}
