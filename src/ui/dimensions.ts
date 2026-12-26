import type { Camera } from 'three';
import { Vector3 } from 'three';
import { holeReach } from '../core/holes';
import { show } from '../core/suggest';
import type { Hole } from '../core/types';

export type P3 = [number, number, number];
export interface Extent { min: P3; max: P3 }

/** A dimension line from `a` to `b`, with thin lines back to the measured points. */
export interface Dimension {
  label: string;
  a: P3;
  b: P3;
  fromA: P3;
  fromB: P3;
  /** direction away from the part, where the label goes */
  out: P3;
}

type Axis = 0 | 1 | 2;

/** Measures from `lo` to `hi` along `axis`. The line sits at `at` on the other axes, moved by `out`. */
function along(axis: Axis, lo: number, hi: number, at: P3, out: P3, label = show(hi - lo)): Dimension {
  const point = (v: number, moved: boolean): P3 => {
    const p: P3 = [at[0], at[1], at[2]];
    if (moved) for (let i = 0; i < 3; i++) p[i] += out[i];
    p[axis] = v;
    return p;
  };
  return { label, a: point(lo, true), b: point(hi, true), fromA: point(lo, false), fromB: point(hi, false), out };
}

function holeDimensions(hole: Hole, top: number): Dimension[] {
  if (hole.shape === 'none') return [];
  const reach = holeReach(hole);
  const gap = Math.max(0.6, reach * 0.35);
  // Lines start at the hole and end just outside it, on the gear's upper face.
  const below = (w: number, label = show(w)): Dimension =>
    along(0, -w / 2, w / 2, [0, 0, top], [0, -reach - gap, 0], label);
  const above = (w: number): Dimension => along(0, -w / 2, w / 2, [0, 0, top], [0, reach + gap, 0]);
  const beside = (lo: number, hi: number): Dimension => along(1, lo, hi, [0, 0, top], [reach + gap, 0, 0]);
  switch (hole.shape) {
    case 'round': return [below(hole.diameter, `⌀${show(hole.diameter)}`)];
    case 'dshaft': return [
      below(hole.diameter, `⌀${show(hole.diameter)}`),
      beside(-hole.diameter / 2, hole.flat - hole.diameter / 2),
    ];
    case 'square': return [below(hole.acrossFlats)];
    case 'hexagon': return [beside(-hole.acrossFlats / 2, hole.acrossFlats / 2)];
    case 'roundedRect': return [below(hole.width), beside(-hole.height / 2, hole.height / 2)];
    case 'cross': return [below(hole.length), above(hole.armWidth)];
    case 'keyway': return [
      below(hole.diameter, `⌀${show(hole.diameter)}`),
      above(hole.keyWidth),
      beside(hole.diameter / 2, hole.diameter / 2 + hole.keyDepth),
    ];
  }
}

export function gearDimensions(od: number, thickness: number, hole: Hole): Dimension[] {
  const r = od / 2;
  const gap = od * 0.1;
  return [
    along(0, -r, r, [0, 0, thickness], [0, -r - gap, 0], `⌀${show(od)}`),
    along(2, 0, thickness, [r, 0, 0], [gap, 0, 0]),
    ...holeDimensions(hole, thickness),
  ];
}

/** Length, width and height of a part standing on the bed. */
export function boxDimensions({ min, max }: Extent): Dimension[] {
  const gap = (max[0] - min[0]) * 0.13;
  return [
    along(0, min[0], max[0], [0, min[1], 0], [0, -gap, 0]),
    along(1, min[1], max[1], [max[0], 0, 0], [gap, 0, 0]),
    along(2, min[2], max[2], [min[0], min[1], 0], [-gap, 0, 0]),
  ];
}

export function assemblyDimensions(centers: number, { min, max }: Extent): Dimension[] {
  const gap = (max[1] - min[1]) * 0.2;
  const low = min[2];
  const front = min[1];
  return [
    // The thin lines start at the shafts.
    { ...along(0, -centers / 2, centers / 2, [0, front, low], [0, -gap, 0]),
      fromA: [-centers / 2, 0, 0], fromB: [centers / 2, 0, 0] },
    along(0, min[0], max[0], [0, 0, low], [0, front - 2.5 * gap, 0], (max[0] - min[0]).toFixed(1)),
    along(1, min[1], max[1], [centers / 2, 0, low], [max[0] - centers / 2 + gap, 0, 0], (max[1] - min[1]).toFixed(1)),
    along(2, min[2], max[2], [min[0], 0, 0], [-gap, 0, 0]),
  ];
}

