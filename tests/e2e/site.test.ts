import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { readStl, type Stl } from '../unit/stl-reader';
import { serve } from './server';

let server: Awaited<ReturnType<typeof serve>>;
let problems: string[];

test.beforeEach(async ({ page }) => {
  server = await serve();
  problems = [];
  const { origin } = new URL(server.url);
  page.on('request', (r) => {
    if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== origin) problems.push(`request to ${r.url()}`);
  });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
});

test.afterEach(async () => {
  await server.stop();
  expect(problems).toEqual([]);
});

async function download(page: Page, button: string): Promise<{ name: string; stl: Stl }> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return { name: file.suggestedFilename(), stl: readStl(readFileSync(await file.path())) };
}

const ready = (page: Page): Promise<void> => expect(page.locator('#dl-gear')).toBeEnabled();

test('changes the gear, downloads both files and works offline', async ({ page, browserName }) => {
  await page.goto(server.url);
  await ready(page);
  await expect(page.locator('#r-links')).toHaveText('44');
  await expect(page.locator('#r-pitch')).toHaveText('6.25 mm');
  await expect(page.locator('#r-centers')).toHaveText('100.00 mm');

  const start = Date.now();
  await page.getByLabel('Teeth', { exact: true }).fill('23');
  await expect(page.locator('#r-links')).toHaveText('42');
  // Shared CI machines have no GPU and are slower than the laptop this limit is meant for.
  expect(Date.now() - start).toBeLessThan(process.env.CI ? 3000 : 500);
  await ready(page);

  const gear = await download(page, 'Download gear STL');
  expect(gear.name).toBe('gear_26mm_23t.stl');
  expect(gear.stl.openEdges).toBe(0);
  expect(gear.stl.max[2]).toBeCloseTo(3.2, 4);
  const chain = await download(page, 'Download chain STL');
  expect(chain.name).toBe('chain_26mm_23t_100mm_44links.stl');
  expect(chain.stl.openEdges).toBe(0);
  expect(chain.stl.min[2]).toBeCloseTo(0, 4);
  const link = await download(page, 'Download one link');
  expect(link.name).toBe('link_26mm_23t_100mm.stl');
  expect(link.stl.triangles * 44).toBe(chain.stl.triangles);

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await server.stop();
  if (browserName === 'chromium') await page.context().setOffline(true);
  await page.reload();
  await ready(page);
  await expect(page.locator('#r-links')).toHaveText('42');
  expect((await download(page, 'Download gear STL')).stl.triangles).toBe(gear.stl.triangles);
});

test('explains impossible settings and fixes them in one click', async ({ page }) => {
  await page.goto(server.url);
  await ready(page);
  await page.getByLabel('Nozzle').selectOption('0.4');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText("doesn't work with a 0.4 mm nozzle");
  await expect(page.locator('#dl-chain')).toBeDisabled();
  await expect(page.locator('#stage')).toHaveClass(/stale/);
  await alert.getByRole('button', { name: 'Use a 32.5 mm gear' }).click();
  await ready(page);
  await expect(alert).toHaveText('');
  await expect(page.getByLabel('Outside diameter')).toHaveValue('32.5');

  // An emptied field is an error too, not a crash.
  await page.getByLabel('Outside diameter').fill('');
  await expect(alert).toContainText('Outside diameter must be');
});

test('refuses link sizes that hit the gear', async ({ page }) => {
  await page.goto(`${server.url}#od=50&teeth=18&centers=150&size=2`);
  await expect(page.getByRole('alert')).toContainText('would hit the teeth');
  await page.getByRole('button', { name: 'Use the automatic link size' }).click();
  await ready(page);
  await expect(page.locator('#link-size option')).toHaveText(['Automatic', 'Every tooth gap']);
});

test('keeps the setup in the URL', async ({ page }) => {
  await page.goto(`${server.url}#od=30&teeth=12&hole=hexagon_5&links=40&trim=0.05`);
  await ready(page);
  await expect(page.locator('#r-links')).toHaveText('40');
  await expect(page.getByLabel('Across flats')).toHaveValue('5');
  await page.getByText('Reset to defaults').click();
  await ready(page);
  expect(page.url()).toContain('teeth=24');
});

test('shows every view and fits a phone', async ({ page }, info) => {
  await page.goto(server.url);
  await ready(page);
  for (const view of ['Assembled', 'Gear', 'One link', 'Plate']) {
    await page.getByRole('radio', { name: view, exact: true }).check({ force: true });
    await page.waitForTimeout(150);
    await page.screenshot({ path: info.outputPath(`${view}.png`) });
  }
  await page.getByRole('radio', { name: 'Assembled' }).check({ force: true });
  await page.setViewportSize({ width: 375, height: 760 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  const tops = await page.evaluate(() => ['.preview', 'form', '.results'].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

test('switches the theme and remembers it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(server.url);
  await ready(page);
  const scheme = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  const background = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const light = await background();
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  expect(await scheme()).toBe('dark');
  expect(await background()).not.toBe(light);
  await page.reload();
  await ready(page);
  expect(await scheme()).toBe('dark');
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  expect(await background()).toBe(light);
});

test('still makes files without WebGL', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(server.url);
  await ready(page);
  await expect(page.locator('#stage-text')).toContainText('cannot show 3D graphics');
  expect((await download(page, 'Download gear STL')).stl.openEdges).toBe(0);
});

test('shows sizes in every 3D view', async ({ page }) => {
  await page.goto(`${server.url}#hole=dshaft_3.2_2.7`);
  await ready(page);
  // Firefox has no WebGL on machines without a graphics card, such as GitHub's.
  const webgl = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!webgl, 'no WebGL in this browser');
  const labels = page.locator('.dimensions text');
  const view = (name: string): Promise<void> => page.getByRole('radio', { name, exact: true }).check({ force: true });
  await expect(labels.first()).toHaveText('100');
  await view('Gear');
  await expect(labels).toHaveText(['⌀26', '3.2', '⌀3.2', '2.7']);
  await view('One link');
  await expect(labels).toHaveText(['10.55', '11', '5.63']);
  await view('Plate');
  await expect(labels).toHaveText(['180', '180']);
});
