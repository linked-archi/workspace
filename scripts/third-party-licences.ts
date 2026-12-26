import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, Rolldown } from 'vite';

/**
 * The file in each build that lists the npm packages whose code or files the build holds, with their licences. Most of
 * the licences ask that their text goes with every copy, and bundling drops the packages' own licence files.
 */
export const LICENCES_FILE = 'third-party-licences.txt';

/**
 * Texts for packages that ship none, as files of this repository. A package under the Apache License needs no entry,
 * because the workspace's own LICENSE is that text.
 */
const textsByPackage: Readonly<Record<string, string>> = {
  '@vocabulary/sh': 'third-party/rdf-vocabularies-LICENSE.txt',
  // The source repositories of these two have no licence text either. Their package.json names the MIT licence, so the
  // list gives the standard text of that licence.
  '@tpluscode/rdf-ns-builders': 'third-party/MIT.txt',
  clownface: 'third-party/MIT.txt',
};

/**
 * The licence and notice files of a package. la-gram's canvas is a bundle too, so it also brings a list of its own for
 * the packages inside it.
 */
const licenceFile = /^(licen[cs]e|notice|copying|third-party-licences)([-._].*)?$/i;

const repository = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');

/** The licence of one package, as the list shows it. */
export interface PackageLicence {
  /** Name and version, such as `n3 2.13.12`. */
  readonly id: string;
  /** The lines that describe the package under its name and version. */
  readonly details: readonly string[];
  /** The package's licence and notice texts, each with the package and the file it comes from. */
  readonly texts: readonly { readonly owner: string; readonly text: string }[];
}

/**
 * Returns the folder of the npm package that a bundled module belongs to. Returns `undefined` for the workspace's own
 * modules and for the helpers that the bundler adds.
 */
export function packageFolder(moduleId: string): string | undefined {
  return /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(moduleId)?.[1];
}

/**
 * Reads the licence of the package in a folder.
 * Throws if the package ships no licence text and this repository has none for it either.
 */
export function licenceOf(folder: string): PackageLicence {
  const { name, version, license, author } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const id = `${name} ${version}`;
  const person = typeof author === 'string' ? author.replace(/\s*[<(].*$/, '') : author?.name;
  const texts = readdirSync(folder).filter(file => licenceFile.test(file)).sort()
    .map(file => ({ owner: `${id}, ${file}`, text: read(join(folder, file)) }));
  if (texts.length === 0) {
    const kept = textsByPackage[name] ?? (/Apache-2\.0/.test(license) ? 'LICENSE' : undefined);
    if (!kept) {
      throw new Error(`${id} ships no licence text and declares ${license ?? 'no licence'}. Put the text from its source `
        + 'repository into third-party/, and name the file in scripts/third-party-licences.ts.');
    }
    texts.push({ owner: `${id}, which ships no licence text`, text: read(join(repository, kept)) });
  }
  return {
    id,
    details: [
      `Licence: ${license}`,
      ...(person ? [`Author:  ${person}`] : []),
      `Source:  https://www.npmjs.com/package/${name}/v/${version}`,
    ],
    texts,
  };
}

/** Writes the list: every package once, then every text once, under the packages it belongs to. */
export function licencesText(licences: readonly PackageLicence[]): string {
  const packages = [...new Map(licences.map(licence => [licence.id, licence])).values()]
    .sort((left, right) => (left.id < right.id ? -1 : 1));
  const owners = new Map<string, string[]>();
  for (const { owner, text } of packages.flatMap(({ texts }) => texts)) owners.set(text, [...owners.get(text) ?? [], owner]);
  const rule = '='.repeat(80);
  return [
    `This build of the Linked.Archi Workspace holds code or files of ${packages.length} npm packages. Each is listed with the`,
    'licence that it declares. The licence and notice texts follow the list.',
    '',
    ...packages.flatMap(({ id, details }) => [id, ...details.map(line => `    ${line}`)]),
    ...[...owners].flatMap(([text, names]) => ['', rule, ...names, rule, '', text]),
    '',
  ].join('\n');
}

/**
 * Returns the two plugins that put the list into a build. The bundle of a web worker is built apart from the page's, so
 * `worker` notes the packages in it, and `page` writes the list for both. Vite finishes the workers first.
 *
 * `copied` names the folders of the packages whose files the build copies as they are.
 */
export function thirdPartyLicences(copied: readonly string[]): { page: Plugin; worker: () => Plugin } {
  const folders = new Set(copied);
  const collect = (bundle: Rolldown.OutputBundle) => {
    for (const output of Object.values(bundle)) {
      if (output.type !== 'chunk') continue;
      for (const folder of output.moduleIds.map(packageFolder)) if (folder) folders.add(folder);
    }
  };
  return {
    page: {
      name: 'linked-archi-third-party-licences',
      generateBundle(_options, bundle) {
        collect(bundle);
        this.emitFile({ type: 'asset', fileName: LICENCES_FILE, source: licencesText([...folders].map(licenceOf)) });
      },
    },
    worker: () => ({
      name: 'linked-archi-worker-licences',
      generateBundle(_options, bundle) {
        collect(bundle);
      },
    }),
  };
}
