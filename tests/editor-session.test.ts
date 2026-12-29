// @vitest-environment node
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { describe, it, expect, vi } from 'vitest';
import { EditableModel } from '../src/model/editor-session';
import { conformanceFindings, runShopConformance } from '@linked.archi/kernel/conformance';
import { ModelIO, parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { ModelSession } from '@linked.archi/kernel/model-manager/model-session.js';
import { OxigraphElementManager } from '@linked.archi/kernel/model-manager/element-manager.js';
import { OxigraphRelationshipManager } from '@linked.archi/kernel/model-manager/relationship-manager.js';
import { OxigraphViewManager } from '@linked.archi/kernel/model-manager/view-manager.js';
import { assetUrl } from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import { BundledAssetSource, dereferenceUrl, type AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { snapshotOf } from '@linked.archi/kernel/model-manager/version-history.js';
import type { WorkerRequest } from '@linked.archi/kernel/rdf-engine/validation.worker.js';
import type { PlainReport } from '@linked.archi/kernel/rdf-engine/validation-engine.js';
import * as validation from '@linked.archi/kernel/rdf-engine/validation-service.js';
const fixtures=join(dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json')),'fixtures/interoperability');
const seed=readFileSync(join(fixtures,'shop-seed.ttl'),'utf8');
const ROOT='https://example.org/acme/shop/';
const AM='https://meta.linked.archi/archimate4/onto#';

describe('the workspace editable session', { timeout: 10_000 }, ()=>{
  it('normalizes once, preserves all RDF on a canonical round trip, and uses the declared metamodel',async()=>{
    const model=await EditableModel.open(seed);
    expect(model.errors).toEqual([]);
    expect(model.normalization.added.length).toBeGreaterThan(0);
    const text=model.serialize('trig');const other=await EditableModel.open(text,'shop.trig');
    expect(other.snapshot()).toEqual(model.snapshot());expect(other.normalization).toEqual({added:[],removed:[]});
    expect(other.serialize('trig')).toBe(text);expect(other.session.metamodelIris()).toContain(AM.replace('onto#','metamodel#ArchiMate4'));
    expect(model.types().some(t=>t.iri===AM+'ApplicationComponent')).toBe(true);
    const fields=model.fields(ROOT+'web-shop');
    expect(fields.find(f=>f.path.endsWith('prefLabel'))).toMatchObject({label:'Name',group:'Overview'});
    expect(fields.find(f=>f.path.endsWith('definition'))).toMatchObject({label:'Definition',group:'Documentation'});
    model.dispose();other.dispose();
  });
  it('uses the requested language of the labels the RDF provides', async () => {
    const seed = readFileSync(new URL('./fixtures/archimate32-seed.ttl', import.meta.url), 'utf8');
    const model = await EditableModel.open(seed, 'archimate32-seed.ttl', { locale: 'fr-BE' });
    try {
      expect(model.errors).toEqual([]);
      const component = model.contents().elements.find(element => element.iri.endsWith('/order-component'));
      expect(component?.label).toBe('Composant commande');
      expect(component?.typeLabel).toBe('Application Component');
    } finally {
      model.dispose();
    }
  });

  it('projects only asserted scoped RDF without adopting, repairing or exporting the model', async () => {
    const text = `
      @prefix arch: <https://meta.linked.archi/core#> .
      @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
      @prefix am: <${AM}> .
      @prefix m: <${ROOT}> .
      @prefix g: <${ROOT}graph/> .
      g:model {
        m:model a arch:Model ; skos:prefLabel "Scoped shop"@en ;
          arch:modelConformsToMetamodel <https://meta.linked.archi/archimate4/metamodel#ArchiMate4> .
      }
      g:semantic {
        m:payments a am:ApplicationComponent ; skos:prefLabel "Scoped payments"@en ;
          am:realizes m:service .
        m:service a am:Service .
        m:viewscope a arch:Diagram, arch:View ; skos:prefLabel "Scoped diagram"@en .
      }
    `;
    const asserted = snapshotOf(parseModelText(text, 'application/trig'));
    const model = await EditableModel.open(text, 'scoped.trig', {
      assetSource: new BundledAssetSource(),
      readOnlyProjection: { modelIri: ROOT + 'model' },
    });
    try {
      expect(model.errors).toEqual([]);
      expect(model.iri).toBe(ROOT + 'model');
      expect(model.label).toBe('Scoped shop');
      expect(model.writable).toBe(false);
      expect(model.originalFile).toBeUndefined();
      expect(model.metamodelIris()).toEqual(['https://meta.linked.archi/archimate4/metamodel#ArchiMate4']);
      expect(model.contents().elements.find(element => element.iri === ROOT + 'payments')).toMatchObject({
        label: 'Scoped payments', typeLabel: 'Application Component',
      });
      expect(model.fields(ROOT + 'payments').find(field => field.path.endsWith('prefLabel'))?.label).toBe('Name');
      expect(model.contents().views.map(view => view.label)).toEqual(['Scoped diagram']);
      expect(model.views.getNodes(ROOT + 'viewscope')).toEqual([]);
      expect(model.contents().relationships).toEqual([]);
      const element = parseModelText(model.elementRdf(ROOT + 'payments', false), 'text/turtle');
      expect(snapshotOf(element)).toEqual(snapshotOf(parseModelText(text, 'application/trig')
        .filter(quad => quad.subject.value === ROOT + 'payments')));
      expect(() => model.rename(ROOT + 'payments', 'Changed')).toThrow(/complete model/);
      expect(() => model.discard()).toThrow(/complete model/);
      expect(() => model.serialize('trig')).toThrow(/complete model/);
      expect(() => model.inspectionRdf(false)).toThrow(/complete model/);
      expect(() => model.checkpoint()).toThrow(/complete model/);
      expect(() => model.changeSet('urn:test:scope')).toThrow(/complete model/);
      await expect(model.validate()).rejects.toThrow(/complete model/);
      await expect(model.validateProposal({ added: [], removed: [] })).rejects.toThrow(/complete model/);
      expect(model.normalization).toEqual({ added: [], removed: [] });
      expect(model.snapshot()).toEqual(asserted);
      expect(model.dirty).toBe(false);
    } finally {
      model.dispose();
    }
  });

  it('requires the scoped RDF to identify the model supplied by the platform', async () => {
    const assetSource = new BundledAssetSource();
    const fetch = vi.spyOn(assetSource, 'fetch');
    const options = { assetSource, readOnlyProjection: { modelIri: ROOT + 'model' } };
    const wrongIdentity = `
      <${ROOT}graph/model> {
        <${ROOT}other-model> a <https://meta.linked.archi/core#Model> .
      }
    `;
    await expect(EditableModel.open(wrongIdentity, 'scope.trig', options)).rejects.toThrow(/identify the requested model/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps original data and declarations when a required metamodel is unavailable', async () => {
    const canonical = readFileSync(join(fixtures, 'archimate4-demo.trig'), 'utf8');
    const unavailable = 'https://example.invalid/catalog/metamodel#Missing';
    const text = canonical + `\n<${ROOT}model> <https://meta.linked.archi/core#conformsToMetamodel> <${unavailable}> .\n`;
    const model = await EditableModel.open(text, 'degraded.trig', { assetMode: 'offline' });
    try {
      expect(model.writable).toBe(false);
      expect(model.iri).toBe(ROOT + 'model');
      expect(model.metamodelIris()).toContain(unavailable);
      expect(model.errors.join('\n')).toContain(unavailable);
      expect(model.originalFile).toEqual({ text, name: 'degraded.trig', format: 'trig' });
      expect(model.snapshot()).toEqual(snapshotOf(parseModelText(text, 'application/trig')));
      expect(model.normalization).toEqual({ added: [], removed: [] });
      expect(model.contents().elements.some(element => element.iri === ROOT + 'web-shop')).toBe(true);
      expect(() => model.rename(ROOT + 'web-shop', 'unsupported')).toThrow(/Load all declared metamodels/);
      await expect(model.validate()).rejects.toThrow(/Load all declared metamodels/);
    } finally {
      model.dispose();
    }
  });

  it('detects each required core shape document independently', async () => {
    const missing = 'https://meta.linked.archi/core-vis-shapes#';
    const bundled = new BundledAssetSource();
    const model = await EditableModel.open(seed, 'shape-missing.ttl', {
      assetSource: { kind: 'chain', fetch: async iri => iri === missing ? null : bundled.fetch(iri) },
    });
    try {
      expect(model.writable).toBe(false);
      expect(model.errors).toContain(`${missing}: Required core asset could not be loaded.`);
      expect(model.originalFile?.text).toBe(seed);
    } finally {
      model.dispose();
    }
  });

  it('keeps unknown types inspectable while protecting their RDF from edits and cascades', async () => {
    const unknown = ROOT + 'unmapped';
    const retailer = ROOT + 'web-shop';
    const related = ROOT + 'unsupported-relation';
    const extension = 'urn:example:extension:Type';
    const model = await EditableModel.open(seed + `
      @prefix arch: <https://meta.linked.archi/core#> .
      <${unknown}> a arch:Element, <${extension}> ;
        <http://www.w3.org/2004/02/skos/core#prefLabel> "Unmapped extension"@en ;
        <urn:example:extension:references> <${retailer}> .
      <${related}> a arch:QualifiedRelationship, <urn:example:extension:Relation> ;
        arch:source <${retailer}> ; arch:target <${unknown}> .
    `);
    try {
      expect(model.writable).toBe(true);
      expect(model.unknownTypeIris(unknown)).toEqual([extension]);
      const raw = model.elementRdf(unknown);
      const relation = model.elementRdf(related);
      expect(raw).toContain(extension);
      expect(model.canEditElement(unknown)).toBe(false);
      expect(model.canEditElement(retailer)).toBe(true);
      expect(model.canDeleteElement(retailer)).toBe(false);
      expect(model.canRemoveRelationship(related)).toBe(false);
      expect(model.permitted(retailer, unknown)).toEqual([]);
      expect(() => model.rename(unknown, 'unsupported')).toThrow(/no supported editor/);
      expect(() => model.delete(retailer)).toThrow(/unknown type/);
      expect(() => model.unrelate(related)).toThrow(/cannot be removed/);
      model.rename(retailer, 'Known edit');
      const reopened = await EditableModel.open(model.serialize('trig'), 'edited.trig');
      try {
        expect(reopened.elementRdf(unknown)).toBe(raw);
        expect(reopened.elementRdf(related)).toBe(relation);
        expect(reopened.labelOf(retailer)).toBe('Known edit');
      } finally {
        reopened.dispose();
      }
    } finally {
      model.dispose();
    }
  });

  it('finds class references using all asserted types and their ancestors', async () => {
    const model = await EditableModel.open(seed + `\n<${ROOT}payments> a <urn:example:Specialist> .`);
    try {
      model.store.load(`
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        <urn:example:Specialist> rdfs:subClassOf <urn:example:Contact> .
      `, { format: 'text/turtle', graph: 'urn:example:ontology' });
      expect(model.typeOf(ROOT + 'payments')).toBe(AM + 'ApplicationComponent');
      expect(model.classReferences('urn:example:Contact').map(({ iri }) => iri)).toEqual([ROOT + 'payments']);
      expect(model.classReferences(AM + 'ApplicationDomainElement').map(({ iri }) => iri)).toContain(ROOT + 'payments');
      expect(model.classReferences(AM + 'ApplicationDomainElement').map(({ iri }) => iri)).not.toContain(ROOT + 'customer');
    } finally {
      model.dispose();
    }
  });

  it('preserves non-editable nested fields and existing RDF triple terms', async () => {
    const subject = ROOT + 'web-shop';
    const nested = 'urn:example:details';
    const evidence = 'urn:example:evidence';
    const model = await EditableModel.open(seed + `
      <${subject}> <${nested}> <urn:example:detail> ;
        <${evidence}> <<( <${subject}> <urn:example:relation> <urn:example:external> )>> .
    `);
    try {
      model.store.load(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        <urn:example:Shape> sh:targetClass <${AM}ApplicationComponent> ;
          sh:property [ sh:path <${nested}> ; sh:node <urn:example:NestedShape> ] .
      `, { format: 'text/turtle', graph: 'urn:example:shapes' });
      const before = model.serialize('trig');
      expect(model.fields(subject).find(field => field.path === nested)?.unsupported).toContain('node');
      expect(model.fields(subject).find(field => field.path === evidence)?.unsupported).toContain('term');
      expect(model.propertyStatements(subject, nested)).toEqual([`<${subject}> <${nested}> <urn:example:detail> .`]);
      expect(model.propertyStatements(subject, evidence)[0]).toContain('<<(');
      for (const path of [nested, evidence]) {
        expect(() => model.setValues(subject, path, [])).toThrow(/no supported editor/);
      }
      expect(model.serialize('trig')).toBe(before);
      expect(before).toContain('urn:example:evidence');
      expect(before).toContain('<<(m:web-shop <urn:example:relation> <urn:example:external>)>>');
    } finally {
      model.dispose();
    }
  });
  it('edits labels without erasing other languages or geometry; undo and redo replay exact RDF',async()=>{
    const m=await EditableModel.open(seed);const initial=m.snapshot();
    m.rename(ROOT+'web-shop','Boutique','fr');m.rename(ROOT+'web-shop','Online store','en');
    expect(m.values(ROOT+'web-shop','http://www.w3.org/2004/02/skos/core#prefLabel').map(v=>v.value)).toEqual(expect.arrayContaining(['Boutique','Online store']));
    expect(m.changes().removed.some(q=>q.includes('core-vis#'))).toBe(false);
    const changed=m.snapshot();m.undo();m.undo();expect(m.snapshot()).toEqual(initial);m.redo();m.redo();expect(m.snapshot()).toEqual(changed);
    expect(changed.some(q=>q.includes('https://app.linked.archi/workspace/v0.0.0'))).toBe(true);
    m.discard();expect(m.snapshot()).toEqual(initial);expect(m.history).toHaveLength(0);m.dispose();
  });
  it('keeps qualified/direct relationship statements and deletion cascades consistent with the modeller',async()=>{
    const m=await EditableModel.open(seed);const created=m.create(AM+'ApplicationComponent','New component');
    const valid=m.permitted(ROOT+'web-shop',created);expect(valid.length).toBeGreaterThan(0);
    const iri=m.relate(ROOT+'web-shop',created,valid[0].iri);
    expect(m.relationships.getRelationship(iri)?.targetIri).toBe(created);
    expect(m.snapshot().some(q=>q.includes(iri)&&q.includes('reifies'))).toBe(true);
    const before=m.snapshot();m.unrelate(iri);expect(m.relationships.getRelationship(iri)).toBeUndefined();m.undo();expect(m.snapshot()).toEqual(before);
    // The standalone modeller's managers adopt the result with no new normalization.
    const io=new ModelIO(m.store);const text=m.serialize('trig');
    m.store.withoutStamps(()=>{io.load(text,'shop.trig');
      new ModelSession(m.store,new OxigraphElementManager(m.store),new OxigraphViewManager(m.store),undefined,{relationships:new OxigraphRelationshipManager(m.store)}).adopt();});
    expect(m.snapshot()).toEqual(before);m.dispose();
  });
  it('keeps the direct statement that two relationships share until neither of them stands for it', async () => {
    const model = await EditableModel.open(seed);
    try {
      const billing = model.create(AM + 'ApplicationComponent', 'Billing');
      const customers = model.create(AM + 'DataObject', 'Customers');
      const orders = model.create(AM + 'DataObject', 'Orders');
      const direct = (target: string) => `<${billing}> <${AM}accesses> <${target}> .`;
      // Read Access and Write Access are two classes with one direct predicate, so one statement stands for both.
      const reads = model.relate(billing, customers, AM + 'ReadAccess');
      const writes = model.relate(billing, customers, AM + 'WriteAccess');
      expect(model.snapshot()).toContain(direct(customers));

      model.unrelate(reads);
      expect(model.snapshot()).toContain(direct(customers));
      model.undo();
      model.reconnectRelationship(reads, billing, orders);
      expect(model.snapshot()).toEqual(expect.arrayContaining([direct(customers), direct(orders)]));

      model.unrelate(writes);
      expect(model.snapshot()).not.toContain(direct(customers));
      expect(model.snapshot()).toContain(direct(orders));
    } finally {
      model.dispose();
    }
  });
  it('leaves the boxes inside a deleted element where they are, and inside nothing', async () => {
    const inside = `<${ROOT}node-customer> <https://meta.linked.archi/core-vis#inNode> <${ROOT}node-shop-team> .`;
    const model = await EditableModel.open(`${seed}\n${inside}\n`);
    try {
      const before = model.snapshot();
      const box = () => model.snapshot().filter(line => line.startsWith(`<${ROOT}node-customer> `));
      const boxBefore = box();
      expect(boxBefore).toContain(inside);

      model.delete(ROOT + 'shop-team');
      expect(box()).toEqual(boxBefore.filter(line => line !== inside));
      expect(model.snapshot().filter(line => line.includes(`<${ROOT}node-shop-team>`))).toEqual([]);

      model.undo();
      expect(model.snapshot()).toEqual(before);
    } finally {
      model.dispose();
    }
  });
  it('recovers only a matching base and saves triple terms only in lossless formats',async()=>{
    const m=await EditableModel.open(seed);m.rename(ROOT+'web-shop','Edited');const saved=m.checkpoint();
    const restored=await EditableModel.open(seed);restored.recover(saved);expect(restored.snapshot()).toEqual(m.snapshot());
    // A draft recovered over edits of this session is the draft as it was saved, in one step that undo takes back.
    const edited=await EditableModel.open(seed);
    try {
      edited.rename(ROOT+'web-shop','Another name');const own=edited.snapshot();
      edited.recover(saved);
      expect(edited.snapshot()).toEqual(m.snapshot());
      expect(edited.history.map(step=>step.label)).toEqual(['Edit Name','Recover draft']);
      edited.undo();expect(edited.snapshot()).toEqual(own);
    } finally { edited.dispose(); }
    expect(()=>restored.recover({...saved,assets:{}})).toThrow(/metamodel assets/);
    expect(()=>restored.recover({...saved,model:'urn:other'})).toThrow(/different base/);
    expect(()=>m.serialize('json-ld')).toThrow(/triple terms/);
    const xml = await EditableModel.open(m.serialize('rdf-xml'), 'edited.rdf');
    try { expect(xml.snapshot()).toEqual(m.snapshot()); } finally { xml.dispose(); }
    expect(m.changeSet('urn:test:change')).toContain('urn:test:change#added');m.dispose();restored.dispose();
  }, 30_000);

  it('declares the metamodels of a set as the first change of a draft, outside its history (Req 14.6)', async () => {
    // The documents an authoring tool generated for one extension, as a platform would keep them for its workspace.
    const BASE = 'https://platform.qualification.example.org/meta/acme/architecture/operations/1.0.0/';
    const MANIFEST = BASE + 'metamodel#ServiceOperations', TYPE = BASE + 'onto#SupportedApplication';
    const documents = new Map(['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(part =>
      [BASE + part, readFileSync(new URL(`./fixtures/metamodel-set/service-operations-${part}.ttl`, import.meta.url), 'utf8')] as const));
    const asked: string[] = [];
    const bundled = new BundledAssetSource();
    const serving = (held: ReadonlyMap<string, string>): AssetSource => ({ kind: 'chain', fetch: async iri => {
      const text = held.get(dereferenceUrl(iri));
      if (text === undefined) return iri.startsWith(BASE) ? null : bundled.fetch(iri);
      asked.push(dereferenceUrl(iri));
      return { documentIri: iri, text, format: 'text/turtle', origin: 'uploaded' };
    } });
    const statements = (lines: readonly string[]) => lines.filter(line => line.includes('modelConformsToMetamodel'));

    const model = await EditableModel.open(seed, 'shop.ttl', { assetSource: serving(documents) });
    try {
      const declared = model.metamodelIris();
      const opened = model.snapshot();
      // The model opens on what it declares: nothing of the set is read, and none of its types is offered.
      expect(asked).toEqual([]);
      expect(model.types().some(type => type.iri === TYPE)).toBe(false);

      await model.declareMetamodels([MANIFEST, MANIFEST]);
      expect(model.errors).toEqual([]);
      expect(model.writable).toBe(true);
      expect(model.metamodelIris()).toEqual([...declared, MANIFEST]);
      expect([...new Set(asked)].sort()).toEqual([...documents.keys()].sort());
      // The kernel's statement, beside those the model had: one more declaration, and none taken away.
      expect(statements(model.changes().added)).toEqual([expect.stringContaining(`<${MANIFEST}>`)]);
      expect(statements(model.changes().removed)).toEqual([]);
      expect(model.session.metamodelIris().sort()).toEqual([...declared, MANIFEST].sort());
      expect(model.dirty).toBe(true);
      // The types, the fields and the shapes of the set are the model's from here on.
      expect(model.types().some(type => type.iri === TYPE)).toBe(true);
      expect(model.types().some(type => type.iri === AM + 'ApplicationComponent')).toBe(true);
      expect(model.metamodelLoad(MANIFEST)?.asset?.metamodelIri).toBe(MANIFEST);

      // No step of the history: undo has nothing to take back, and an edit after it is undone on its own.
      expect(model.history).toEqual([]);
      model.undo();
      expect(statements(model.changes().added)).toHaveLength(1);
      model.rename(ROOT + 'web-shop', 'Storefront');
      expect(model.history).toHaveLength(1);
      model.undo();
      expect(statements(model.changes().added)).toHaveLength(1);
      expect(model.labelOf(ROOT + 'web-shop')).not.toBe('Storefront');
      // A saved draft of it is recovered where the same set is declared, and nowhere else.
      model.rename(ROOT + 'web-shop', 'Storefront');
      const saved = model.checkpoint();
      expect(saved.metamodels).toEqual([...declared, MANIFEST]);
      const plain = await EditableModel.open(seed, 'shop.ttl', { assetSource: serving(documents) });
      try {
        expect(() => plain.recover(saved)).toThrow(/metamodel assets/);
        await plain.declareMetamodels([MANIFEST]);
        plain.recover(saved);
        expect(plain.snapshot()).toEqual(model.snapshot());
      } finally { plain.dispose(); }

      // What the model declares is declared once, by either name of a bundled metamodel.
      await expect(model.declareMetamodels([MANIFEST])).rejects.toThrow('declares these metamodels already');
      await expect(model.declareMetamodels(declared)).rejects.toThrow('declares these metamodels already');
      await expect(model.declareMetamodels([])).rejects.toThrow('declares these metamodels already');
      expect(model.metamodelIris()).toEqual([...declared, MANIFEST]);

      // Discarding the draft takes the declaration back with every other change.
      model.discard();
      expect(model.snapshot()).toEqual(opened);
      expect(model.dirty).toBe(false);
    } finally { model.dispose(); }

    // A set that does not load is the error: nothing is declared, and the session edits nothing more.
    const partial = new Map([...documents].filter(([address]) => address !== BASE + 'shapes'));
    const broken = await EditableModel.open(seed, 'shop.ttl', { assetSource: serving(partial) });
    try {
      const opened = broken.snapshot();
      await expect(broken.declareMetamodels([MANIFEST])).rejects.toThrow(/The metamodel could not be loaded\. .*shapes/);
      expect(broken.snapshot()).toEqual(opened);
      expect(broken.writable).toBe(false);
      expect(() => broken.rename(ROOT + 'web-shop', 'Storefront')).toThrow();
      await expect(broken.declareMetamodels([MANIFEST])).rejects.toThrow('Load all declared metamodels before editing.');
    } finally { broken.dispose(); }

    // A graph-scoped projection declares nothing.
    const scoped = await EditableModel.open(seed, 'shop.ttl', {
      assetSource: serving(documents), readOnlyProjection: { modelIri: ROOT + 'model' } });
    try {
      await expect(scoped.declareMetamodels([MANIFEST])).rejects.toThrow('A complete model is required');
    } finally { scoped.dispose(); }
  }, 30_000);

  it.each([
    '"text"@ar--rtl',
    '<<( <urn:example:subject> <urn:example:predicate> "text"@ar--rtl )>>',
  ])('refuses a directional string before the store loses it (%s)', async term => {
    await expect(EditableModel.open(`<urn:s> <urn:p> ${term} .`)).rejects.toThrow(/directional language-tagged strings/);
  });
  it('runs real SHACL including the seed warning, and gives each embedded host its own asset URL',async()=>{
    const m=await EditableModel.open(seed);const report=await m.validate();expect(report?.results.some(r=>r.severity==='Warning')).toBe(true);
    expect(assetUrl('core/core-onto.ttl',{baseUrl:'https://one.example/app/'})).toBe('https://one.example/app/assets/core/core-onto.ttl');
    expect(assetUrl('core/core-onto.ttl',{baseUrl:'https://two.example/app/'})).toBe('https://two.example/app/assets/core/core-onto.ttl');m.dispose();
  }, 30_000);

  it('keeps the worker current and discards a report produced before an edit', async () => {
    const model = await EditableModel.open(seed);
    const requests: WorkerRequest[] = [];
    const terminate = vi.fn();
    const worker: validation.WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(request) { requests.push(request); },
      terminate,
    };
    const factory = vi.spyOn(validation, 'createValidationService')
      .mockReturnValueOnce(new validation.WorkerValidationService(worker));
    const report: PlainReport = { conforms: true, results: [], timing: { shacl: 0, tables: 0, nodes: 'all' } };
    let closingReport: ReturnType<EditableModel['validate']> | undefined;
    try {
      const first = model.validate();
      expect(requests.map(request => request.type)).toEqual(['setup', 'load', 'validate']);
      model.rename(ROOT+'web-shop', 'Revised shop');
      expect(requests.at(-1)?.type).toBe('apply');
      worker.onmessage?.({ data: { type: 'report', id: 1, report } });
      expect(await first).toBeUndefined();
      expect(model.report).toBeUndefined();

      const next = model.validate();
      const changes = requests.slice(3, -1);
      expect(changes.length).toBeGreaterThan(0);
      expect(changes.every(request => request.type === 'apply')).toBe(true);
      expect(requests.at(-1)).toMatchObject({ type: 'validate', id: 2 });
      worker.onmessage?.({ data: { type: 'report', id: 2, report } });
      expect(await next).toEqual({ conforms: true, results: [] });
      closingReport = model.validate();
    } finally {
      model.dispose();
      factory.mockRestore();
    }
    expect(terminate).toHaveBeenCalledOnce();
    expect(await closingReport).toBeUndefined();
  });
});

it('passes the installed kernel conformance fixture through the editable workspace', async () => {
  await runShopConformance(file => readFile(file, 'utf8'), async (text, name) => {
    const model = await EditableModel.open(text, name, { assetMode: 'offline' });
    try {
      expect(model.errors).toEqual([]);
      const report = await model.validate();
      if (!report) throw new Error('The workspace did not return a conformance report.');
      return {
        modelIri: model.iri,
        metamodelIris: model.metamodelIris(),
        trig: model.serialize('trig'),
        findings: conformanceFindings(report),
      };
    } finally {
      model.dispose();
    }
  });
}, 30_000);

// Reproduce the shared fixture through the application without writing installed package files.
it('qualifies the shared positive demo and expected findings',async()=>{
  const m=await EditableModel.open(seed);
  m.store.withoutStamps(()=>m.relationships.createQualifiedRelationship({typeIri:AM+'Realization',sourceIri:ROOT+'payments',targetIri:ROOT+'gift-wrapping',modelIri:m.iri,iri:ROOT+'payments-realizes-gift-wrapping'}));
  m.store.withoutStamps(()=>m.setValues(m.iri,'http://www.w3.org/2004/02/skos/core#editorialNote',[{kind:'literal',value:'Canonical interoperability fixture: Payments also realizes Gift wrapping; the Shop server, the only host of both components and the only provider of Hosting, gives the three informational findings.',language:'en'}]));
  const report=await m.validate();expect(report?.results.filter(r=>r.severity==='Violation')).toEqual([]);
  const data=m.serialize('trig');
  const path=join(fixtures,'archimate4-demo.trig');
  expect(readFileSync(path,'utf8')).toBe(data);m.dispose();
}, 30_000);

it('refuses to flatten arbitrary named graphs silently',async()=>{
  await expect(EditableModel.open('<urn:foreign> { <urn:s> <urn:p> <urn:o> }','dataset.trig')).rejects.toThrow(/lose their identities/);
});
