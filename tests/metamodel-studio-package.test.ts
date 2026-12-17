// @vitest-environment node
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// The Metamodel Studio's page comes from npm with a studio release and is served beside the workspace, where
// Administration frames it (PD-21). Its release is published with provenance from the studio's own repository.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const STUDIO = '@linked.archi/metamodel-studio';
const require = createRequire(import.meta.url);
const installed = dirname(require.resolve(`${STUDIO}/package.json`));

it('installs the studio from npm at one exact version, with nothing it depends on', () => {
  const version = manifest.dependencies[STUDIO];
  const locked = lock.packages[`node_modules/${STUDIO}`] ?? {};
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(locked.version).toBe(version);
  expect(locked.resolved).toMatch(/^https:\/\/registry\.npmjs\.org\//);
  expect(locked.integrity).toMatch(/^sha512-/);
  // The page is static files: it brings no package into the workspace's own tree.
  expect(locked.dependencies).toBeUndefined();
  expect(locked.peerDependencies).toBeUndefined();
  expect(require(`${STUDIO}/package.json`).version).toBe(version);
});

it('has the page a build copies, and the contract the workspace opens it with', () => {
  // What a browser loads, as the package itself lists it: the build takes that list, so nothing else of the
  // package is served.
  const files: string[] = require(`${STUDIO}/scripts/page.js`).pageFiles(installed);
  expect(files).toEqual(expect.arrayContaining(['index.html', 'styles.css', 'js/app.js', 'vendor/n3.min.js', 'LICENSE', 'NOTICE']));
  expect(files.filter(file => /^(scripts\/|index\.js$|package\.json$|host\.d\.ts$|README)/.test(file))).toEqual([]);
  for (const file of files) expect(existsSync(join(installed, file)), file).toBe(true);
  // Everything the page's own document loads is among them: scripts and styles beside it, nothing from a network.
  const page = readFileSync(join(installed, 'index.html'), 'utf8');
  const loaded = [...page.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(match => match[1]!);
  expect(loaded.length).toBeGreaterThan(0);
  expect(loaded.filter(target => /^[a-z][a-z0-9+.-]*:|^\/\//i.test(target))).toEqual([]);
  expect(loaded.filter(target => !files.includes(target.replace(/^\.\//, '').replace(/[?#].*$/, '')))).toEqual([]);
  // The host contract the dialog speaks: protocol 1.
  const contract = readFileSync(join(installed, 'host.d.ts'), 'utf8');
  expect(contract).toContain("type: 'metamodel-studio:open';");
  expect(contract).toContain('protocol: 1;');
});
