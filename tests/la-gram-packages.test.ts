import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// la-gram's canvas and session come from npm with a la-gram release (PD-19). They run on the workspace's kernel: the one
// they name as their peer, or a later one that an npm override gives them until la-gram releases them on it (PD-22).
// Either way one kernel is installed, the same in both tools, as the two-tool gates need (PD-17).
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const KERNEL = '@linked.archi/kernel';
const LA_GRAM = ['@linked.archi/la-gram-canvas', '@linked.archi/la-gram-session'];
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const locked = (name: string) => lock.packages[`node_modules/${name}`] ?? {};
const release = (version: string) => version.split('-')[0].split('.').map(Number);
const earlier = (left: string, right: string) => {
  const [a, b] = [release(left), release(right)];
  const at = a.findIndex((part, index) => part !== b[index]);
  return at >= 0 && a[at] < b[at];
};

it('installs the canvas, the editing session and the kernel from npm, each at one exact version (LP-1, LP-3)', () => {
  for (const name of [KERNEL, ...LA_GRAM]) {
    const version = manifest.dependencies[name];
    expect(version, name).toMatch(EXACT);
    expect(locked(name).version, name).toBe(version);
    expect(locked(name).resolved, name).toMatch(/^https:\/\/registry\.npmjs\.org\//);
    expect(locked(name).integrity, name).toMatch(/^sha512-/);
  }
});

it('takes the canvas and the session from one la-gram release, on the workspace\'s kernel (LP-3, PD-22)', () => {
  const [canvas, session] = LA_GRAM.map(name => manifest.dependencies[name]);
  expect(session).toBe(canvas);
  const kernel = manifest.dependencies[KERNEL];
  const overridden = Object.keys(manifest.overrides ?? {});
  for (const name of LA_GRAM) {
    const named = locked(name).peerDependencies?.[KERNEL];
    if (named === kernel) {
      expect(overridden, name).not.toContain(name);
    } else {
      // Until la-gram releases them on the workspace's kernel, the override gives them that one: never an earlier one.
      expect(earlier(named, kernel), `${name} names ${named}, the workspace takes ${kernel}`).toBe(true);
      expect(manifest.overrides[name], name).toEqual({ [KERNEL]: `$${KERNEL}` });
    }
  }
  expect(overridden.filter(name => !LA_GRAM.includes(name)), 'only la-gram\'s two packages are overridden').toEqual([]);
  expect(Object.keys(lock.packages).filter(path => path.endsWith(`node_modules/${KERNEL}`))).toEqual([`node_modules/${KERNEL}`]);
});

it.skipIf(!manifest.overrides)('packs no npm release while an override stands (PD-22)', () => {
  // A project installing the archive would get none of the overrides.
  const out = mkdtempSync(join(tmpdir(), 'workspace-release-'));
  try {
    const run = spawnSync('bash', [resolve(root, 'scripts/prepare-npm-release.sh'), out], { encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/overrides/);
    expect(readdirSync(out)).toEqual([]);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

it('keeps no archive of the three in vendor/ (LP-2)', () => {
  // Git keeps no empty folder: with every package from npm, vendor/ is gone.
  const vendor = resolve(root, 'vendor');
  const archives = (existsSync(vendor) ? readdirSync(vendor) : [])
    .filter(file => /^linked\.archi-(kernel|la-gram-canvas|la-gram-session)-/.test(file));
  expect(archives).toEqual([]);
});