export function bedDimensions(w: number, d: number, cx: number): Dimension[] {
  const gap = Math.max(w, d) * 0.05;
  return [
    along(0, cx - w / 2, cx + w / 2, [0, -d / 2, 0], [0, -gap, 0], show(w)),
    along(1, -d / 2, d / 2, [cx - w / 2, 0, 0], [-gap, 0, 0]),
  ];
}

const SVG = 'http://www.w3.org/2000/svg';
const ARROW = 7;

/** Draws dimensions over the 3D view, so that they stay sharp and are never hidden by the part. */
export class DimensionOverlay {
  private readonly svg = document.createElementNS(SVG, 'svg');
  private items: { d: Dimension; thin: SVGPathElement; line: SVGPathElement; arrows: SVGPathElement; text: SVGTextElement }[] = [];

  constructor(parent: HTMLElement) {
    this.svg.classList.add('dimensions');
    this.svg.setAttribute('aria-hidden', 'true');
    parent.append(this.svg);
  }

  set(dimensions: Dimension[]): void {
    const path = (name: string): SVGPathElement => {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('class', name);
      return p;
    };
    this.items = dimensions.map((d) => {
      const text = document.createElementNS(SVG, 'text');
      text.textContent = d.label;
      return { d, thin: path('thin'), line: path('line'), arrows: path('arrows'), text };
    });
    // Labels last, so no line crosses them.
    this.svg.replaceChildren(
      ...this.items.flatMap((i) => [i.thin, i.line, i.arrows]),
      ...this.items.map((i) => i.text),
    );
  }

  draw(camera: Camera, width: number, height: number): void {
    const project = (p: P3): { x: number; y: number; visible: boolean } => {
      const v = new Vector3(...p).project(camera);
      return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, visible: v.z > -1 && v.z < 1 };
    };
    for (const { d, thin, line, arrows, text } of this.items) {
      const [a, b, fa, fb] = [d.a, d.b, d.fromA, d.fromB].map(project);
      const mid = d.a.map((v, i) => (v + d.b[i]) / 2) as P3;
      const m = project(mid);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      // Seen end-on, a dimension line shrinks to a dot and says nothing.
      const visible = [a, b, fa, fb].every((p) => p.visible) && length > 5;
      for (const e of [thin, line, arrows, text]) e.style.display = visible ? '' : 'none';
      if (!visible) continue;

      const f = (n: number): string => n.toFixed(1);
      thin.setAttribute('d', `M${f(fa.x)} ${f(fa.y)}L${f(a.x)} ${f(a.y)}M${f(fb.x)} ${f(fb.y)}L${f(b.x)} ${f(b.y)}`);
      const ux = (b.x - a.x) / length;
      const uy = (b.y - a.y) / length;
      const size = Math.min(ARROW, length / 3);
      const head = (x: number, y: number, s: number): string => {
        const bx = x + ux * size * s;
        const by = y + uy * size * s;
        const w = size * 0.35;
        return `M${f(x)} ${f(y)}L${f(bx - uy * w)} ${f(by + ux * w)}L${f(bx + uy * w)} ${f(by - ux * w)}Z`;
      };
      arrows.setAttribute('d', head(a.x, a.y, 1) + head(b.x, b.y, -1));

      // Long lines carry their label in the middle. Short ones have it beside them,
      // on the side facing away from the part.
      const o = project(mid.map((v, i) => v + d.out[i] * 0.1) as P3);
      let nx = -uy;
      let ny = ux;
      if (nx * (o.x - m.x) + ny * (o.y - m.y) < 0) { nx = -nx; ny = -ny; }
      const textWidth = d.label.length * 8.4;
      const inline = length > textWidth * 3;
      const away = inline ? 0 : 5 + (Math.abs(nx) * textWidth) / 2 + Math.abs(ny) * 9;
      // An inline label sits in a gap that is just wide enough at this angle.
      const cut = inline ? Math.min((textWidth / 2 + 3) / Math.abs(ux), 11 / Math.abs(uy)) : 0;
      line.setAttribute('d', `M${f(a.x)} ${f(a.y)}L${f(m.x - ux * cut)} ${f(m.y - uy * cut)}M${f(m.x + ux * cut)} ${f(m.y + uy * cut)}L${f(b.x)} ${f(b.y)}`);
      text.setAttribute('x', f(m.x + nx * away));
      text.setAttribute('y', f(m.y + ny * away));
    }
  }
}
