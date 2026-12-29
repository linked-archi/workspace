// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BundledAssetSource, dereferenceUrl, type AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { BUNDLED_METAMODELS } from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import { EditableModel } from '../src/model/editor-session';
import {
  NEW_MODEL_BYTES, NewModelError, isNamespaceBase, makeEmptyModel, newModelLanguages, proposeModelId, proposeNamespace, readNewModel, type NewModelDraft,
} from '../src/model/new-model';
import type { PublishedSet, PublishedSetList } from '../src/sources/metamodel-sets';

const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const shop = readFileSync(join(kernel, 'fixtures/interoperability/shop-seed.ttl'), 'utf8');
const ARCHIMATE = BUNDLED_METAMODELS[0]!.metamodelIri;
const CONFORMS = 'https://meta.linked.archi/core#modelConformsToMetamodel';
const SET_BASE = 'https://platform.qualification.example.org/meta/acme/architecture/operations/1.0.0/';
const OPERATIONS = SET_BASE + 'metamodel#ServiceOperations';
const documents = new Map(['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(part =>
  [SET_BASE + part, readFileSync(new URL(`./fixtures/metamodel-set/service-operations-${part}.ttl`, import.meta.url), 'utf8')] as const));

const set = (id: string, revision: number, iri = OPERATIONS, namespace = SET_BASE, name = 'Service operations'): PublishedSet => ({
  id: id.repeat(64), sha256: id.repeat(64), namespace, revision, publishedAt: '2026-12-11T09:00:00Z',
  documents: [{ iri: namespace + 'metamodel', sha256: 'd'.repeat(64) }], metamodels: [{ iri, name, version: '1.0.0' }],
});
const FIRST = set('a', 1);
const SECOND = set('b', 2);
const OTHER_BASE = 'https://platform.qualification.example.org/meta/acme/architecture/billing/1.0.0/';
const BILLING = set('c', 1, OTHER_BASE + 'metamodel#Billing', OTHER_BASE, 'Billing');
const sets: PublishedSetList = { publish: true, check: true, sets: [FIRST, SECOND, BILLING] };

/** The installation's metamodels, with the documents of the published set when one is asked for. */
function installation() {
  const asked: (string | undefined)[] = [];
  const bundled = new BundledAssetSource();
  const assets = async (wanted?: PublishedSet): Promise<AssetSource> => {
    asked.push(wanted?.id);
    return { kind: 'chain', fetch: async iri => {
      const text = wanted ? documents.get(dereferenceUrl(iri)) : undefined;
      if (text !== undefined) return { documentIri: iri, text, format: 'text/turtle', origin: 'uploaded' };
      return iri.startsWith(SET_BASE) || iri.startsWith(OTHER_BASE) ? null : bundled.fetch(iri);
    } };
  };
  return { assets, asked };
}
/** The shop model, which declares the given metamodels too. */
async function shopWith(...iris: string[]): Promise<string> {
  const model = await EditableModel.open(shop, 'shop.ttl', { assetSource: new BundledAssetSource() });
  try {
    return `${model.serialize('n-quads').trim()}\n` + iris.map(iri => `<${model.iri}> <${CONFORMS}> <${iri}> .\n`).join('');
  } finally {
    model.dispose();
  }
}
async function problemOf(reading: Promise<NewModelDraft>) {
  const error: unknown = await reading.then(() => undefined, reason => reason);
  expect(error).toBeInstanceOf(NewModelError);
  return (error as NewModelError).problem;
}

