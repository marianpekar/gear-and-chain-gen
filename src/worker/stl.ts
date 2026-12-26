import type { Size } from '../core/layout';
import type { Mesh } from './solids';

const HEADER = 80;
const TRIANGLE = 50;

/** Binary STL with one copy of the mesh at each position. */
export function writeStl(mesh: Mesh, at: Size[] = [{ x: 0, y: 0 }]): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(HEADER + 4 + TRIANGLE * (mesh.indices.length / 3) * at.length);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Must not start with "solid", which marks text STL files.
  bytes.set(new TextEncoder().encode('Gear and chain generator, units: mm'));
  let count = 0;
  let o = HEADER + 4;
  const moved = new Float32Array(mesh.positions.length);
  for (const { x, y } of at) {
    // Rounding once per vertex keeps shared corners identical in every triangle.
    for (let i = 0; i < moved.length; i += 3) {
      moved[i] = mesh.positions[i] + x;
      moved[i + 1] = mesh.positions[i + 1] + y;
      moved[i + 2] = mesh.positions[i + 2];
    }
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [mesh.indices[t] * 3, mesh.indices[t + 1] * 3, mesh.indices[t + 2] * 3];
      const ux = moved[b] - moved[a], uy = moved[b + 1] - moved[a + 1], uz = moved[b + 2] - moved[a + 2];
      const vx = moved[c] - moved[a], vy = moved[c + 1] - moved[a + 1], vz = moved[c + 2] - moved[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      view.setFloat32(o, nx / len, true);
      view.setFloat32(o + 4, ny / len, true);
      view.setFloat32(o + 8, nz / len, true);
      o += 12;
      for (const v of [a, b, c]) {
        view.setFloat32(o, moved[v], true);
        view.setFloat32(o + 4, moved[v + 1], true);
        view.setFloat32(o + 8, moved[v + 2], true);
        o += 12;
      }
      o += 2;
      count++;
    }
  }
  view.setUint32(HEADER, count, true);
  return bytes;
}
