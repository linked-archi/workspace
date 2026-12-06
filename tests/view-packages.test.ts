import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// The platform's view packages (PD-15) and rdf2docs' diagram viewport (WD-49) come from npm, each at one exact
// version, as the kernel and la-gram's packages do (PD-19): the bytes the registry serves are the ones qualified.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const CONTRACTS = '@linked.archi/view-contracts';
const RENDERERS = ['@linked.archi/capability-map', '@linked.archi/report-view'];
const VIEWPORT = '@linked.archi/diagram-viewport';
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const locked = (name: string) => lock.packages[`node_modules/${name}`] ?? {};

it('installs the view contracts, the renderers and the diagram viewport from npm, each at one exact version', () => {
  for (const name of [CONTRACTS, ...RENDERERS, VIEWPORT]) {
    const version = manifest.dependencies[name];
    expect(version, name).toMatch(EXACT);
    expect(locked(name).version, name).toBe(version);
    expect(locked(name).resolved, name).toMatch(/^https:\/\/registry\.npmjs\.org\//);
    expect(locked(name).integrity, name).toMatch(/^sha512-/);
  }
});

it('shares one copy of the view contracts with the renderers built on them', () => {
  for (const name of RENDERERS) expect(locked(name).dependencies?.[CONTRACTS], name).toBe(manifest.dependencies[CONTRACTS]);
  const copies = Object.keys(lock.packages).filter(path => path.endsWith(`node_modules/${CONTRACTS}`));
  expect(copies).toEqual([`node_modules/${CONTRACTS}`]);
});

it('takes every Linked.Archi package from npm, with no archive left in vendor/', () => {
  for (const [name, version] of Object.entries<string>(manifest.dependencies)) {
    if (name.startsWith('@linked.archi/')) expect(version, name).toMatch(EXACT);
  }
  const vendor = resolve(root, 'vendor');
  expect(existsSync(vendor) ? readdirSync(vendor).filter(file => file.endsWith('.tgz')) : []).toEqual([]);
});
