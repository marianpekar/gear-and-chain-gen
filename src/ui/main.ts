import type { FileKind } from '../core/files';
import { DEFAULT_SETUP, layerHeight, RANGES } from '../core/profiles';
import { formatRuns, validTeeth } from '../core/suggest';
import type { Fix, Note, Problem, Setup, Solution } from '../core/types';
import { validate } from '../core/validate';
import type { OutputFile } from '../worker/engine';
import { Client } from './client';
import { byId, make } from './dom';
import { Form } from './form';
import { decodeSetup, encodeSetup } from './hash';
import { Preview, type View } from './preview';
import { setUpTheme } from './theme';

const client = new Client();
const form = new Form(() => update(form.read()));
const stage = byId('stage');
const stageText = byId('stage-text');

let preview: Preview | null = null;
let current: Setup = DEFAULT_SETUP;
/** Set only while the model on screen matches the inputs. */
let ready: Solution | null = null;
let hasModel = false;
let turn = 0;

try {
  preview = new Preview(byId<HTMLCanvasElement>('canvas'));
} catch {
  stageText.textContent = 'This browser cannot show 3D graphics. The downloads still work.';
}

function apply(change: Partial<Setup>): void {
  const next = { ...current, ...change };
  form.write(next);
  update(next);
}

function update(setup: Setup): void {
  current = setup;
  const mine = ++turn;
  ready = null;
  const encoded = encodeSetup(setup);
  if (!encoded.includes('NaN')) history.replaceState(null, '', `#${encoded}`);
  showTeethHint(setup);

  const result = validate(setup);
  if (!result.ok) {
    client.cancelModel();
    fail(result.problems);
    // Larger links sometimes work where the automatic size doesn't.
    if (setup.linkSize === 'auto' && result.problems.some((p) => p.code === 'bar-too-thin' || p.code === 'root-too-close')) {
      void client.sizes(setup).then((sizes) => {
        if (mine !== turn) return;
        form.showSizes(sizes, 'auto');
        if (sizes.length === 0) return;
        fail(result.problems.map((p) => p.field === 'teeth'
          ? { ...p, fixes: [...p.fixes, { label: 'Use larger links', change: { linkSize: sizes[0] } }] }
          : p));
      }, crash);
    }
    return;
  }
  const { solution } = result;
  form.showSolution(solution);
  void client.model(setup).then((r) => {
    if (!r || mine !== turn) return;
    if ('collides' in r) {
      fail([{
        code: 'collides',
        field: 'linkSize',
        message: 'Links of this size would hit the teeth of this gear.',
        fixes: [{ label: 'Use the automatic link size', change: { linkSize: 'auto' } }],
      }]);
    } else {
      ready = solution;
      hasModel = true;
      succeed(setup, solution, r.model.contactArea);
      preview?.show({ setup, solution, model: r.model });
    }
    void client.sizes(setup).then((sizes) => {
      if (mine === turn) form.showSizes(sizes, setup.linkSize);
    }, crash);
  }, crash);
}

function succeed(setup: Setup, solution: Solution, contactArea: number): void {
  const { chain } = solution;
  setStale(false);
  if (preview) stageText.textContent = '';
  form.showProblems([]);
  showMessages('problems', []);
  showMessages('notes', solution.notes);
  byId('r-links').textContent = String(chain.links);
  byId('r-pitch').textContent = `${chain.pitch.toFixed(2)} mm`;
  byId('r-centers').textContent = `${chain.centers.toFixed(2)} mm`;
  byId('h-area').textContent = contactArea.toFixed(0);
  byId('h-layer').textContent = String(layerHeight(setup.nozzle));
}

function fail(problems: Problem[]): void {
  setStale(true);
  if (preview && !hasModel) stageText.textContent = 'The preview appears once the settings work.';
  form.showProblems(problems);
  showMessages('problems', problems);
  showMessages('notes', []);
}

function crash(e: unknown): void {
  setStale(true);
  const detail = e instanceof Error ? e.message : String(e);
  showMessages('problems', [{ code: 'crash', message: `The model could not be calculated. Reload the page and try again. (${detail})`, fixes: [] }]);
}

function setStale(stale: boolean): void {
  stage.classList.toggle('stale', stale);
  byId('numbers').classList.toggle('stale', stale);
  for (const id of ['dl-gear', 'dl-chain', 'dl-link']) byId<HTMLButtonElement>(id).disabled = stale;
}

const messageKeys: Record<string, string> = {};

function showMessages(id: 'problems' | 'notes', items: Note[]): void {
  // Rewriting the same text would make screen readers repeat it.
  const key = JSON.stringify(items.map((i) => [i.message, i.fixes]));
  if (messageKeys[id] === key) return;
  messageKeys[id] = key;
  byId(id).replaceChildren(
    ...items.map((item) => {
      const box = make('div', { className: id === 'problems' ? 'message bad' : 'message' }, make('p', {}, item.message));
      if (item.fixes.length > 0) box.append(make('div', { className: 'fixes' }, ...item.fixes.map(fixButton)));
      return box;
    }),
  );
}

function fixButton(fix: Fix): HTMLButtonElement {
  const button = make('button', { type: 'button' }, fix.label);
  button.addEventListener('click', () => {
    apply(fix.change);
    // The button is about to disappear, so move focus somewhere useful.
    const field = Object.keys(fix.change)[0];
    const id = { length: current.length.by, linkSize: 'link-size', hole: 'hole', bed: 'bed' }[field] ?? field;
    byId(id).focus({ preventScroll: true });
  });
  return button;
}

function showTeethHint(setup: Setup): void {
  const known = setup.od >= RANGES.od.min && setup.od <= RANGES.od.max && Number.isFinite(setup.length.value);
  const teeth = known ? validTeeth(setup) : [];
  byId('teeth-hint').textContent = teeth.length > 0
    ? `Works at this size: ${formatRuns(teeth)}`
    : known ? 'No tooth count works at this size.' : '';
}

// Downloads

function save(file: OutputFile): void {
  const url = URL.createObjectURL(new Blob([file.bytes], { type: file.type }));
  const link = make('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

for (const kind of ['gear', 'chain', 'link'] as FileKind[]) {
  byId(`dl-${kind}`).addEventListener('click', () => {
    if (!ready) return;
    const setup = current;
    const status = byId('dl-status');
    status.textContent = 'Preparing the file…';
    client.file(setup, kind).then(
      (file) => {
        save(file);
        status.textContent = file.name.endsWith('.zip')
          ? `Saved ${file.name}. The parts need more than one plate, so the zip has one STL per plate.`
          : `Saved ${file.name}`;
      },
      (e: unknown) => { status.textContent = `The file could not be made. (${e instanceof Error ? e.message : String(e)})`; },
    );
  });
}

// Page

setUpTheme();
byId('views').addEventListener('change', (e) => preview?.setView((e.target as HTMLInputElement).value as View));
byId('reset').addEventListener('click', () => apply(DEFAULT_SETUP));
addEventListener('hashchange', () => apply(decodeSetup(location.hash)));

apply(decodeSetup(location.hash));

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}
