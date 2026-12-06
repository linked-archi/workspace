import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// Resolve a filesystem path; Vite treats new URL(relative, import.meta.url) as a browser asset URL.
const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const files = (readdirSync(src, { recursive: true }) as string[])
  .filter(file => /\.(ts|vue|css)$/.test(file))
  .map(file => ({ path: relative(src, join(src, file)), text: readFileSync(join(src, file), 'utf8') }));

it('keeps styles out of components: one stylesheet, adopted into the shadow root (WD-8)', () => {
  expect(files.filter(file => file.path.endsWith('.vue') && /<style[\s>]/.test(file.text)).map(file => file.path)).toEqual([]);
  expect(files.filter(file => /\.css(\?inline)?['"]/.test(file.text)).map(file => file.path)).toEqual(['element/styles.ts']);
});

it('ships the stub source only from the testing entry (plan: Delivery order)', () => {
  const importers = files.filter(file => /from '[./]+\/?(sources\/)?stub-source'/.test(file.text)).map(file => file.path);
  expect(importers).toEqual(['testing.ts']);
});

it('defines nothing on window and reads no storage (Req 1.5, 16.2)', () => {
  const offenders = files.filter(file => /\bwindow\.\w+\s*=|localStorage|sessionStorage|document\.cookie/.test(file.text));
  expect(offenders.map(file => file.path)).toEqual([]);
});
