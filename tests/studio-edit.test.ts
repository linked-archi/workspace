// @vitest-environment node
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BundledAssetSource, dereferenceUrl, type AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { expect, it } from 'vitest';
import { EditableModel } from '../src/model/editor-session';
import { readSetFiles } from '../src/model/metamodel-set-files';
import { studioBaseDocuments, studioEditInput, studioSetFiles } from '../src/model/studio-edit';
import type { PublishedSet, PublishedSetList } from '../src/sources/metamodel-sets';

const require = createRequire(import.meta.url);
const kernel = dirname(require.resolve('@linked.archi/kernel/package.json'));
const seed = readFileSync(join(kernel, 'fixtures/interoperability/shop-seed.ttl'), 'utf8');
const ARCHIMATE = 'https://meta.linked.archi/archimate4/metamodel#ArchiMate4';
// The studio's own engine, which its page reads documents with: what the workspace hands over has to be what it reads (PD-21).
interface Read { readonly name: string; readonly text: string }
const studio: {
  readonly importer: {
    importTurtle(documents: readonly Read[]): { readonly identity: { metamodelIri: string; version: string; ontologyVersionIri: string } | null };
    roundTrip(documents: readonly Read[]): { readonly same: boolean };
  };
} = require('@linked.archi/metamodel-studio');

// The documents an authoring tool generated for one extension of ArchiMate 4.0, under a workspace's address on a platform.
const WORKSPACE = 'https://platform.qualification.example.org/meta/acme/architecture/';
const BASE = `${WORKSPACE}operations/1.0.0/`;
const folder = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/metamodel-set');
const generated = readdirSync(folder).sort().map(name => ({ name, text: readFileSync(join(folder, name), 'utf8') }));
const stored = generated.map(({ name, text }) => ({ iri: `${BASE}${name.replace(/^service-operations-|\.ttl$/g, '')}#`, name, content: text }));
const set = (namespace: string, revision: number): PublishedSet => ({
  id: String(revision).repeat(64), sha256: 'f'.repeat(64), namespace, revision, publishedAt: '2026-12-11T09:00:00Z',
  documents: stored.map(({ iri }) => ({ iri, sha256: 'e'.repeat(64) })),
  metamodels: [{ iri: `${namespace}metamodel#M`, name: 'Service operations', version: '1.0.0' }],
});

it('hands the studio a language of the installation as the kernel read it for the open model (Req 14.2)', async () => {
  const model = await EditableModel.open(seed, 'shop.ttl');
  try {
    const base = studioBaseDocuments(model, ARCHIMATE);
    // The manifest, and the ontology and the taxonomy it names, under their own file names: not the shapes, the
    // notation or the viewpoints, which an extension does not build on, nor the core ontology they import.
    expect(base.map(document => document.name)).toEqual(['archimate4-metamodel.ttl', 'archimate4-onto.ttl', 'archimate4-tax.ttl']);
    for (const document of base)
      expect(document, document.name).toEqual({ name: document.name, text: readFileSync(join(kernel, 'assets/archimate4', document.name), 'utf8') });
    // The studio finds in them what it pins an extension to: the language, its version and its ontology's version.
    expect(studio.importer.importTurtle(base).identity).toEqual({
      metamodelIri: ARCHIMATE, version: '4.0', ontologyVersionIri: 'https://meta.linked.archi/archimate4/onto/4.0#',
    });
    // A metamodel the model does not declare is no language to extend.
    expect(studioBaseDocuments(model, 'https://meta.linked.archi/archimate3/metamodel#ArchiMate3')).toEqual([]);
    expect(studioBaseDocuments(model, `${BASE}metamodel#ServiceOperations`)).toEqual([]);
  } finally {
    model.dispose();
  }
});

it('offers no published set as the language to extend: the platform reads a set beside its own languages alone (WD-75)', async () => {
  const documents = new Map(stored.map(({ iri, content }) => [dereferenceUrl(iri), content]));
  const bundled = new BundledAssetSource();
  const assetSource: AssetSource = { kind: 'chain', fetch: async iri => {
    const text = documents.get(dereferenceUrl(iri));
    if (text === undefined) return iri.startsWith(BASE) ? null : bundled.fetch(iri);
    return { documentIri: iri, text, format: 'text/turtle', origin: 'uploaded' };
  } };
  const model = await EditableModel.open(seed, 'shop.ttl', { assetSource });
  try {
    await model.declareMetamodels([`${BASE}metamodel#ServiceOperations`]);
    expect(model.metamodelLoad(`${BASE}metamodel#ServiceOperations`)?.asset).toBeDefined();
    expect(studioBaseDocuments(model, `${BASE}metamodel#ServiceOperations`)).toEqual([]);
    expect(studioBaseDocuments(model, ARCHIMATE)).toHaveLength(3);
  } finally {
    model.dispose();
  }
}, 10_000);

it('opens a new extension at the workspace\'s address, or the next revision of a set from its stored documents (Req 14.2)', () => {
  const base = [{ name: 'language-metamodel.ttl', text: '# The manifest\n' }];
  const list: PublishedSetList & { namespace: string } = {
    publish: true, check: false, namespace: WORKSPACE,
    sets: [set(BASE, 1), set(BASE, 2), set(`${WORKSPACE}risk/2.0/`, 1)],
  };
  expect(studioEditInput(list, base)).toEqual({
    type: 'metamodel-studio:open', protocol: 1, address: WORKSPACE, base,
    // An address that has a set takes no new extension: each address once, whatever its revisions.
    published: [BASE, `${WORKSPACE}risk/2.0/`], theme: 'light',
  });
  const revision = studioEditInput(list, base, { set: list.sets[1]!, documents: stored });
  expect(revision).toEqual({
    type: 'metamodel-studio:open', protocol: 1, address: WORKSPACE, base,
    revision: { number: 2, documents: generated }, published: [BASE, `${WORKSPACE}risk/2.0/`], theme: 'light',
  });
  // The studio opens a set only when it can write the set's documents again as they are, apart from the descriptions it
  // writes in its own words. These documents meet that condition.
  expect(studio.importer.roundTrip(revision.revision!.documents).same).toBe(true);
});

it('reads what the studio hands over as the files chosen from a disk are read (Req 14.5)', () => {
  const files = studioSetFiles(generated);
  expect(files.map(file => [file.name, file.size])).toEqual(generated.map(({ name, text }) => [name, Buffer.byteLength(text)]));
  expect(new TextDecoder().decode(files[0]!.bytes)).toBe(generated[0]!.text);
  // A file's size is its bytes, not its characters.
  expect(studioSetFiles([{ name: 'note.ttl', text: '# Übersicht\n' }])[0]).toMatchObject({ size: 13 });

  const draft = readSetFiles(files, WORKSPACE);
  expect(draft.problems).toEqual([]);
  expect(draft.namespace).toBe(BASE);
  expect(draft.documents.map(({ name, content }) => ({ name, text: content }))).toEqual(generated);
  expect(draft.metamodels.map(metamodel => metamodel.iri)).toEqual([`${BASE}metamodel#ServiceOperations`]);
});