describe('a file that is read to be added (Req 14.10)', () => {
  it('gives the model as the Workspace would save it, with what the form shows of it', async () => {
    const { assets, asked } = installation();
    const draft = await readNewModel(shop, 'shop.ttl', { assets, sets });
    const saved = await EditableModel.open(shop, 'shop.ttl', { assetSource: new BundledAssetSource() });
    try {
      expect(asked).toEqual([undefined]);
      expect(draft.set).toBeUndefined();
      expect(draft).toMatchObject({ iri: saved.iri, label: saved.label, languages: ['ArchiMate 4.0'],
        elements: saved.contents().elements.length, relationships: saved.contents().relationships.length,
        diagrams: saved.views.getViews().length });
      expect(draft.elements).toBeGreaterThan(0);
      expect(draft.diagrams).toBeGreaterThan(0);
      expect(draft.completed).toEqual({ added: saved.normalization.added.length, removed: saved.normalization.removed.length });
      // What the platform gets can be read again, and reading it then changes nothing more.
      const again = await readNewModel(draft.trig, 'shop.trig', { assets });
      expect(again.trig).toBe(draft.trig);
      expect(again.completed).toEqual({ added: 0, removed: 0 });
      again.close();
    } finally {
      saved.dispose();
      draft.close();
    }
  }, 30_000);

  it('reads a model in the language of a published set with the latest revision of that set', async () => {
    const { assets, asked } = installation();
    const draft = await readNewModel(await shopWith(OPERATIONS), 'shop.nq', { assets, sets });
    try {
      expect(asked).toEqual([undefined, SECOND.id]);
      expect(draft.set).toBe(SECOND);
      expect([...draft.languages].sort()).toEqual(['ArchiMate 4.0', 'Service operations']);
    } finally {
      draft.close();
    }
  }, 30_000);

  it('says which languages the workspace does not have, and that a model is on one set', async () => {
    const { assets } = installation();
    const unknown = 'https://example.org/languages/bpmn/metamodel#BPMN';
    const file = await shopWith(OPERATIONS, unknown);
    expect(await problemOf(readNewModel(file, 'shop.nq', { assets, sets }))).toEqual({ kind: 'language', iris: [unknown] });
    // Without the list of the sets, a language of a set is unknown as well.
    expect(await problemOf(readNewModel(file, 'shop.nq', { assets }))).toMatchObject({ kind: 'language' });
    const both = await problemOf(readNewModel(await shopWith(OPERATIONS, BILLING.metamodels[0]!.iri), 'shop.nq', { assets, sets }));
    expect(both).toMatchObject({ kind: 'several-sets' });
    expect('iris' in both && [...both.iris].sort()).toEqual([BILLING.metamodels[0]!.iri, OPERATIONS].sort());
  }, 30_000);

  it('counts the resources without an address, and gives the reason for a file that it cannot read', async () => {
    const { assets } = installation();
    const file = `${await shopWith()}_:one <http://purl.org/dc/terms/title> "One" .\n_:two <http://purl.org/dc/terms/relation> _:one .\n`;
    expect(await problemOf(readNewModel(file, 'shop.nq', { assets }))).toEqual({ kind: 'blank-nodes', count: 2 });
    const broken = await problemOf(readNewModel('<https://example.org/a> <https://example.org/b> ', 'shop.ttl', { assets }));
    expect(broken).toMatchObject({ kind: 'unreadable', reason: expect.stringMatching(/\S/) });
  }, 30_000);

  it('names what a finding is about, violations first, and hides a contact detail', async () => {
    const { assets } = installation();
    const draft = await readNewModel(shop, 'shop.ttl', { assets });
    const model = await EditableModel.open(shop, 'shop.ttl', { assetSource: new BundledAssetSource() });
    const element = model.contents().elements[0]!;
    model.dispose();
    const findings = [
      { severity: 'Warning', message: 'Add a description.', focusNode: element.iri },
      { severity: 'Violation', message: 'Write to owner@example.com.', focusNode: 'https://example.org/unknown' },
    ];
    expect(draft.describe(findings, true)).toEqual([
      { severity: 'Violation', contact: false, message: 'Write to owner@example.com.', about: 'https://example.org/unknown' },
      { severity: 'Warning', contact: false, message: 'Add a description.', about: element.label },
    ]);
    expect(draft.describe(findings, false)).toEqual([
      { severity: 'Violation', contact: true },
      { severity: 'Warning', contact: false, message: 'Add a description.', about: element.label },
    ]);
    draft.close();
    draft.close();
  }, 30_000);

  it('refuses a model with more bytes than the platform takes', async () => {
    const { assets } = installation();
    // Each of these letters is two bytes, so the limit is on the bytes and not on the characters.
    const long = `${shop}\nm:model skos:scopeNote "${'é'.repeat(NEW_MODEL_BYTES / 2)}"@en .\n`;
    expect(await problemOf(readNewModel(long, 'shop.ttl', { assets }))).toEqual({ kind: 'too-large' });
  }, 30_000);
});

