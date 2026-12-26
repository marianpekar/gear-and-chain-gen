import type { CrossSection, ManifoldToplevel } from 'manifold-3d';
import { type Feature, FEATURES, type FeaturePolygons, linkOutlines, type Shape } from '../core/outline';
import type { LinkDims, Polygons } from '../core/types';

/** Turns shape data into a CrossSection. The caller must delete the result. */
export function evaluate(wasm: ManifoldToplevel, shape: Shape): CrossSection {
  const { CrossSection } = wasm;
  if (shape.op === 'polygon') return new CrossSection([shape.points]);
  const items = shape.items.map((s) => evaluate(wasm, s));
  let out: CrossSection;
  if (shape.op === 'union') {
    out = CrossSection.union(items);
  } else if (shape.op === 'intersect') {
    out = CrossSection.intersection(items);
  } else {
    const from = evaluate(wasm, shape.from);
    out = CrossSection.difference([from, ...items]);
    from.delete();
  }
  for (const i of items) i.delete();
  return out;
}

export function linkPolygons(wasm: ManifoldToplevel, link: LinkDims): FeaturePolygons {
  const shapes = linkOutlines(link);
  const out = {} as Record<Feature, Polygons>;
  for (const f of FEATURES) {
    const section = evaluate(wasm, shapes[f]);
    out[f] = section.toPolygons() as Polygons;
    section.delete();
  }
  return out;
}
