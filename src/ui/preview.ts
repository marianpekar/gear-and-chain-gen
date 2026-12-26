import {
  Box3, BufferAttribute, BufferGeometry, Color, DirectionalLight, DynamicDrawUsage, Group, HemisphereLight,
  InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Scene, Sphere, Spherical, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { assemble, layoutPlates, linkFootprint } from '../core/layout';
import type { Setup, Solution } from '../core/types';
import type { Model } from '../worker/engine';
import type { Mesh as MeshData } from '../worker/solids';
import {
  assemblyDimensions, bedDimensions, boxDimensions, type Dimension, DimensionOverlay, type Extent, gearDimensions,
} from './dimensions';

export type View = 'assembled' | 'gear' | 'link' | 'plate';
export interface Shown { setup: Setup; solution: Solution; model: Model }

const DIRECTIONS: Record<View, Vector3> = {
  assembled: new Vector3(0, -0.75, 1),
  gear: new Vector3(0.35, -0.8, 1),
  link: new Vector3(0.7, -1, 0.75),
  plate: new Vector3(0, -0.7, 1),
};
const PLATE_GAP = 20;
/** Pixels kept free on each side of the model. */
const LABEL_ROOM = { x: 48, y: 26 };

/** Exact bounds of a mesh, or of all its copies. */
function extent({ positions }: MeshData, places: Matrix4[] = [new Matrix4()]): Extent {
  const box = new Box3();
  const v = new Vector3();
  for (const m of places) {
    for (let i = 0; i < positions.length; i += 3) box.expandByPoint(v.fromArray(positions, i).applyMatrix4(m));
  }
  return { min: box.min.toArray(), max: box.max.toArray() };
}

export class Preview {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(35, 1, 0.1, 20000);
  private readonly controls: OrbitControls;
  private readonly gearMaterial = new MeshStandardMaterial({ color: 0x4a78b8, roughness: 0.65, flatShading: true });
  private readonly linkMaterial = new MeshStandardMaterial({ color: 0xe2913a, roughness: 0.6, flatShading: true });
  private readonly bedMaterial = new LineBasicMaterial({ color: new Color(0x8795ab) });
  private readonly overlay: DimensionOverlay;
  private dimensions: Dimension[] = [];
  private content = new Group();
  private disposables: { dispose(): void }[] = [];
  private view: View = 'assembled';
  private shown: Shown | null = null;
  private fitted: { view: View; radius: number } | null = null;
  private bounds = new Sphere(new Vector3(), 1);
  private queued = false;

  /** Throws if the browser has no WebGL. */
  constructor(private readonly canvas: HTMLCanvasElement) {
    // Asking first avoids the errors Three.js logs when there is no WebGL.
    const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!context) throw new Error('WebGL is not available');
    this.renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.overlay = new DimensionOverlay(canvas.parentElement!);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.addEventListener('change', () => this.render());
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(-0.6, -1, 1.6);
    this.scene.add(new HemisphereLight(0xffffff, 0x7b879c, 1.9), sun, this.content);
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    canvas.addEventListener('keydown', (e) => this.key(e));
    this.resize();
  }

  show(shown: Shown): void {
    this.shown = shown;
    this.rebuild();
  }

  setView(view: View): void {
    this.view = view;
    if (this.shown) this.rebuild();
  }

  private rebuild(): void {
    const { setup, solution, model } = this.shown!;
    this.scene.remove(this.content);
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.content = new Group();
    const gear = (): BufferGeometry => this.geometry(model.gear);
    const link = (): BufferGeometry => this.geometry(model.link);

    if (this.view === 'gear') {
      this.content.add(new Mesh(gear(), this.gearMaterial));
      this.dimensions = gearDimensions(setup.od, setup.thickness, setup.hole);
    } else if (this.view === 'link') {
      this.content.add(new Mesh(link(), this.linkMaterial));
      this.dimensions = boxDimensions(extent(model.link));
    } else if (this.view === 'assembled') {
      const { links, gears } = assemble(solution.chain, setup.teeth);
      const shape = gear();
      for (const g of gears) {
        const m = new Mesh(shape, this.gearMaterial);
        m.position.set(g.x, 0, -setup.thickness / 2);
        m.rotation.z = g.gapAngle - Math.PI / setup.teeth;
        this.content.add(m);
      }
      // From lying on the bed back to upright.
      const stand = new Matrix4().makeRotationX(Math.PI / 2)
        .multiply(new Matrix4().makeTranslation(0, 0, -solution.link.D));
      const places = links.map((l) =>
        new Matrix4().makeTranslation(l.x, l.y, 0)
          .multiply(new Matrix4().makeRotationZ(l.angle)).multiply(stand));
      this.addLinks(link(), places);
      this.dimensions = assemblyDimensions(solution.chain.centers, extent(model.link, places));
    } else {
      const { bed } = setup;
      const size = linkFootprint(solution.link, setup.thickness);
      const plates = layoutPlates(size, solution.chain.links + setup.spares, bed);
      const offset = size.x / 2 - solution.link.rr;
      const places: Matrix4[] = [];
      plates.forEach((plate, i) => {
        const cx = (i - (plates.length - 1) / 2) * (bed.x + PLATE_GAP);
        this.content.add(this.bedLines(bed.x, bed.y, cx));
        for (const p of plate) places.push(new Matrix4().makeTranslation(cx + p.x - offset, p.y, 0));
      });
      this.addLinks(link(), places);
      this.dimensions = bedDimensions(bed.x, bed.y, (-(plates.length - 1) / 2) * (bed.x + PLATE_GAP));
    }
    this.overlay.set(this.dimensions);
    this.scene.add(this.content);
    this.fit();
    this.render();
  }

  private geometry(data: MeshData): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(data.positions, 3));
    g.setIndex(new BufferAttribute(data.indices, 1));
    g.computeVertexNormals();
    this.disposables.push(g);
    return g;
  }

  private addLinks(geometry: BufferGeometry, places: Matrix4[]): void {
    const mesh = new InstancedMesh(geometry, this.linkMaterial, places.length);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    places.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingBox();
    this.disposables.push(mesh);
    this.content.add(mesh);
  }

  private bedLines(w: number, d: number, cx: number): LineSegments {
    const v: number[] = [];
    const xs = [-w / 2, w / 2];
    const ys = [-d / 2, d / 2];
    for (let x = -Math.floor(w / 40) * 20; x <= w / 2; x += 20) xs.push(x);
    for (let y = -Math.floor(d / 40) * 20; y <= d / 2; y += 20) ys.push(y);
    for (const x of xs) v.push(cx + x, -d / 2, 0, cx + x, d / 2, 0);
    for (const y of ys) v.push(cx - w / 2, y, 0, cx + w / 2, y, 0);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    this.disposables.push(g);
    return new LineSegments(g, this.bedMaterial);
  }

  /** Frames the model again when the view or the model's size has changed. */
  private fit(force = false): void {
    const box = new Box3().setFromObject(this.content);
    for (const d of this.dimensions) box.expandByPoint(new Vector3(...d.a)).expandByPoint(new Vector3(...d.b));
    box.getBoundingSphere(this.bounds);
    const { radius, center } = this.bounds;
    const last = this.fitted;
    if (!force && last?.view === this.view && Math.abs(radius / last.radius - 1) < 0.02) return;
    this.fitted = { view: this.view, radius };

    const forward = DIRECTIONS[this.view].clone().normalize();
    const right = new Vector3(0, 0, 1).cross(forward).normalize();
    const up = forward.clone().cross(right);
    const { clientWidth, clientHeight } = this.canvas.parentElement!;
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    // Keeps room for the labels at the edges.
    const tanV = tan * (1 - (2 * LABEL_ROOM.y) / clientHeight);
    const tanH = tan * this.camera.aspect * (1 - (2 * LABEL_ROOM.x) / clientWidth);
    let distance = 0;
    for (let i = 0; i < 8; i++) {
      const c = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
      distance = Math.max(distance, c.dot(forward) + Math.max(Math.abs(c.dot(right)) / tanH, Math.abs(c.dot(up)) / tanV));
    }
    this.camera.position.copy(center).addScaledVector(forward, distance);
    this.camera.near = radius / 100;
    this.camera.far = distance + radius * 20;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = radius / 10;
    this.controls.maxDistance = distance * 5;
    this.controls.target.copy(center);
    this.controls.update();
  }

  private key(e: KeyboardEvent): void {
    const turn = 0.12;
    const s = new Spherical();
    // three's spherical coordinates have y up, this scene has z up.
    const offset = this.camera.position.clone().sub(this.controls.target);
    s.setFromVector3(new Vector3(offset.x, offset.z, -offset.y));
    switch (e.key) {
      case 'ArrowLeft': s.theta -= turn; break;
      case 'ArrowRight': s.theta += turn; break;
      case 'ArrowUp': s.phi -= turn; break;
      case 'ArrowDown': s.phi += turn; break;
      case '+': case '=': s.radius *= 0.9; break;
      case '-': s.radius /= 0.9; break;
      default: return;
    }
    e.preventDefault();
    s.makeSafe();
    const v = new Vector3().setFromSpherical(s);
    this.camera.position.set(v.x, -v.z, v.y).add(this.controls.target);
    this.controls.update();
    this.render();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (w === 0 || h === 0) return;
    const before = this.camera.aspect;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.shown && Math.abs(before / this.camera.aspect - 1) > 0.05) this.fit(true);
    this.render();
  }

  private render(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.renderer.render(this.scene, this.camera);
      const { clientWidth, clientHeight } = this.canvas.parentElement!;
      this.overlay.draw(this.camera, clientWidth, clientHeight);
    });
  }
}
