// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copiedPackages } from '../scripts/kernel-assets';
import { licenceOf, licencesText, packageFolder } from '../scripts/third-party-licences';

const installed = (name: string) => join(import.meta.dirname, '../node_modules', name);

describe('packageFolder', () => {
  it('returns the folder of the package that a bundled module belongs to', () => {
    expect(packageFolder('/w/node_modules/n3/src/index.js')).toBe('/w/node_modules/n3');
    expect(packageFolder('/w/node_modules/@rdfjs/dataset/index.js?commonjs')).toBe('/w/node_modules/@rdfjs/dataset');
    expect(packageFolder('\0/w/node_modules/buffer/index.js')).toBe('/w/node_modules/buffer');
  });

  it('returns the inner package for a module of a package installed inside another', () => {
    expect(packageFolder('/w/node_modules/a/node_modules/b/index.js')).toBe('/w/node_modules/a/node_modules/b');
  });

  it('returns undefined for the own modules and the bundler\'s helpers', () => {
    expect(packageFolder('/w/src/index.ts')).toBeUndefined();
    expect(packageFolder('\0vite/preload-helper.js')).toBeUndefined();
  });
});

describe('licenceOf', () => {
  it('takes the licence and the notice of a package, so the kernel\'s says what its metamodel files are under', () => {
    const { details, texts } = licenceOf(installed('@linked.archi/kernel'));
    expect(details[0]).toBe('Licence: Apache-2.0');
    expect(texts.map(({ owner }) => owner.split(', ')[1])).toEqual(['LICENSE', 'NOTICE']);
    expect(texts[1]!.text).toContain('Creative Commons Attribution');
  });

  it('takes the list that la-gram\'s canvas brings for the packages inside its own bundle', () => {
    const list = licenceOf(installed('@linked.archi/la-gram-canvas')).texts.find(({ owner }) => owner.endsWith('third-party-licences.txt'));
    expect(list?.text).toContain('diagram-js');
  });

  it('gives the text of this repository for a package that ships none, and names its author', () => {
    const { details, texts } = licenceOf(installed('clownface'));
    expect(details).toContain('Author:  Thomas Bergwinkl');
    expect(texts).toHaveLength(1);
    expect(texts[0]!.owner).toContain('ships no licence text');
    expect(texts[0]!.text).toMatch(/^MIT License/);
  });

  describe('for a package without a licence text', () => {
    let folder: string;
    beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'workspace-licences-')); });
    afterEach(() => { rmSync(folder, { recursive: true }); });
    const declare = (license?: string) => writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'new-package', version: '1.2.3', license }));

    it('throws and says where to put the text', () => {
      declare('MIT');
      expect(() => licenceOf(folder)).toThrow(/^new-package 1\.2\.3 ships no licence text and declares MIT\. Put the text .* into third-party\//);
      declare();
      expect(() => licenceOf(folder)).toThrow('declares no licence');
    });

    it('gives the workspace\'s own LICENSE when the package is under the Apache License', () => {
      declare('MIT OR Apache-2.0');
      expect(licenceOf(folder).texts[0]!.text).toContain('Apache License');
    });
  });
});

describe('licencesText', () => {
  it('lists each package once, and writes a text that several packages share once, under all of them', () => {
    const copied = copiedPackages.map(licenceOf);
    const list = licencesText([...copied, ...copied]);
    expect(list).toContain('holds code or files of 3 npm packages');
    expect(list.match(/^@linked\.archi\/kernel [\d.]+$/gm)).toHaveLength(1);
    expect(list.match(/Version 2\.0, January 2004/g)).toHaveLength(1);
    expect(list).toMatch(/kernel [\d.]+, LICENSE\n@linked\.archi\/la-gram-session [\d.]+, LICENSE\n/);
  });
});
