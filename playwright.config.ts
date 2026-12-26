import { defineConfig, devices } from '@playwright/test';

// Chromium is the default. To test the others: BROWSERS=chromium,firefox,webkit npm run test:e2e
const wanted = (process.env.BROWSERS ?? 'chromium').split(',');

const all = [
  { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--enable-unsafe-swiftshader'] } } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  { name: 'webkit', use: { ...devices['Desktop Safari'] } },
];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  reporter: 'list',
  projects: all.filter((p) => wanted.includes(p.name)),
});
