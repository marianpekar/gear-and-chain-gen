import { ordinal } from '../core/validate';
import { DEFAULT_HOLES } from '../core/profiles';
import type { Hole, HoleShape, Problem, Setup, Solution } from '../core/types';
import { byId, input, make, select, setValue } from './dom';
import { holeKeys } from './hash';

const HOLE_LABELS: Record<string, string> = {
  diameter: 'Diameter',
  flat: 'Flat to opposite side',
  acrossFlats: 'Across flats',
  width: 'Width',
  height: 'Height',
  radius: 'Corner radius',
  length: 'Overall length',
  armWidth: 'Arm width',
  keyWidth: 'Keyway width',
  keyDepth: 'Keyway depth',
};

const FIELD_IDS: Record<keyof Setup, string[]> = {
  od: ['od'], teeth: ['teeth'], thickness: ['thickness'], hole: ['hole'],
  length: ['centers', 'links'], nozzle: ['nozzle'],
  bed: ['bed', 'bed-x', 'bed-y'], spares: ['spares'], trim: ['trim'], linkSize: ['link-size'],
};

export class Form {
  private shape: HoleShape = 'none';
  private readonly root = byId<HTMLFormElement>('form');

  constructor(onChange: () => void) {
    this.root.addEventListener('submit', (e) => e.preventDefault());
    this.root.addEventListener('input', (e) => {
      const id = (e.target as HTMLElement).id;
      if (id === 'hole') this.showHole(DEFAULT_HOLES[select('hole').value as HoleShape]);
      if (id === 'bed') this.pickBed();
      this.syncLength();
      onChange();
    });
  }

  read(): Setup {
    const n = (id: string): number => input(id).valueAsNumber;
    const by = input('by-links').checked ? 'links' : 'centers';
    const size = select('link-size').value;
    const hole = {
      shape: this.shape,
      ...Object.fromEntries(holeKeys(this.shape).map((k) => [k, n(`hole-${k}`)])),
    } as unknown as Hole;
    return {
      od: n('od'),
      teeth: n('teeth'),
      thickness: n('thickness'),
      hole,
      length: { by, value: n(by) },
      nozzle: select('nozzle').value === '0.4' ? 0.4 : 0.2,
      bed: { x: n('bed-x'), y: n('bed-y') },
      spares: n('spares'),
      trim: n('trim'),
      linkSize: size === 'auto' ? 'auto' : Number(size),
    };
  }

  write(s: Setup): void {
    setValue(input('od'), s.od);
    setValue(input('teeth'), s.teeth);
    setValue(input('thickness'), s.thickness);
    select('hole').value = s.hole.shape;
    this.showHole(s.hole);
    input(`by-${s.length.by}`).checked = true;
    setValue(input(s.length.by), s.length.value);
    select('nozzle').value = String(s.nozzle);
    const bed = select('bed');
    bed.value = `${s.bed.x}x${s.bed.y}`;
    if (bed.selectedIndex < 0) bed.value = 'custom';
    byId('bed-custom').hidden = bed.value !== 'custom';
    setValue(input('bed-x'), s.bed.x);
    setValue(input('bed-y'), s.bed.y);
    setValue(input('spares'), s.spares);
    setValue(input('trim'), s.trim);
    this.showSizes(s.linkSize === 'auto' ? [] : [s.linkSize], s.linkSize);
    if (s.linkSize !== 'auto') byId<HTMLDetailsElement>('advanced').open = true;
    this.syncLength();
  }

  /** Lists the link sizes that work, always keeping the current choice. */
  showSizes(sizes: number[], current: 'auto' | number): void {
    const all = [...new Set(current === 'auto' ? sizes : [...sizes, current])].sort((a, b) => a - b);
    const box = select('link-size');
    box.replaceChildren(
      make('option', { value: 'auto' }, 'Automatic'),
      ...all.map((k) => make('option', { value: String(k) }, k === 1 ? 'Every tooth gap' : `Every ${ordinal(k)} gap`)),
    );
    box.value = String(current);
  }

  /** Shows what the unused length field would be. */
  showSolution({ chain }: Solution): void {
    if (input('by-links').checked) setValue(input('centers'), Math.round(chain.centers * 100) / 100);
    else setValue(input('links'), chain.links);
  }

  showProblems(problems: Problem[]): void {
    const bad = new Set(problems.flatMap((p) => FIELD_IDS[p.field]));
    if (problems.some((p) => p.field === 'hole')) for (const k of holeKeys(this.shape)) bad.add(`hole-${k}`);
    for (const e of this.root.querySelectorAll<HTMLInputElement>('input[type=number], select')) {
      if (bad.has(e.id) && !e.disabled) e.setAttribute('aria-invalid', 'true');
      else e.removeAttribute('aria-invalid');
    }
    if (problems.some((p) => ['trim', 'linkSize'].includes(p.field))) {
      byId<HTMLDetailsElement>('advanced').open = true;
    }
  }

  private showHole(hole: Hole): void {
    const values = hole as unknown as Record<string, number>;
    if (this.shape !== hole.shape) {
      this.shape = hole.shape;
      byId('hole-sizes').replaceChildren(
        ...holeKeys(hole.shape).map((k) => {
          const id = `hole-${k}`;
          const box = make('input', { id, type: 'number', min: k === 'radius' ? '0' : '0.5', step: '0.1' });
          box.setAttribute('inputmode', 'decimal');
          box.setAttribute('aria-describedby', 'hole-hint problems');
          return make('div', { className: 'field' }, make('label', { htmlFor: id }, HOLE_LABELS[k]), box);
        }),
        ...(hole.shape === 'none' ? [] : [make('p', { id: 'hole-hint', className: 'hint' },
          'Holes are cut exactly this size. Include clearance: about 0.2 mm more than the shaft.')]),
      );
    }
    for (const k of holeKeys(hole.shape)) setValue(input(`hole-${k}`), values[k]);
  }

  private pickBed(): void {
    const { value } = select('bed');
    byId('bed-custom').hidden = value !== 'custom';
    if (value === 'custom') return;
    const [x, y] = value.split('x').map(Number);
    setValue(input('bed-x'), x);
    setValue(input('bed-y'), y);
  }

  private syncLength(): void {
    const links = input('by-links').checked;
    input('links').disabled = !links;
    input('centers').disabled = links;
  }
}
