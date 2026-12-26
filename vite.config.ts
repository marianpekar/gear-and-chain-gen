import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { type Plugin, transformWithOxc } from 'vite';
import { defineConfig } from 'vitest/config';

/** Writes dist/sw.js with the list of built files, so the site works offline. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    async writeBundle({ dir }) {
      if (!dir) return;
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => relative(dir, join(f.parentPath, f.name)).split(sep).join('/'))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(dir, f)));
      const source = readFileSync(new URL('./src/sw.ts', import.meta.url), 'utf8');
      const { code } = await transformWithOxc(source, 'sw.ts', { sourcemap: false });
      writeFileSync(
        join(dir, 'sw.js'),
        code
          .replace(/(["'])__FILES__\1/, () => ['./', ...files.map((f) => `./${f}`)].map((f) => JSON.stringify(f)).join(', '))
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace(/^export\s*\{\s*\};?\s*$/m, ''),
      );
    },
  };
}

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1000 },
  worker: { format: 'es' },
  plugins: [offline()],
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
