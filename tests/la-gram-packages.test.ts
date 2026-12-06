import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// la-gram's canvas and session come from npm with a la-gram release, and the kernel at the version they name as their
// peer (PD-19): the same kernel in both tools, as the two-tool gates need (PD-17).
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const KERNEL = '@linked.archi/kernel';
const LA_GRAM = ['@linked.archi/la-gram-canvas', '@linked.archi/la-gram-session'];
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const locked = (name: string) => lock.packages[`node_modules/${name}`] ?? {};

it('installs the canvas, the editing session and the kernel from npm, each at one exact version (LP-1, LP-3)', () => {
  for (const name of [KERNEL, ...LA_GRAM]) {
    const version = manifest.dependencies[name];
    expect(version, name).toMatch(EXACT);
    expect(locked(name).version, name).toBe(version);
    expect(locked(name).resolved, name).toMatch(/^https:\/\/registry\.npmjs\.org\//);
    expect(locked(name).integrity, name).toMatch(/^sha512-/);
  }
});

it('takes the canvas and the session from one la-gram release, with the kernel they name as their peer (LP-3)', () => {
  const [canvas, session] = LA_GRAM.map(name => manifest.dependencies[name]);
  expect(session).toBe(canvas);
  for (const name of LA_GRAM) expect(locked(name).peerDependencies?.[KERNEL], name).toBe(manifest.dependencies[KERNEL]);
});

it('keeps no archive of the three in vendor/ (LP-2)', () => {
  // Git keeps no empty folder: with every package from npm, vendor/ is gone.
  const vendor = resolve(root, 'vendor');
  const archives = (existsSync(vendor) ? readdirSync(vendor) : [])
    .filter(file => /^linked\.archi-(kernel|la-gram-canvas|la-gram-session)-/.test(file));
  expect(archives).toEqual([]);
});
