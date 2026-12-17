// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { BundledAssetSource, dereferenceUrl, type AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { EditableModel } from '../src/model/editor-session';
import { formChanges, formTypes, readForms, type RevisionForms } from '../src/model/revision-forms';

const fixtures = join(dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json')), 'fixtures/interoperability');
const seed = readFileSync(join(fixtures, 'shop-seed.ttl'), 'utf8');
// Revision 1 of a set an authoring tool generated, as a platform keeps it for its workspace.
const BASE = 'https://platform.qualification.example.org/meta/acme/architecture/operations/1.0.0/';
const MANIFEST = BASE + 'metamodel#ServiceOperations';
const TYPE = BASE + 'onto#SupportedApplication';
const TIER = BASE + 'onto#supportTier';
const HOURS = BASE + 'onto#supportHours';
const first: ReadonlyMap<string, string> = new Map(['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(part =>
  [BASE + part, readFileSync(new URL(`./fixtures/metamodel-set/service-operations-${part}.ttl`, import.meta.url), 'utf8')] as const));
// Revision 2 of it: the tier has another name and is optional, and the form has a field for the support hours.
const shapes = first.get(BASE + 'shapes')!;
const revised = shapes.replace('"Support tier"@en', '"Support level"@en').replace(/\s+sh:minCount 1 ;/, '')
  .replace('sh:maxCount 1 ] .', 'sh:maxCount 1 ] , [ sh:path ops:supportHours ; sh:name "Support hours"@en ; sh:datatype xsd:string ] .');
const second: ReadonlyMap<string, string> = new Map(first).set(BASE + 'shapes', revised);

// The model the platform keeps, on one revision of the set, as the platform source opens it.
async function onRevision(documents: ReadonlyMap<string, string>) {
  const bundled = new BundledAssetSource();
  const assetSource: AssetSource = { kind: 'chain', fetch: async iri => {
    const text = documents.get(dereferenceUrl(iri));
    if (text === undefined) return iri.startsWith(BASE) ? null : bundled.fetch(iri);
    return { documentIri: iri, text, format: 'text/turtle', origin: 'uploaded' };
  } };
  const model = await EditableModel.open(seed, 'shop.ttl', { assetSource });
  await model.declareMetamodels([MANIFEST]);
  expect(model.errors).toEqual([]);
  return model;
}

it('tells what another revision changes in the forms of a model\'s types, as the kernel reads each (Req 14.6, PD-16)', async () => {
  expect(revised).not.toBe(shapes);
  expect(revised).not.toContain('sh:minCount');
  const before = await onRevision(first);
  const after = await onRevision(second);
  try {
    // The types of the model's elements, and those the set defines under its address.
    const types = formTypes(before, BASE);
    const used = before.contents().elements.map(element => element.typeIri);
    expect(used.length).toBeGreaterThan(0);
    expect(types).toEqual([...new Set([...used, TYPE])].sort());
    expect(formTypes(before, 'https://platform.qualification.example.org/meta/acme/architecture/cost/1.0/')).not.toContain(TYPE);

    const was = readForms(before, types);
    expect(was.get(TYPE)?.label).toBe('Supported application');
    expect(was.get(TYPE)?.fields.get(TIER)).toEqual({ label: 'Support tier', required: true });
    expect(was.get(TYPE)?.fields.has(HOURS)).toBe(false);
    const now = readForms(after, types);
    expect(now.get(TYPE)?.fields.get(TIER)).toEqual({ label: 'Support level', required: false });

    // Only the form of the set's type changes: the bundled types' forms are the same in both.
    const type = { type: TYPE, typeLabel: 'Supported application' };
    expect(formChanges(was, now)).toEqual([
      { ...type, path: HOURS, label: 'Support hours', change: 'added' },
      { ...type, path: TIER, label: 'Support level', change: 'relabelled', before: 'Support tier' },
      { ...type, path: TIER, label: 'Support level', change: 'optional' },
    ]);
    // Moving back is the other way round; the revision the model is on changes nothing.
    expect(formChanges(now, was)).toEqual([
      { ...type, path: HOURS, label: 'Support hours', change: 'removed' },
      { ...type, path: TIER, label: 'Support tier', change: 'relabelled', before: 'Support level' },
      { ...type, path: TIER, label: 'Support tier', change: 'required' },
    ]);
    expect(formChanges(was, readForms(before, types))).toEqual([]);
  } finally {
    before.dispose();
    after.dispose();
  }
}, 10_000);

it('orders the changes by type and field name, and leaves out a type only one revision has a form for (Req 14.6)', () => {
  const form = (label: string, fields: [string, string, boolean][]) =>
    ({ label, fields: new Map(fields.map(([path, name, required]) => [path, { label: name, required }])) });
  const was: RevisionForms = new Map([
    ['urn:type:b', form('Beta', [['urn:f:1', 'Name', false], ['urn:f:2', 'Owner', true]])],
    ['urn:type:a', form('Alpha', [['urn:f:3', 'Cost', false]])],
    ['urn:type:gone', form('Gone', [['urn:f:4', 'Kept', false]])],
  ]);
  const now: RevisionForms = new Map([
    ['urn:type:b', form('Beta', [['urn:f:2', 'Owner', true], ['urn:f:5', 'Alias', false]])],
    ['urn:type:a', form('Alpha', [['urn:f:3', 'Cost', true]])],
    ['urn:type:new', form('New', [['urn:f:6', 'Added', false]])],
  ]);
  expect(formChanges(was, now).map(({ typeLabel, label, change }) => [typeLabel, label, change])).toEqual([
    ['Alpha', 'Cost', 'required'], ['Beta', 'Alias', 'added'], ['Beta', 'Name', 'removed'],
  ]);
  expect(formChanges(new Map(), now)).toEqual([]);
});