describe('an empty model (Req 14.10)', () => {
  it('has a name, a language of the installation, one empty diagram and addresses under the chosen namespace', async () => {
    const { assets } = installation();
    const base = 'https://architecture.example.com/models/';
    const draft = await makeEmptyModel({ label: 'Payments', language: newModelLanguages(undefined)[0]!, base }, { assets });
    expect(draft).toMatchObject({ label: 'Payments', languages: ['ArchiMate 4.0'], elements: 0, relationships: 0, diagrams: 1,
      completed: { added: 0, removed: 0 } });
    expect(draft.iri).toMatch(/^https:\/\/architecture\.example\.com\/models\/archimate\/[0-9a-f-]{36}\/model$/);
    draft.close();
  }, 30_000);

  it('on a published set also declares the language that the set extends, so its types can be used', async () => {
    const { assets } = installation();
    const language = newModelLanguages(sets).find(({ label }) => label === 'Service operations')!;
    const draft = await makeEmptyModel({ label: 'Operations', language, base: 'https://architecture.example.com/models' }, { assets });
    expect(draft.set).toBe(SECOND);
    expect(draft.languages).toEqual(['ArchiMate 4.0', 'Service operations']);
    expect(draft.iri).toMatch(/^https:\/\/architecture\.example\.com\/models\/archimate\//);
    const model = await EditableModel.open(draft.trig, 'model.trig', { assetSource: await assets(SECOND) });
    const types = model.types().map(({ iri }) => iri);
    model.dispose();
    draft.close();
    expect(types).toContain(SET_BASE + 'onto#SupportedApplication');
    expect(types.some(iri => iri.startsWith('https://meta.linked.archi/archimate4/'))).toBe(true);
  }, 30_000);

  it('offers the languages of the installation, then the latest revision of each published set', () => {
    const offered = newModelLanguages(sets);
    expect(offered.slice(0, BUNDLED_METAMODELS.length).map(({ iri }) => iri)).toEqual(BUNDLED_METAMODELS.map(({ metamodelIri }) => metamodelIri));
    expect(offered[0]).toEqual({ iri: ARCHIMATE, label: 'ArchiMate 4.0' });
    expect(offered.slice(BUNDLED_METAMODELS.length).map(entry => entry.set)).toEqual([BILLING, SECOND]);
  });
});

describe('what the form proposes (Req 14.10)', () => {
  it('an identifier from the name, which no other model has', () => {
    expect(proposeModelId('Payments platform')).toBe('payments-platform');
    expect(proposeModelId('  Zürich – Größe & Co. (2026) ')).toBe('zurich-grosse-co-2026');
    expect(proposeModelId('Архитектура')).toBe('');
    expect(proposeModelId('Shop', new Set(['shop', 'shop-2']))).toBe('shop-3');
    const long = proposeModelId('a'.repeat(200), new Set(['a'.repeat(128)]));
    expect(long).toBe(`${'a'.repeat(126)}-2`);
    expect(proposeModelId(`${'a'.repeat(127)} b`)).toBe('a'.repeat(127));
  });

  it('a namespace at the address of the installation, but not at the address of a computer of one person', () => {
    expect(proposeNamespace('https://platform.example.com/meta/acme/architecture/')).toBe('https://platform.example.com/models/');
    for (const address of ['http://localhost:8080/workspace/', 'http://127.0.0.1:5176/', 'http://[::1]:8080/', 'http://shop.localhost/', 'about:blank'])
      expect(proposeNamespace(address)).toBe('https://example.org/');
  });

  it('takes a web address as the namespace, without a query and a fragment', () => {
    for (const base of ['https://example.com', 'https://example.com/models/', ' http://example.com/a/b ']) expect(isNamespaceBase(base)).toBe(true);
    for (const base of ['', ' ', 'example.com/models/', 'urn:example:models', 'https://example.com/#', 'https://example.com/?a=b', 'https://example.com/a b/'])
      expect(isNamespaceBase(base)).toBe(false);
  });
});
