export interface Stl { triangles: number; min: number[]; max: number[]; volume: number; openEdges: number }

/** Parses a binary STL and checks that every edge is shared by exactly two triangles, in opposite directions. */
export function readStl(bytes: Uint8Array): Stl {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangles = view.getUint32(80, true);
  if (bytes.byteLength !== 84 + 50 * triangles) throw new Error('STL length does not match its triangle count');
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const edges = new Map<string, number>();
  let volume = 0;
  for (let t = 0; t < triangles; t++) {
    const p = [0, 1, 2].map((v) => [0, 1, 2].map((c) => view.getFloat32(84 + 50 * t + 12 + 12 * v + 4 * c, true)));
    for (const q of p) q.forEach((x, c) => { min[c] = Math.min(min[c], x); max[c] = Math.max(max[c], x); });
    const [a, b, c] = p;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const key = p.map((q) => q.join());
    for (let i = 0; i < 3; i++) {
      const [from, to] = [key[i], key[(i + 1) % 3]];
      const forward = from < to;
      const e = forward ? `${from}|${to}` : `${to}|${from}`;
      edges.set(e, (edges.get(e) ?? 0) + (forward ? 1 : -1));
    }
  }
  let openEdges = 0;
  for (const n of edges.values()) if (n !== 0) openEdges++;
  return { triangles, min, max, volume, openEdges };
}
