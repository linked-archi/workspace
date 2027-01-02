// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import { DataFactory, Parser } from 'n3';
import {describe,it,expect} from 'vitest';
import { createPinia } from 'pinia';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { modelQuads } from '@linked.archi/kernel/model-manager/model-queries.js';
import { IRI, nn, T, triple } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { SparqlResult, ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { OxigraphRdfStore } from '@linked.archi/kernel/rdf-engine/rdf-store.js';
import {LocalModelSource,digest} from '../src/sources/local-source';
import type { InventoryPropertyFilter } from '../src/sources/model-source';
import { useSessionStore } from '../src/stores/session';
import demo from '../src/sources/demo-inventory.json';

const root=dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const text=readFileSync(join(root,'fixtures/interoperability/archimate4-demo.trig'),'utf8');
const options={initial:{text,name:'shop.trig'}};

// These integration tests load complete, independently owned RDF model sessions.
describe('local RDF source', { timeout: 10_000 }, () => {
  describe('views from model results', () => {
    const shop = 'https://example.org/acme/shop/';
    const payments = shop + 'payments';
    const cardPayment = shop + 'card-payment';
    const realization = shop + 'payments-realizes-card-payment';

    it('ignores an unchanged editing session and refuses to apply an expired one', async () => {
      const session = useSessionStore(createPinia());
      await session.start(new LocalModelSource(options));
      try {
        const model = session.editor!;
        const iri = shop + 'view-service-realization';
        const draft = session.prepareStagedEdit(iri)!;
        const snapshot = { type: 'snapshot' as const, modelIri: draft.modelIri, quads: draft.quads };
        expect(draft.assets.length).toBeGreaterThan(0);
        expect(await session.applyStagedEdit(draft, snapshot)).toBe(true);
        expect(session.stagedEditOpen).toBe(false);
        expect(model.history).toHaveLength(0);
        const expired = session.prepareStagedEdit(iri)!;
        model.rename(payments, 'Changed in the workspace');
        const changed = model.snapshot();
        expect(await session.applyStagedEdit(expired, snapshot)).toBe(false);
        expect(session.actionError).toMatch(/workspace draft changed/i);
        expect(session.stagedEditOpen).toBe(true);
        expect(model.snapshot()).toEqual(changed);
        expect(model.history).toHaveLength(1);
        session.closeStagedEdit(expired);
        expect(session.stagedEditOpen).toBe(false);
      } finally {
        await session.stop();
      }
    });

    it('creates a named diagram with exactly the selected elements and connecting links in one edit', async () => {
      const session = useSessionStore(createPinia());
      await session.start(new LocalModelSource({ ...options, locale: 'fr' }));
      try {
        const model = session.editor!;
        const before = model.snapshot();
        const draft = session.prepareInventoryView([payments, cardPayment, payments])!;
        expect(draft.members).toEqual({ elements: [payments, cardPayment], relationships: [realization] });
        const diagramOnly = draft.viewpoints.find(item => item.kinds.includes('Diagram') && !item.kinds.includes('Matrix'))!;
        expect(diagramOnly.label).toBe(model.labelOf(diagramOnly.iri));
        expect(await session.createDraftView(draft, 'Matrix', 'Wrong view type', diagramOnly.iri)).toBeUndefined();
        expect(model.snapshot()).toEqual(before);
        const iri = (await session.createDraftView(draft, 'Diagram', 'Paiements et cartes', diagramOnly.iri))!;
        expect(model.views.getView(iri)).toMatchObject({ type: 'Diagram', viewpointIri: diagramOnly.iri, modelIri: model.iri });
        expect(model.values(iri, IRI.prefLabel)).toContainEqual(expect.objectContaining({ value: 'Paiements et cartes', language: 'fr' }));
        const nodes = model.views.getNodes(iri);
        expect(nodes.map(node => node.elementIri).sort()).toEqual([payments, cardPayment].sort());
        expect(new Set(nodes.map(node => node.bounds.x)).size).toBe(2);
        expect(model.views.getLinks(iri)).toEqual([expect.objectContaining({
          relationshipIri: realization, sourceElementIri: payments, targetElementIri: cardPayment,
        })]);
        expect(model.history).toHaveLength(1);
        const after = model.snapshot();
        await session.undo();
        expect(model.snapshot()).toEqual(before);
        await session.redo();
        expect(model.snapshot()).toEqual(after);
      } finally {
        await session.stop();
      }
    });

    it('uses named report resources, includes qualified relationship ends and refuses an expired view draft', async () => {
      const session = useSessionStore(createPinia());
      await session.start(new LocalModelSource(options));
      try {
        const model = session.editor!;
        const question = model.questions()[0]!;
        const answer: SparqlResult = { type: 'bindings', results: [
          { relationship: nn(realization), literal: { value: shop + 'web-shop' }, unrelated: nn('urn:elsewhere') },
        ] };
        expect(session.prepareReportView({ type: 'boolean', value: true }, question, {})).toBeUndefined();
        expect(session.prepareReportView({ type: 'bindings', results: [{ text: { value: payments } }] }, question, {})).toBeUndefined();
        const draft = session.prepareReportView(answer, question, {})!;
        expect(draft.members).toEqual({ elements: [payments, cardPayment], relationships: [realization] });
        model.rename(payments, 'Changed since the report ran');
        const updated = model.snapshot();
        expect(await session.createDraftView(draft, 'Catalog', 'Expired result', '')).toBeUndefined();
        expect(session.actionError).toMatch(/model changed/i);
        expect(model.snapshot()).toEqual(updated);
        const current = session.prepareReportView(answer, question, {})!;
        const iri = (await session.createDraftView(current, 'Matrix', 'Relationship results', ''))!;
        expect(model.views.getView(iri)?.type).toBe('Matrix');
        expect(model.views.getMembers(iri).sort()).toEqual([payments, cardPayment, realization].sort());
        expect(model.views.getNodes(iri)).toEqual([]);
      } finally {
        await session.stop();
      }
    });
  });

  describe('reviewed spreadsheet imports', () => {
    const shop = 'https://example.org/acme/shop/';
    const definition = 'http://www.w3.org/2004/02/skos/core#definition';
    const columns = { identity: 'Identity', name: 'Name', type: 'Type' };
    const upload = (csv: string) => new File([csv], 'inventory.csv');

    it('previews existing identities, preserves translations and applies one recoverable edit', async () => {
      const session = useSessionStore(createPinia());
      const input = text + '\nmg:semantic { m:payments skos:definition "- Old"@en, "Paiements"@fr . }';
      await session.start(new LocalModelSource({ initial: { text: input, name: 'spreadsheet.trig' } }));
      try {
        const editor = session.editor!;
        const baseline = editor.serialize('trig');
        const unchanged = await session.previewSpreadsheet(upload("IRI,Definition\n" + shop + "payments,\"'- Old\""), columns);
        expect(unchanged?.changes).toEqual([]);
        const csv = ['Identity,Name,Type,' + definition, shop + 'payments,,,New',
          shop + 'web-shop,Shop with checkout,Application Component,Newly described'].join('\n');
        const preview = (await session.previewSpreadsheet(upload(csv), columns))!;
        expect(preview.changes).toHaveLength(3);
        expect(preview.findings.every(finding => finding.severity !== 'Violation')).toBe(true);
        expect(editor.serialize('trig')).toBe(baseline);
        expect(session.canUndo).toBe(false);
        expect(await session.applySpreadsheet(preview)).toBe(true);
        expect(editor.history).toHaveLength(1);
        expect(editor.values(shop + 'payments', definition)).toEqual(expect.arrayContaining([
          expect.objectContaining({ value: 'New', language: 'en' }),
          expect.objectContaining({ value: 'Paiements', language: 'fr' }),
        ]));
        expect(editor.labelOf(shop + 'web-shop')).toEqual('Shop with checkout');
        expect(await session.applySpreadsheet(preview)).toBe(false);
        const edited = editor.serialize('trig');
        await session.undo();
        expect(editor.serialize('trig')).toBe(baseline);
        await session.redo();
        expect(editor.serialize('trig')).toBe(edited);
      } finally {
        await session.stop();
      }
    }, 30_000);

    // Both candidate previews run SHACL over the complete ArchiMate fixture.
    it('keeps a rejected or expired preview out of the draft', async () => {
      const session = useSessionStore(createPinia());
      await session.start(new LocalModelSource(options));
      try {
        const model = session.editor!;
        const count = 'urn:test:minimum-count';
        const graph = model.loaded[0].graphsByRole.shapes?.[0];
        expect(graph).toBeTruthy();
        const shapes = new Parser().parse(`
          @prefix sh: <http://www.w3.org/ns/shacl#> .
          @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
          <urn:test:ComponentShape> a sh:NodeShape ;
            sh:targetClass <https://meta.linked.archi/archimate4/onto#ApplicationComponent> ;
            sh:property <urn:test:Nonnegative> .
          <urn:test:Nonnegative> a sh:PropertyShape ;
            sh:path <${count}> ; sh:datatype xsd:integer ; sh:minInclusive 0 ;
            sh:message "Enter a nonnegative count." .
        `);
        model.store.addQuads(shapes.map(q => DataFactory.quad(q.subject, q.predicate, q.object, DataFactory.namedNode(graph!))));
        const before = model.serialize('trig');
        const invalid = (await session.previewSpreadsheet(upload('IRI,Name,' + count + '\n' +
          shop + 'web-shop,Valid name,-1'), columns))!;
        expect(invalid.findings).toContainEqual(expect.objectContaining({ severity: 'Violation', message: expect.stringContaining('nonnegative count') }));
        expect(await session.applySpreadsheet(invalid)).toBe(false);
        expect(model.serialize('trig')).toBe(before);
        expect(session.canUndo).toBe(false);

        expect(await session.previewSpreadsheet(upload('IRI,Name\nurn:unknown,Other'), columns)).toBeUndefined();
        expect(session.actionError).toMatch(/row 2/i);
        expect(await session.previewSpreadsheet(upload('IRI,Name\n' + shop + 'web-shop,One\n' + shop + 'web-shop,Two'), columns))
          .toBeUndefined();
        expect(session.actionError).toMatch(/repeats an element identity/);

        const valid = (await session.previewSpreadsheet(upload('IRI,Name,' + count + '\n' +
          shop + 'web-shop,Valid name,2'), columns))!;
        expect(valid.findings.every(finding => finding.severity !== 'Violation')).toBe(true);
        model.rename(shop + 'payments', 'Changed independently');
        const intervening = model.serialize('trig');
        expect(await session.applySpreadsheet(valid)).toBe(false);
        expect(session.actionError).toMatch(/model changed/);
        expect(model.serialize('trig')).toBe(intervening);
      } finally {
        await session.stop();
      }
    }, 60_000);
  });

  it('uses the shared ArchiMate fixture for inventory and preserves the complete file',async()=>{
    const source=new LocalModelSource(options),[summary]=await source.listModels();
    const model=await source.open(summary!.ref);
    expect(await model.metamodels()).toEqual(demo.metamodels);
    expect((await model.query({})).items.map(r=>r.iri).sort()).toEqual(demo.rows.map(r=>r.iri).sort());
    expect(model.editor!.serialize('trig')).toBe(text);
    expect(model.editor!.contents().views).toHaveLength(2);
    expect((await model.query({text:'web shop'})).total).toBe(1);
    await model.close();
  }, 20_000);

  it('opens large local RDF with its complete query store and the shared import label order', async () => {
    const element = 'https://example.org/acme/shop/web-shop';
    const valueCount = 20_000;
    const data = `${text}\nmg:semantic {
      m:web-shop skos:altLabel "Boutique"@fr, "Winkel"@nl ;
        <urn:test:samples> ${Array.from({ length: valueCount }, (_, index) => index).join(', ')} .
    }`;
    const withoutEnglish = data.replace('skos:prefLabel "Web shop"@en', 'skos:prefLabel "Winkel"@nl, "Boutique"@fr');
    const source = new LocalModelSource({ initial: { text: withoutEnglish, name: 'large-shop.trig' } });
    const { opened } = await source.openCurrent();
    try {
      const editor = opened.editor!;
      expect(editor.store.behind).toBe(false);
      expect(editor.labelOf(element)).toBe('Winkel');
      const count = editor.query('SELECT (COUNT(?value) AS ?count) WHERE { ?element <urn:test:samples> ?value }');
      if (count.type !== 'bindings') throw new Error('Expected SPARQL bindings');
      expect(Number(count.results[0]?.count?.value)).toBe(valueCount);
      expect(editor.values(element, 'http://www.w3.org/2004/02/skos/core#altLabel')).toEqual(expect.arrayContaining([
        expect.objectContaining({ value: 'Boutique', language: 'fr' }),
        expect.objectContaining({ value: 'Winkel', language: 'nl' }),
      ]));
    } finally {
      await opened.close();
    }
  });

  it('accepts only the current draft at its exact base and keeps rejected drafts dirty',async()=>{
    const source=new LocalModelSource(options),[summary]=await source.listModels();
    const model=await source.open(summary!.ref),editor=model.editor!;
    const before=editor.snapshot(),base={...model.base};
    editor.rename(demo.rows[0]!.iri,'Changed payments');
    const id='urn:test:save',trig=editor.changeSet(id);
    const change={id,trig,sha256:await digest(trig),model:model.ref,base,origin:'workspace' as const,intent:'save' as const};
    expect((await model.submit({...change,sha256:'wrong'})).status).toBe('refused');
    expect((await model.submit({...change,base:{id:'old'}})).status).toBe('conflict');
    expect(editor.dirty).toBe(true);
    editor.undo();expect(editor.snapshot()).toEqual(before);editor.redo();
    expect((await model.submit(change)).status).toBe('saved');
    expect(editor.dirty).toBe(false);expect(model.base.id).not.toBe(base.id);
    expect((await model.submit(change)).status).toBe('conflict');
    await model.close();
  });

  it('refuses malformed or lossy imports without closing the previous model', async () => {
    const source = new LocalModelSource(options);
    const { opened: model, summary } = await source.openCurrent();
    try {
      await expect(source.importFile('broken turtle', 'bad.ttl')).rejects.toThrow();
      await expect(source.importFile('<urn:g> { <urn:s> <urn:p> <urn:o> }', 'foreign.trig')).rejects.toThrow(/graph/);
      const reopened = await source.open(summary.ref, summary.latest);
      try {
        expect(reopened).not.toBe(model);
        expect(reopened.editor!.serialize('trig')).toBe(text);
      } finally {
        await reopened.close();
      }
      expect(model.editor!.serialize('trig')).toBe(text);
    } finally {
      await model.close();
    }
  });

  it('can reopen a closed session and respects the requested version of a local file', async () => {
    const source = new LocalModelSource(options);
    const [summary] = await source.listModels();
    const first = await source.open(summary!.ref, summary!.latest);
    await first.close();
    await expect(source.open(summary!.ref, { id: 'missing' })).rejects.toThrow(/version/);
    const second = await source.open(summary!.ref, summary!.latest);
    try {
      expect(second === first).toBe(false);
      expect(second.editor!.serialize('trig')).toBe(text);
    } finally {
      await second.close();
    }
  }, 20_000);

  it('opens the first local editor with its summary and transfers fresh sessions to later callers', async () => {
    const source = new LocalModelSource(options);
    await expect(source.openCurrent(undefined, { id: 'wrong-version' })).rejects.toThrow(/version/);
    const { opened: first, summary } = await source.openCurrent();
    try {
      expect(first.ref).toEqual(summary.ref);
      expect(first.base).toEqual(summary.latest);
      expect(await source.listModels()).toEqual([summary]);
      await first.close();
      const { opened: second } = await source.openCurrent(summary.ref, summary.latest);
      try {
        expect(second === first).toBe(false);
        expect(second.editor!.serialize()).toBe(text);
      } finally {
        await second.close();
      }
    } finally {
      await first.close();
    }
  }, 20_000);

  it('keeps the inventory projection current for translations, applied edits and undo', async () => {
    const source = new LocalModelSource(options);
    const { opened: model } = await source.openCurrent();
    try {
      const editor = model.editor!;
      const iri = demo.rows.find(row => row.label === 'Web shop')!.iri;
      expect((await model.query({text:'WEB SHOP'})).items[0]?.iri).toBe(iri);
      expect((await model.query({text:'Boutique en ligne'})).total).toBe(0);
      editor.rename(iri, 'Boutique en ligne', 'fr');
      expect((await model.query({text:'BOUTIQUE EN LIGNE'})).items[0]).toMatchObject({iri,label:'Web shop'});
      editor.undo();
      expect((await model.query({text:'Boutique en ligne'})).total).toBe(0);
      editor.redo();
      expect((await model.query({text:'Boutique en ligne'})).items[0]?.iri).toBe(iri);
    } finally {
      await model.close();
    }
  });

  it('projects authored inventory fields and their preferred RDF values from the filtered model', async () => {
    const iri = demo.rows.find(row => row.label === 'Web shop')!.iri;
    const definition = 'http://www.w3.org/2004/02/skos/core#definition';
    const unshaped = 'urn:test:unshaped-inventory-value';
    const described = `${text}\n<${iri}> <${definition}> "Sales site"@en, "Site de vente"@fr ; <${unshaped}> "Keep this RDF" .`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ locale: 'fr-CA', initial: { text: described, name: 'columns.trig' } }));
    try {
      const editor = session.editor!;
      const row = session.rows.find(row => row.iri === iri)!;
      expect(session.inventoryFields).toContainEqual(expect.objectContaining({ path: definition, label: 'Definition' }));
      expect(session.inventoryFields.some(field => field.path === unshaped)).toBe(false);
      expect(session.inventoryValue(row, definition)).toBe('Site de vente');
      expect(session.inventoryValue(row, unshaped)).toBe('');
      expect(editor.values(iri, unshaped)[0]?.value).toBe('Keep this RDF');

      editor.setValues(iri, definition, [{ kind: 'literal', value: 'Boutique', language: 'fr' }]);
      expect(session.inventoryValue(row, definition)).toBe('Boutique');
      editor.undo();
      expect(session.inventoryValue(row, definition)).toBe('Site de vente');

      session.search = 'no matching element';
      expect(session.inventoryFields).toEqual([]);
      session.search = 'web shop';
      expect(session.inventoryFields.some(field => field.path === definition)).toBe(true);
    } finally {
      await session.stop();
    }
  });

  it('edits the shaped row explicitly and protects unshaped, unsupported and read-only cells', async () => {
    const shop = 'https://example.org/acme/shop/';
    const skos = 'http://www.w3.org/2004/02/skos/core#';
    const unshaped = 'urn:test:keep-inventory-rdf';
    const input = `${text}\n<${shop}web-shop> <${skos}prefLabel> "Boutique"@fr ; <${unshaped}> "Keep me" .
      <${shop}payments> <${skos}definition> <<( <${shop}payments> <urn:test:evidence> <urn:test:source> )>> .`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'inline.trig' } }));
    try {
      const editor = session.editor!;
      const row = { iri: shop + 'web-shop' };
      const payments = { iri: shop + 'payments' };
      session.select(payments.iri);
      const initial = editor.serialize('trig');
      const nameField = session.inventoryEditField(row, 'name');
      expect(nameField).toMatchObject({ path: skos + 'prefLabel' });
      expect(session.inventoryEditField(row, skos + 'definition')?.label).toBe('Definition');
      expect(session.inventoryEditField(row, 'type')).toBeUndefined();
      expect(session.inventoryEditField(row, 'iri')).toBeUndefined();
      expect(session.inventoryEditField(row, unshaped)).toBeUndefined();
      expect(session.inventoryEditField(payments, skos + 'definition')).toBeUndefined();
      expect(await session.setInventoryValues(payments, skos + 'definition', [])).toBe(false);
      expect(editor.serialize('trig')).toBe(initial);

      const values = session.inventoryValues(row.iri, nameField!.path);
      expect(await session.setInventoryValues(row, 'name', values.map(value =>
        value.language === 'en' ? { ...value, value: 'Grid label' } : value))).toBe(true);
      expect(session.selected).toBe(payments.iri);
      expect(editor.labelOf(payments.iri)).toBe('Payments');
      expect(editor.values(row.iri, nameField!.path)).toContainEqual(expect.objectContaining({ value: 'Boutique', language: 'fr' }));
      expect(editor.labelOf(row.iri)).toBe('Grid label');
      expect(editor.history).toHaveLength(1);
      session.undo();
      expect(editor.serialize('trig')).toBe(initial);

      session.capabilities = { ...session.capabilities!, write: 'none' };
      expect(session.inventoryEditField(row, 'name')).toBeUndefined();
      expect(await session.setInventoryValues(row, 'name', values)).toBe(false);
      expect(editor.serialize('trig')).toBe(initial);
    } finally {
      await session.stop();
    }
  });

  it('previews one shared SHACL property and undoes all changed rows including provenance', async () => {
    const shop = 'https://example.org/acme/shop/';
    const definition = 'http://www.w3.org/2004/02/skos/core#definition';
    const input = `${text}\nmg:semantic {
      m:payments skos:definition "Old definition"@en, "Paiements"@fr .
      m:customer skos:definition <<( m:customer <urn:test:evidence> <urn:test:source> )>> .
    }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'bulk.trig' } }));
    try {
      const editor = session.editor!;
      const payments = { iri: shop + 'payments' };
      const webShop = { iri: shop + 'web-shop' };
      const customer = { iri: shop + 'customer' };
      const rows = [payments, webShop, payments];
      const value = { kind: 'literal', value: 'Shared definition', language: 'en' } as const;
      const before = editor.serialize('trig');
      expect(session.inventoryBulkFields(rows)).toContainEqual(expect.objectContaining({ path: definition, label: 'Definition' }));
      expect(session.inventoryBulkFields([payments, payments])).toEqual([]);
      expect(() => session.previewInventoryBulkEdit([...rows, customer], definition, value)).toThrow(/supported by every/);
      expect(() => session.previewInventoryBulkEdit(rows, definition, { ...value, language: 'invalid tag' })).toThrow();

      const preview = session.previewInventoryBulkEdit(rows, definition, value);
      expect(preview.changes.map(change => change.iri)).toEqual([payments.iri, webShop.iri]);
      expect(preview.changes[0]!.before).toEqual(expect.arrayContaining([
        expect.objectContaining({ value: 'Old definition', language: 'en' }),
        expect.objectContaining({ value: 'Paiements', language: 'fr' }),
      ]));
      expect(preview.changes[0]!.after).toEqual([
        expect.objectContaining({ value: 'Paiements', language: 'fr' }), expect.objectContaining(value),
      ]);
      expect(editor.serialize('trig')).toBe(before);
      expect(editor.history).toHaveLength(0);

      expect(await session.applyInventoryBulkEdit(preview)).toBe(true);
      expect(editor.history).toHaveLength(1);
      expect(editor.values(payments.iri, definition)).toEqual(expect.arrayContaining([...preview.changes[0]!.after]));
      expect(editor.values(webShop.iri, definition)).toEqual(preview.changes[1]!.after);
      expect(session.previewInventoryBulkEdit(rows, definition, value).changes).toEqual([]);
      const after = editor.serialize('trig');
      await session.undo();
      expect(editor.serialize('trig')).toBe(before);
      await session.redo();
      expect(editor.serialize('trig')).toBe(after);
    } finally {
      await session.stop();
    }
  });

  it('appends authored named tags without replacing values or partially applying an invalid selection', async () => {
    const shop = 'https://example.org/acme/shop/';
    const application = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const keywords = 'https://schema.org/keywords';
    const tagPath = 'urn:test:bulk-tags:registryTag';
    const literalsOnly = 'urn:test:bulk-tags:literalKeywords';
    const multipleClasses = 'urn:test:bulk-tags:multipleClasses';
    const unrelated = 'urn:test:bulk-tags:unrelated';
    const hosting = 'urn:test:bulk-tags:hosting';
    const residency = 'urn:test:bulk-tags:residency';
    const category = 'urn:test:bulk-tags:Category';
    const region = 'urn:test:bulk-tags:Region';
    const nonmember = 'urn:test:bulk-tags:untyped';
    const input = `${text}
      mg:semantic {
        m:payments <${tagPath}> "Payments"@en .
        m:web-shop <${tagPath}> "Shop"@en, <${hosting}> .
      }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'bulk-tags.trig' }, locale: 'fr-CA' }));
    try {
      const model = session.editor!;
      const payments = { iri: shop + 'payments' };
      const webShop = { iri: shop + 'web-shop' };
      const rows = [payments, webShop, payments];
      expect(session.inventoryBulkTagFields(rows)).toEqual([]);
      // Reset authored field descriptors before installing the fixture graphs.
      await model.loadMetamodel(model.metamodelIris()[0]);
      model.edit('Load tag fixture assets', () => model.store.addQuads(parseModelText(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
        <urn:test:bulk-tags:ontology> {
          <${tagPath}> rdfs:subPropertyOf <urn:test:bulk-tags:keyword> .
          <urn:test:bulk-tags:keyword> rdfs:subPropertyOf <http://schema.org/keywords> .
          <${literalsOnly}> rdfs:subPropertyOf <${keywords}> .
          <${multipleClasses}> rdfs:subPropertyOf <${keywords}> .
          <${region}> rdfs:subClassOf <${category}> .
          <${hosting}> skos:prefLabel "Hosting"@en, "Hébergement"@fr .
          <${residency}> a <${region}> ; <https://schema.org/name> "Data residency"@en, "Résidence des données"@fr .
          <${nonmember}> skos:prefLabel "Not a member"@en .
        }
        <urn:test:bulk-tags:shapes> {
          <urn:test:bulk-tags:form> a sh:NodeShape ; sh:targetClass <${application}> ;
            sh:property
              [ sh:path <${tagPath}> ; sh:nodeKind sh:IRIOrLiteral ; sh:maxCount 2 ;
                sh:in (<${hosting}> <${residency}> "Shop"@en "Payments"@en) ],
              [ sh:path <${keywords}> ; sh:class <${category}> ; sh:in (<${residency}> <${nonmember}>) ],
              [ sh:path <${literalsOnly}> ; sh:nodeKind sh:Literal ; sh:in (<${hosting}> "Shop"@en) ],
              [ sh:path <${multipleClasses}> ; sh:class <${category}> ; sh:in (<${residency}>) ],
              [ sh:path <${multipleClasses}> ; sh:class <urn:test:bulk-tags:RequiredExtraClass> ],
              [ sh:path <${unrelated}> ; sh:name "Tags" ; sh:in (<${hosting}>) ] .
        }`, 'application/trig')));
      const before = model.serialize('trig');
      const historyCount = model.history.length;
      const options = Object.fromEntries(session.inventoryBulkTagFields(rows).map(({ field, tags }) => [field.path, tags]));
      expect(options).toEqual({
        [tagPath]: [{ iri: hosting, label: 'Hébergement' }, { iri: residency, label: 'Résidence des données' }],
        [keywords]: [{ iri: residency, label: 'Résidence des données' }],
      });
      expect(session.inventoryBulkTagFields([payments, { iri: shop + 'customer' }])).toEqual([]);
      expect(() => session.previewInventoryBulkEdit(rows, unrelated, { kind: 'iri', value: hosting }, 'add-tag'))
        .toThrow(/supported by every/);
      expect(() => session.previewInventoryBulkEdit(rows, keywords, { kind: 'iri', value: nonmember }, 'add-tag'))
        .toThrow(/named tag/);
      expect(() => session.previewInventoryBulkEdit(rows, tagPath, { kind: 'literal', value: 'Shop', language: 'en' }, 'add-tag'))
        .toThrow(/named tag/);
      expect(() => session.previewInventoryBulkEdit(rows, tagPath, { kind: 'iri', value: residency }, 'add-tag'))
        .toThrow(/allowed range for Web shop/);
      expect(model.serialize('trig')).toBe(before);

      const tag = { kind: 'iri', value: hosting } as const;
      const preview = session.previewInventoryBulkEdit(rows, tagPath, tag, 'add-tag');
      expect(preview.changes).toEqual([expect.objectContaining({
        iri: payments.iri,
        after: [expect.objectContaining({ value: 'Payments', language: 'en' }), tag],
      })]);
      expect(model.serialize('trig')).toBe(before);
      expect(model.history).toHaveLength(historyCount);
      expect(await session.applyInventoryBulkEdit(preview)).toBe(true);
      expect(model.history).toHaveLength(historyCount + 1);
      expect(model.values(payments.iri, tagPath)).toEqual(expect.arrayContaining([...preview.changes[0]!.after]));
      expect(model.values(webShop.iri, tagPath)).toEqual(expect.arrayContaining([
        tag, expect.objectContaining({ value: 'Shop', language: 'en' }),
      ]));
      const noChange = session.previewInventoryBulkEdit(rows, tagPath, tag, 'add-tag');
      expect(noChange.changes).toEqual([]);
      expect(await session.applyInventoryBulkEdit(noChange)).toBe(false);
      const after = model.serialize('trig');
      await session.undo();
      expect(model.serialize('trig')).toBe(before);
      await session.redo();
      expect(model.serialize('trig')).toBe(after);
      const stale = session.previewInventoryBulkEdit(rows, keywords, { kind: 'iri', value: residency }, 'add-tag');
      await session.undo();
      expect(await session.applyInventoryBulkEdit(stale)).toBe(false);
      expect(model.serialize('trig')).toBe(before);
    } finally {
      await session.stop();
    }
  });

  it('archives selected rows through a shaped boolean without changing lifecycle or model membership', async () => {
    const shop = 'https://example.org/acme/shop/';
    const application = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const oslcArchived = 'http://open-services.net/ns/core#archived';
    const boolean = 'http://www.w3.org/2001/XMLSchema#boolean';
    const archive = 'urn:test:archive:recordArchived';
    const secondary = 'urn:test:archive:AdditionalRecordType';
    const unrelated = 'urn:test:archive:unrelated';
    const status = 'http://www.w3.org/ns/adms#status';
    const stage = 'https://meta.linked.archi/arch-processes#atLifecycleStage';
    const input = `${text}
      mg:semantic {
        m:payments <${archive}> "1"^^<${boolean}> .
        m:web-shop <${archive}> false ; <${unrelated}> false ;
          <${status}> <urn:test:archive:approved> ; <${stage}> <urn:test:archive:in-service> .
        m:customer <${archive}> false .
      }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'archive.trig' }, locale: 'fr-CA' }));
    try {
      const model = session.editor!;
      const payments = { iri: shop + 'payments' };
      const webShop = { iri: shop + 'web-shop' };
      const customer = { iri: shop + 'customer' };
      const rows = [payments, webShop, payments];
      expect(session.inventoryBulkArchiveFields(rows)).toEqual([]);
      // Reset authored field descriptors before installing the fixture graphs.
      await model.loadMetamodel(model.metamodelIris()[0]);
      model.edit('Load archive fixture assets', () => model.store.addQuads(parseModelText(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        @prefix owl: <http://www.w3.org/2002/07/owl#> .
        @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
        @prefix ex: <urn:test:archive:> .
        <urn:test:archive:ontology> {
          <${archive}> rdfs:subPropertyOf ex:archiveFlag .
          ex:archiveFlag rdfs:subPropertyOf <${oslcArchived}> .
          ex:unbounded rdfs:subPropertyOf <${oslcArchived}> .
          ex:incompatibleKind rdfs:subPropertyOf <${oslcArchived}> .
          ex:falseRequired rdfs:subPropertyOf <${oslcArchived}> .
          ex:falseOnly rdfs:subPropertyOf <${oslcArchived}> .
          ex:notBoolean rdfs:subPropertyOf <${oslcArchived}> .
          ex:crossProperty rdfs:subPropertyOf <${oslcArchived}> .
          <${secondary}> a owl:Class .
        }
        <urn:test:archive:shapes> {
          ex:form a sh:NodeShape ; sh:targetClass <${application}> ;
            sh:property
              [ sh:path <${archive}> ; sh:name "Record archived"@en, "Fiche archivée"@fr ;
                sh:datatype xsd:boolean ; sh:nodeKind sh:Literal ; sh:maxCount 1 ; sh:in (false true) ],
              [ sh:path ex:unbounded ; sh:datatype xsd:boolean ],
              [ sh:path ex:incompatibleKind ; sh:datatype xsd:boolean ; sh:maxCount 1 ; sh:nodeKind sh:IRI ],
              [ sh:path ex:falseRequired ; sh:datatype xsd:boolean ; sh:maxCount 1 ; sh:hasValue false ],
              [ sh:path ex:falseOnly ; sh:datatype xsd:boolean ; sh:maxCount 1 ; sh:in (false) ],
              [ sh:path ex:notBoolean ; sh:datatype xsd:string ; sh:maxCount 1 ],
              [ sh:path ex:crossProperty ; sh:datatype xsd:boolean ; sh:maxCount 1 ; sh:equals <${unrelated}> ],
              [ sh:path <${unrelated}> ; sh:name "Archived" ; sh:datatype xsd:boolean ; sh:maxCount 1 ] .
          ex:secondaryForm a sh:NodeShape ; sh:targetClass <${secondary}> ;
            sh:property [ sh:path <${archive}> ; sh:in (false) ] .
        }`, 'application/trig')));
      expect(session.inventoryBulkArchiveFields(rows)).toEqual([
        expect.objectContaining({ path: archive, label: 'Fiche archivée' }),
      ]);
      expect(session.inventoryBulkArchiveFields([...rows, customer])).toEqual([]);
      expect(() => session.previewInventoryArchive([...rows, customer], archive)).toThrow(/supported by every/);
      expect(() => session.previewInventoryArchive(rows, unrelated)).toThrow(/supported by every/);
      const before = model.serialize('trig');
      const historyCount = model.history.length;
      const inventory = session.rows.map(row => row.iri);
      const term = { kind: 'literal', value: 'true', datatype: boolean };
      const preview = session.previewInventoryArchive(rows, archive);
      expect(preview.changes).toEqual([expect.objectContaining({
        iri: webShop.iri,
        before: [expect.objectContaining({ ...term, value: 'false' })],
        after: [expect.objectContaining(term)],
      })]);
      expect(model.serialize('trig')).toBe(before);
      expect(model.history).toHaveLength(historyCount);

      expect(await session.applyInventoryBulkEdit(preview)).toBe(true);
      expect(session.rows.map(row => row.iri)).toEqual(inventory);
      expect(model.history).toHaveLength(historyCount + 1);
      expect(model.history.at(-1)?.label).toBe('Archive selected elements');
      expect(model.values(webShop.iri, archive)).toEqual([expect.objectContaining(term)]);
      expect(model.values(webShop.iri, status)).toEqual([{ kind: 'iri', value: 'urn:test:archive:approved' }]);
      expect(model.values(webShop.iri, stage)).toEqual([{ kind: 'iri', value: 'urn:test:archive:in-service' }]);
      expect(model.values(customer.iri, archive)).toEqual([expect.objectContaining({ ...term, value: 'false' })]);
      const repeated = session.previewInventoryArchive(rows, archive);
      expect(repeated.changes).toEqual([]);
      expect(await session.applyInventoryBulkEdit(repeated)).toBe(false);
      const after = model.serialize('trig');
      await session.undo();
      expect(await session.applyInventoryBulkEdit(repeated)).toBe(false);
      expect(session.actionError).toMatch(/Preview the selected rows again/);
      expect(model.serialize('trig')).toBe(before);
      await session.redo();
      expect(model.serialize('trig')).toBe(after);
      await session.undo();
      model.edit('Add second class assertion', () => model.store.addQuads([triple(nn(webShop.iri), T.rdfType, nn(secondary))]));
      expect(session.inventoryBulkFields(rows).some(field => field.path === archive)).toBe(true);
      expect(session.inventoryBulkArchiveFields(rows)).toEqual([]);
      expect(() => session.previewInventoryArchive(rows, archive)).toThrow(/supported by every/);
    } finally {
      await session.stop();
    }
  });

  it('rejects bulk previews from an earlier revision or a reopened model with the same IRI', async () => {
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource(options));
    try {
      const definition = 'http://www.w3.org/2004/02/skos/core#definition';
      const rows = session.rows.filter(row => row.label === 'Payments' || row.label === 'Web shop');
      const value = { kind: 'literal', value: 'Shared definition', language: 'en' } as const;
      const preview = session.previewInventoryBulkEdit(rows, definition, value);
      const model = session.editor!;
      const modelIri = model.iri;
      model.rename(rows[0]!.iri, 'Intervening edit');
      const afterRename = model.serialize('trig');
      expect(await session.applyInventoryBulkEdit(preview)).toBe(false);
      expect(session.actionError).toMatch(/Preview the selected rows again/);
      expect(model.serialize('trig')).toBe(afterRename);
      expect(model.history).toHaveLength(1);
      await session.undo();

      const oldModelPreview = session.previewInventoryBulkEdit(rows, definition, value);
      await session.importFile(new File([text], 'reopened.trig'));
      expect(session.editor).not.toBe(model);
      expect(session.editor!.iri).toBe(modelIri);
      expect(await session.applyInventoryBulkEdit(oldModelPreview)).toBe(false);
      expect(session.editor!.serialize('trig')).toBe(text);
      expect(session.editor!.history).toHaveLength(0);
    } finally {
      await session.stop();
    }
  });

  // The search must work with independently validated RDF before and after reopening.
  it('restores a private findings search against a fresh SHACL report after reopening the model', async () => {
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ ...options, sourceId: 'saved-findings-test' }));
    try {
      await session.validate();
      expect(session.validation?.results).toHaveLength(3);
      session.findingsOnly = true;
      const expected = session.rows.map(row => row.iri);
      expect(await session.saveInventorySearchAs('Current findings')).toBe('done');
      const saved = session.inventorySearches[0]!;
      expect(saved.settings?.findingSeverities).toBeUndefined();
      session.setInventoryFindings(true, ['Info']);
      expect(await session.saveInventorySearchAs('Information only')).toBe('done');
      const info = session.inventorySearches.find(search => search.name === 'Information only')!;
      expect(info.settings?.findingSeverities).toEqual(['Info']);

      await session.importFile(new File([text], 'reopened.trig'));
      expect(session.findingsOnly).toBe(false);
      expect(session.validation).toBeUndefined();
      expect(session.inventorySearches[0]?.id).toBe(saved.id);
      const validating = session.validate();
      expect(await session.openInventorySearch(info.id)).toBe('done');
      await validating;
      expect(session.findingsOnly).toBe(true);
      expect(session.selectedFindingSeverities).toEqual(['Info']);
      expect(session.rows.map(row => row.iri)).toEqual(expected);
      expect(await session.openInventorySearch(saved.id)).toBe('done');
      expect(session.selectedFindingSeverities).toEqual([]);
      expect(session.rows.map(row => row.iri)).toEqual(expected);
      expect(session.editor!.serialize('trig')).toBe(text);
      expect(session.editor!.history).toHaveLength(0);
    } finally {
      await session.stop();
    }
  }, 60_000);

  it('creates one localized RDF catalog from current results with exactly reversible membership', async () => {
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ ...options, sourceId: 'create-catalog-test', locale: 'fr' }));
    try {
      const editor = session.editor!;
      const before = editor.serialize('trig');
      session.selectedTypes = ['https://meta.linked.archi/archimate4/onto#ApplicationComponent'];
      expect(session.rows).toHaveLength(2);
      expect(await session.saveInventoryCatalog('Services du magasin')).toBe(true);
      const catalog = session.views.find(view => view.label === 'Services du magasin')!;
      expect(catalog.type).toBe('Catalog');
      expect(editor.views.getMembers(catalog.iri).sort()).toEqual(session.rows.map(row => row.iri).sort());
      expect(editor.values(catalog.iri, 'http://www.w3.org/2004/02/skos/core#prefLabel')).toEqual([
        expect.objectContaining({ value: 'Services du magasin', language: 'fr' }),
      ]);
      expect(session.inventorySearches).toEqual([]);
      expect(editor.history).toHaveLength(1);
      const after = editor.serialize('trig');
      await session.undo();
      expect(editor.serialize('trig')).toBe(before);
      await session.redo();
      expect(editor.serialize('trig')).toBe(after);
    } finally {
      await session.stop();
    }
  });

  it('combines type facets with OR and search with AND and keeps the counts available', async () => {
    const app = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const actor = 'https://meta.linked.archi/archimate4/onto#BusinessActor';
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource(options));
    try {
      const editor = session.editor!;
      session.selectedTypes = [app, actor];
      const reference = editor.query(`SELECT DISTINCT ?element WHERE {
        VALUES ?type { <${app}> <${actor}> }
        ?element a ?type ; <https://meta.linked.archi/core#inModel> <${editor.iri}> .
      }`);
      if (reference.type !== 'bindings') throw new Error('Expected SPARQL bindings');
      expect(reference.results.length).toBeGreaterThan(1);
      expect(session.rows.map(row => row.iri).sort()).toEqual(reference.results.map(row => row.element.value).sort());

      session.search = 'web shop';
      expect(session.rows.map(row => row.label)).toEqual(['Web shop']);
      const typeCounts = session.typeFacets.flatMap(group => group.types);
      expect(typeCounts.find(type => type.iri === app)?.count).toBe(1);
      expect(typeCounts.find(type => type.iri === actor)?.count).toBe(0);
      session.selectedTypes = [actor];
      expect(session.rows).toHaveLength(0);
      session.selectedTypes = [];
      expect(session.rows.map(row => row.label)).toEqual(['Web shop']);
    } finally {
      await session.stop();
    }
  });

  it('matches authored property conditions and counts against reference SPARQL (Req 6.10)', async () => {
    const shop = 'https://example.org/acme/shop/';
    const app = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const actor = 'https://meta.linked.archi/archimate4/onto#BusinessActor';
    const note = 'urn:test:inventory:reviewNote';
    const pilot = 'urn:test:inventory:pilotService';
    const service = 'urn:test:inventory:service';
    const input = `${text}\nmg:semantic {
      m:payments <${note}> "Pilot launch"@en ; <${pilot}> <${service}> .
      m:web-shop <${note}> "Pilot launch"@fr .
      m:customer <${note}> "Pilot launch"@en .
    }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'properties.trig' }, locale: 'fr' }));
    try {
      const editor = session.editor!;
      const source = session.openModel!;
      editor.store.addQuads(parseModelText(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
        <urn:test:inventory:assets> {
          <urn:test:inventory:form> a sh:NodeShape ; sh:targetClass <${app}> ;
            sh:property [ sh:path <${note}> ; sh:name "Review note"@en, "Note de revue"@fr ],
                        [ sh:path <${pilot}> ; sh:nodeKind sh:IRI ] .
          <${service}> skos:prefLabel "Pilot service"@en, "Service pilote"@fr .
        }`, 'application/trig'));
      expect(session.inventoryFilterFields).toContainEqual(expect.objectContaining({ path: note, label: 'Note de revue' }));
      expect(session.inventoryFilterValues(pilot)).toEqual([
        expect.objectContaining({ label: 'Service pilote', value: { kind: 'iri', value: service } }),
      ]);
      session.selectedTypes = [actor];
      expect(session.inventoryFilterFields.some(field => field.path === note)).toBe(false);
      session.selectedTypes = [];

      const check = async (properties: InventoryPropertyFilter[], clause: string, names: string[]) => {
        const reference = editor.query(`SELECT DISTINCT ?element WHERE { ?element a <${app}> . ${clause} }`);
        if (reference.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        const expected = reference.results.map(row => row.element.value).sort();
        expect(expected).toEqual(names.map(name => shop + name).sort());
        session.propertyFilters = properties;
        expect(session.rows.map(row => row.iri).sort()).toEqual(expected);
        expect((await source.query({ properties })).items.map(row => row.iri).sort()).toEqual(expected);
        expect((await source.facets({ properties })).types[app]).toBe(expected.length);
        expect(session.typeFacets.flatMap(group => group.types).find(type => type.iri === app)?.count).toBe(expected.length);
      };
      await check([{ path: note, test: 'any' }], `?element <${note}> ?value .`, ['payments', 'web-shop']);
      await check([{ path: note, test: 'is', value: { kind: 'literal', value: 'Pilot launch', language: 'en' } }],
        `?element <${note}> "Pilot launch"@en .`, ['payments']);
      await check([{ path: pilot, test: 'is', value: { kind: 'iri', value: service } }],
        `?element <${pilot}> <${service}> .`, ['payments']);
      await check([{ path: pilot, test: 'contains', value: 'pilote' }],
        `?element <${pilot}> ?value .
         GRAPH <urn:test:inventory:assets> { ?value <${IRI.prefLabel}> ?label }
         FILTER(LANG(?label) = "fr" && CONTAINS(LCASE(STR(?label)), "pilote"))`, ['payments']);
      await check([{ path: pilot, test: 'none' }],
        `FILTER NOT EXISTS { ?element <${pilot}> ?service }`, ['web-shop']);
      await check([{ path: note, test: 'contains', value: 'LAUNCH' }, { path: pilot, test: 'none' }],
        `?element <${note}> ?value .
         FILTER(CONTAINS(LCASE(STR(?value)), "launch"))
         FILTER NOT EXISTS { ?element <${pilot}> ?service }`, ['web-shop']);
      session.search = 'payments';
      expect(session.rows).toHaveLength(0);
      session.clearInventoryFilters();
      expect(session.rows).toHaveLength(10);
    } finally {
      await session.stop();
    }
  });

  it('matches authored subtype facets and distinct counts against a reference SPARQL path', async () => {
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const shop = 'https://example.org/acme/shop/';
    const app = am4 + 'ApplicationComponent';
    const actor = am4 + 'BusinessActor';
    const secondary = am4 + 'Artifact';
    const managed = 'urn:test:types:ManagedApplication';
    const deployed = 'urn:test:types:DeployedApplication';
    const webShop = shop + 'web-shop';
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ ...options, locale: 'fr-CA' }));
    const referenceStore = await OxigraphRdfStore.create();
    try {
      const editor = session.editor!;
      const opened = session.openModel!;
      const layers = editor.palette.elementGroups;
      const application = layers.find(group => group.elements.some(element => element.iri === app))!;
      const actorType = layers.flatMap(group => group.elements).find(type => type.iri === actor)!;
      editor.store.addQuads(parseModelText(`
        @prefix owl: <http://www.w3.org/2002/07/owl#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        <urn:test:types:parent> {
          <${managed}> a owl:Class ; rdfs:subClassOf <${app}>, <${actor}> ;
            rdfs:label "Managed application"@en, "Application gérée"@fr .
        }
        <urn:test:types:child> {
          <${deployed}> a owl:Class ; rdfs:subClassOf <${managed}> ; rdfs:label "Application déployée"@fr .
        }`, 'application/trig'));
      // The browser handoff uses Studio-generated taxonomy. Populate the same palette contract here for nesting.
      application.elements.push(...[managed, deployed].map(iri => ({ iri, label: editor.labelOf(iri), isAbstract: false })));
      editor.store.removeQuads([triple(nn(webShop), T.rdfType, nn(app))]);
      editor.store.addQuads([triple(nn(webShop), T.rdfType, nn(deployed)), triple(nn(webShop), T.rdfType, nn(secondary))]);
      const baseline = editor.serialize('trig');
      expect(session.rows.find(row => row.iri === webShop)?.type).toBe(deployed);

      referenceStore.addQuads([
        ...editor.store.getQuads(null, T.subClassOf, null),
        ...modelQuads(editor.store).filter(q => q.predicate.equals(T.rdfType) || q.predicate.equals(T.inModel)),
      ].map(q => triple(q.subject, q.predicate, q.object)));
      const expectedFor = (classes: string[]) => {
        const result = referenceStore.query(`PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          SELECT DISTINCT ?element WHERE {
            VALUES ?class { ${classes.map(iri => `<${iri}>`).join(' ')} }
            ?element a/rdfs:subClassOf* ?class ; <${T.inModel.value}> <${opened.ref.iri}> .
          }`);
        if (result.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return result.results.map(row => row.element.value).sort();
      };

      for (const classes of [[app], [actor], [managed], [secondary], [app, actor, managed, deployed, secondary]]) {
        session.selectedTypes = classes;
        const expected = expectedFor(classes);
        expect(session.rows.map(row => row.iri).sort()).toEqual(expected);
        expect((await opened.query({ types: classes })).items.map(row => row.iri).sort()).toEqual(expected);
      }
      expect(expectedFor([app])).toEqual([shop + 'payments', webShop]);
      expect(expectedFor([secondary])).toEqual([webShop]);

      const facet = session.typeFacets.find(group => group.label === application.category)!;
      expect(facet.types.find(type => type.iri === app)).toMatchObject({ count: 2, children: [{
        iri: managed, label: 'Application gérée', count: 1, otherParents: [actorType.label],
        children: [{ iri: deployed, label: 'Application déployée', count: 1 }],
      }] });
      const { types } = await opened.facets({});
      for (const type of [app, actor, managed, deployed, secondary]) expect(types[type]).toBe(expectedFor([type]).length);
      const summary = session.modelTypeGroups.find(group => group.label === application.category)!;
      expect(summary.count).toBe(expectedFor(summary.types.map(type => type.iri)).length);
      expect(editor.serialize('trig')).toBe(baseline);

      session.selectedTypes = [managed];
      editor.changeType(webShop, app);
      expect(session.rows).toEqual([]);
      expect((await opened.query({ types: [managed] })).total).toBe(0);
      editor.undo();
      expect(session.rows.map(row => row.iri)).toEqual([webShop]);
      expect(editor.serialize('trig')).toBe(baseline);
    } finally {
      referenceStore.dispose();
      await session.stop();
    }
  });

  it('filters authored lifecycle paths against reference SPARQL and restores saved stage selections', async () => {
    const shop = 'https://example.org/acme/shop/';
    const application = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const currentStage = 'https://meta.linked.archi/arch-processes#atLifecycleStage';
    const rolloutStage = 'urn:test:lifecycle:rolloutStage';
    const pilot = 'urn:test:lifecycle:pilot';
    const live = 'urn:test:lifecycle:live';
    const input = `${text}\nmg:semantic {
      m:payments <${rolloutStage}> <${pilot}> .
      m:web-shop <${currentStage}> <${live}> ; <${rolloutStage}> <${live}> .
      m:customer <${currentStage}> <${pilot}> .
    }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'stages.trig' }, locale: 'fr-CA', sourceId: 'lifecycle-test' }));
    try {
      const editor = session.editor!;
      const source = session.openModel!;
      expect(session.lifecycleStages).toEqual([]);
      // Use the metamodel load boundary to invalidate the cached shape descriptors before installing the fixture.
      await editor.loadMetamodel(editor.metamodelIris()[0]);
      editor.edit('Load lifecycle fixture assets', () => editor.store.addQuads(parseModelText(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
        <urn:test:lifecycle:ontology> {
          <${rolloutStage}> rdfs:subPropertyOf <urn:test:lifecycle:currentPhase> .
          <urn:test:lifecycle:currentPhase> rdfs:subPropertyOf <${currentStage}> .
          <${pilot}> skos:prefLabel "Pilot trial"@en, "Projet pilote"@fr .
          <${live}> skos:prefLabel "In service"@en, "En service"@fr .
        }
        <urn:test:lifecycle:shapes> {
          <urn:test:lifecycle:form> a sh:NodeShape ; sh:targetClass <${application}> ;
            sh:property [ sh:path <${currentStage}> ; sh:maxCount 1 ],
                        [ sh:path <${rolloutStage}> ; sh:maxCount 1 ] .
        }`, 'application/trig')));
      const before = editor.serialize('trig');
      const expectedRows = (choices: string[]) => {
        const result = editor.query(`SELECT DISTINCT ?element WHERE {
          VALUES ?step { ${choices.map(iri => `<${iri}>`).join(' ')} }
          VALUES ?path { <${currentStage}> <${rolloutStage}> }
          ?element a <${application}> ; ?path ?step .
        }`);
        if (result.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return result.results.map(({ element }) => element.value).sort();
      };
      const stageCounts = () => Object.fromEntries(session.lifecycleStages.map(stage => [stage.iri, stage.count]));
      expect(session.lifecycleStages).toEqual([
        { iri: live, label: 'En service', count: 1 }, { iri: pilot, label: 'Projet pilote', count: 1 },
      ]);
      for (const stages of [[pilot], [live], [pilot, live]]) {
        session.selectedLifecycleStages = stages;
        expect(session.rows.map(row => row.iri).sort()).toEqual(expectedRows(stages));
        expect((await source.query({ lifecycleStages: stages })).items.map(row => row.iri).sort()).toEqual(expectedRows(stages));
      }
      expect((await source.facets({ lifecycleStages: [pilot] })).lifecycleStages).toEqual({ [pilot]: 1, [live]: 1 });
      session.selectedLifecycleStages = [pilot];
      expect(await session.saveInventorySearchAs('Pilot applications')).toBe('done');
      session.selectedLifecycleStages = [];
      expect(await session.openInventorySearch(session.inventorySearches[0]!.id)).toBe('done');
      expect(session.selectedLifecycleStages).toEqual([pilot]);
      session.search = 'web shop';
      expect(session.rows).toEqual([]);
      expect(stageCounts()).toEqual({ [pilot]: 0, [live]: 1 });
      session.search = '';
      expect(editor.serialize('trig')).toBe(before);

      editor.setValues(shop + 'web-shop', currentStage, [{ kind: 'iri', value: pilot }]);
      expect(session.rows.map(row => row.iri).sort()).toEqual([shop + 'payments', shop + 'web-shop']);
      await session.undo();
      expect(session.rows.map(row => row.iri)).toEqual([shop + 'payments']);
      expect(editor.serialize('trig')).toBe(before);
    } finally {
      await session.stop();
    }
  });

  it('filters authored workflow statuses against reference SPARQL and restores saved status selections', async () => {
    const shop = 'https://example.org/acme/shop/';
    const application = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const status = 'http://www.w3.org/ns/adms#status';
    const recordStatus = 'urn:test:status:recordStatus';
    const unshapedStatus = 'urn:test:status:unshapedStatus';
    const unrelatedStatus = 'urn:test:status:unrelatedStatus';
    const published = 'urn:test:status:published';
    const review = 'urn:test:status:review';
    const other = 'urn:test:status:other';
    const input = `${text}\nmg:semantic {
      m:payments <${recordStatus}> <${review}> ;
        <${unshapedStatus}> <${other}> ; <${unrelatedStatus}> <${other}> .
      m:web-shop <${status}> <${published}>, "published" ; <${recordStatus}> <${published}> .
      m:customer <${status}> <${other}> .
    }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({
      initial: { text: input, name: 'statuses.trig' }, locale: 'fr-CA', sourceId: 'statuses-test',
    }));
    try {
      const editor = session.editor!;
      const source = session.openModel!;
      expect(session.inventoryStatuses).toEqual([]);
      expect((await source.facets({})).statuses).toBeUndefined();
      // Invalidate the cached shape descriptors before installing the test profile.
      await editor.loadMetamodel(editor.metamodelIris()[0]);
      editor.edit('Load status fixture assets', () => editor.store.addQuads(parseModelText(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
        <urn:test:status:ontology> {
          <${recordStatus}> rdfs:subPropertyOf <urn:test:status:workflowStatus> .
          <urn:test:status:workflowStatus> rdfs:subPropertyOf <${status}> .
          <${unshapedStatus}> rdfs:subPropertyOf <${status}> .
          <${unrelatedStatus}> rdfs:label "Status"@en .
          <${published}> skos:prefLabel "Published"@en, "Publié"@fr .
          <${review}> skos:prefLabel "In review"@en, "En révision"@fr .
        }
        <urn:test:status:shapes> {
          <urn:test:status:form> a sh:NodeShape ; sh:targetClass <${application}> ;
            sh:property [ sh:path <${status}> ], [ sh:path <${recordStatus}> ],
                        [ sh:path <${unrelatedStatus}> ; sh:name "Status" ] .
        }`, 'application/trig')));
      const before = editor.serialize('trig');
      function referenceRows(choices: readonly string[]) {
        const results = editor.query(`PREFIX sh: <http://www.w3.org/ns/shacl#>
          PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          SELECT DISTINCT ?element WHERE {
            VALUES ?status { ${choices.map(iri => `<${iri}>`).join(' ')} }
            ?element a <${application}> ; ?path ?status .
            GRAPH <urn:test:status:shapes> {
              ?shape sh:targetClass <${application}> ; sh:property/sh:path ?path .
            }
            FILTER (?path = <${status}> || EXISTS {
              GRAPH <urn:test:status:ontology> { ?path rdfs:subPropertyOf+ <${status}> . }
            })
          }`);
        if (results.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return results.results.map(({ element }) => element.value).sort();
      }
      expect(session.inventoryStatuses).toEqual([
        { iri: review, label: 'En révision', count: 1 },
        { iri: published, label: 'Publié', count: 1 },
      ]);
      for (const selected of [[review], [published], [review, published], [other]]) {
        session.selectedStatuses = selected;
        expect(session.rows.map(row => row.iri).sort()).toEqual(referenceRows(selected));
        expect((await source.query({ statuses: selected })).items.map(row => row.iri).sort()).toEqual(referenceRows(selected));
      }
      expect(session.inventoryStatuses.find(choice => choice.iri === other)?.count).toBe(0);
      expect((await source.facets({ statuses: [review] })).statuses).toEqual({
        [review]: referenceRows([review]).length, [published]: referenceRows([published]).length,
      });
      session.selectedStatuses = [review];
      expect(await session.saveInventorySearchAs('Records in review')).toBe('done');
      session.selectedStatuses = [];
      expect(await session.openInventorySearch(session.inventorySearches[0]!.id)).toBe('done');
      expect(session.selectedStatuses).toEqual([review]);
      session.search = 'web shop';
      expect(session.rows).toEqual([]);
      expect(session.inventoryStatuses.map(choice => choice.count)).toEqual([0, 1]);
      expect((await source.facets({ statuses: [review], text: 'web shop' })).statuses).toEqual({ [review]: 0, [published]: 1 });
      session.search = '';
      expect(editor.serialize('trig')).toBe(before);

      editor.setValues(shop + 'web-shop', status, [{ kind: 'iri', value: review }]);
      expect(session.rows.map(row => row.iri).sort()).toEqual([shop + 'payments', shop + 'web-shop']);
      await session.undo();
      expect(session.rows.map(row => row.iri)).toEqual([shop + 'payments']);
      expect(editor.serialize('trig')).toBe(before);
    } finally {
      await session.stop();
    }
  });

  it('filters grouped named tags against reference SPARQL and restores tag selections', async () => {
    const shop = 'https://example.org/acme/shop/';
    const application = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
    const keywords = 'https://schema.org/keywords';
    const alias = 'urn:test:tags:assetTag';
    const cloud = 'urn:test:tags:cloud';
    const restricted = 'urn:test:tags:restricted';
    const spare = 'urn:test:tags:spare';
    const scheme = 'urn:test:tags:scheme';
    const collection = 'urn:test:tags:collection';
    const termSet = 'urn:test:tags:termSet';
    const input = `${text}\nmg:semantic {
      m:payments <${keywords}> <${cloud}>, "Free text keyword"@en ; <${alias}> <${cloud}> .
      m:web-shop <${alias}> <${restricted}>, <${spare}> .
      m:customer <${keywords}> <${restricted}> .
    }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'tags.trig' }, locale: 'fr-CA', sourceId: 'tag-test' }));
    try {
      const editor = session.editor!;
      const source = session.openModel!;
      expect(session.tagGroups).toEqual([]);
      await editor.loadMetamodel(editor.metamodelIris()[0]);
      editor.edit('Load tag fixture assets', () => editor.store.addQuads(parseModelText(`
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
        @prefix schema: <http://schema.org/> .
        <urn:test:tags:ontology> {
          <${alias}> rdfs:subPropertyOf <urn:test:tags:classification> .
          <urn:test:tags:classification> rdfs:subPropertyOf schema:keywords .
          <${cloud}> a skos:Concept ; schema:name "Cloud"@en ; skos:prefLabel "Nuage"@fr ; skos:inScheme <${scheme}> .
          <${scheme}> a skos:ConceptScheme ; skos:prefLabel "Hosting"@en, "Hébergement"@fr .
          <${collection}> a skos:Collection ; skos:prefLabel "Operations"@en, "Opérations"@fr ; skos:member <${cloud}> .
          <${restricted}> a schema:DefinedTerm ; schema:name "Restricted"@en, "Restreint"@fr ; schema:inDefinedTermSet <${termSet}> .
          <${termSet}> a schema:DefinedTermSet ; schema:name "Governance"@en, "Gouvernance"@fr .
          <${spare}> skos:prefLabel "Réserve"@fr .
        }
        <urn:test:tags:shapes> {
          <urn:test:tags:shape> a sh:NodeShape ; sh:targetClass <${application}> ;
            sh:property [ sh:path <${keywords}> ], [ sh:path <${alias}> ] .
        }`, 'application/trig')));
      const before = editor.serialize('trig');
      const group = (iri: string) => session.tagGroups.find(group => group.iri === iri);
      expect(session.tagGroups).toHaveLength(4);
      expect(group(scheme)).toMatchObject({ label: 'Hébergement', tags: [{ iri: cloud, label: 'Nuage', count: 1 }] });
      expect(group(collection)).toMatchObject({ label: 'Opérations', tags: [{ iri: cloud, label: 'Nuage', count: 1 }] });
      expect(group(termSet)).toMatchObject({ label: 'Gouvernance', tags: [{ iri: restricted, label: 'Restreint', count: 1 }] });
      expect(group('')?.tags).toEqual([{ iri: spare, label: 'Réserve', count: 1 }]);

      const expectedRows = (tags: string[]) => {
        const result = editor.query(`PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
          PREFIX sh: <http://www.w3.org/ns/shacl#>
          SELECT DISTINCT ?element WHERE {
          VALUES ?tag { ${tags.map(iri => `<${iri}>`).join(' ')} }
          { VALUES ?path { <${keywords}> <http://schema.org/keywords> } }
          UNION { GRAPH <urn:test:tags:ontology> { ?path rdfs:subPropertyOf+ <http://schema.org/keywords> . } }
          GRAPH <urn:test:tags:shapes> { ?shape sh:targetClass ?type ; sh:property/sh:path ?path . }
          ?element a ?type ; ?path ?tag .
        }`);
        if (result.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return result.results.map(({ element }) => element.value).sort();
      };
      for (const tags of [[cloud], [restricted], [cloud, restricted, spare]]) {
        session.selectedTags = tags;
        expect(session.rows.map(row => row.iri).sort()).toEqual(expectedRows(tags));
        expect((await source.query({ tags })).items.map(row => row.iri).sort()).toEqual(expectedRows(tags));
      }
      expect((await source.facets({ tags: [cloud] })).tags).toEqual({ [cloud]: 1, [restricted]: 1, [spare]: 1 });
      // Each chosen tag is checked by itself. One that no element has is named, beside one that finds elements.
      session.selectedTags = [cloud, 'urn:test:retired#tag'];
      expect([...session.emptyInventoryFilters]).toEqual(['tag:urn:test:retired#tag']);
      session.selectedTags = [cloud];
      expect(await session.saveInventorySearchAs('Cloud applications')).toBe('done');
      session.selectedTags = [];
      expect(await session.openInventorySearch(session.inventorySearches[0]!.id)).toBe('done');
      expect(session.selectedTags).toEqual([cloud]);
      session.search = 'web shop';
      expect(session.rows).toEqual([]);
      expect(group(scheme)?.tags[0]?.count).toBe(0);
      expect(group(termSet)?.tags[0]?.count).toBe(1);
      session.search = '';
      expect(editor.serialize('trig')).toBe(before);
      expect(before).toContain('"Free text keyword"@en');

      editor.setValues(shop + 'web-shop', alias, [{ kind: 'iri', value: cloud }]);
      expect(session.rows.map(row => row.iri).sort()).toEqual([shop + 'payments', shop + 'web-shop']);
      await session.undo();
      expect(session.rows.map(row => row.iri)).toEqual([shop + 'payments']);
      expect(editor.serialize('trig')).toBe(before);
    } finally {
      await session.stop();
    }
  });

  it('filters named origins against reference SPARQL and tracks attributed values through undo', async () => {
    const shop = 'https://example.org/acme/shop/';
    const definition = 'http://www.w3.org/2004/02/skos/core#definition';
    const billing = shop + 'billing-export';
    const operations = shop + 'operations-export';
    const input = `${text}
      @prefix prov: <http://www.w3.org/ns/prov#> .
      mg:semantic { m:web-shop skos:definition "Sells online"@en . }
      mg:provenance {
        m:payments prov:hadPrimarySource m:billing-export ; prov:wasDerivedFrom m:billing-export .
        m:web-shop prov:qualifiedDerivation m:billing-derivation .
        m:billing-derivation a prov:Derivation ; prov:entity m:billing-export .
        m:customer prov:wasQuotedFrom m:operations-export .
        m:definition-quote a prov:Entity ; rdf:reifies <<(m:web-shop skos:definition "Sells online"@en)>> ;
          prov:wasQuotedFrom m:operations-export ; prov:wasDerivedFrom m:operations-export .
        m:former-quote a prov:Entity ; rdf:reifies <<(m:customer skos:definition "Former description"@en)>> ;
          prov:wasQuotedFrom m:former-export .
        m:model prov:hadPrimarySource m:model-export .
        m:shop-team prov:wasGeneratedBy m:conversion .
        m:conversion a prov:Activity ; prov:used m:conversion-input .
        m:billing-export a prov:Entity ; skos:prefLabel "Billing export"@en, "Export de facturation"@fr .
        m:operations-export a prov:Entity ; skos:prefLabel "Operations export"@en, "Export des opérations"@fr .
        m:former-export a prov:Entity .
        m:model-export a prov:Entity .
        m:conversion-input a prov:Entity .
      }`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: input, name: 'origins.trig' }, locale: 'fr-CA', sourceId: 'origins-test' }));
    try {
      const editor = session.editor!;
      const opened = session.openModel!;
      const before = editor.serialize('trig');
      const referenceRows = (origins: string[]) => {
        const result = editor.query(`PREFIX prov: <http://www.w3.org/ns/prov#>
          PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
          SELECT DISTINCT ?element WHERE {
            VALUES ?origin { ${origins.map(iri => `<${iri}>`).join(' ')} }
            ?element <${T.inModel.value}> <${opened.ref.iri}> .
            {
              ?element (prov:hadPrimarySource|prov:wasDerivedFrom|prov:wasQuotedFrom|prov:qualifiedDerivation/prov:entity) ?origin .
            } UNION {
              ?reifier rdf:reifies <<( ?element ?property ?value )>> ;
                (prov:hadPrimarySource|prov:wasDerivedFrom|prov:wasQuotedFrom) ?origin .
              ?element ?property ?value .
            }
          }`);
        if (result.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return result.results.map(({ element }) => element.value).sort();
      };
      expect(session.inventorySources).toEqual([
        { iri: billing, label: 'Export de facturation', count: 2 },
        { iri: operations, label: 'Export des opérations', count: 2 },
      ]);
      for (const origins of [[billing], [operations], [billing, operations], [shop + 'former-export', shop + 'model-export', shop + 'conversion-input']]) {
        session.selectedOrigins = origins;
        expect(session.rows.map(row => row.iri).sort()).toEqual(referenceRows(origins));
        expect((await opened.query({ sourceOrigins: origins })).items.map(row => row.iri).sort()).toEqual(referenceRows(origins));
      }
      expect((await opened.facets({ sourceOrigins: [billing] })).sourceOrigins).toEqual({ [billing]: 2, [operations]: 2 });

      session.selectedOrigins = [operations];
      expect(await session.saveInventorySearchAs('Operations sources')).toBe('done');
      session.selectedOrigins = [];
      expect(await session.openInventorySearch(session.inventorySearches[0]!.id)).toBe('done');
      expect(session.selectedOrigins).toEqual([operations]);
      session.search = 'web shop';
      expect(session.rows.map(row => row.iri)).toEqual([shop + 'web-shop']);
      expect(session.inventorySources.map(origin => origin.count)).toEqual([1, 1]);
      session.search = '';
      expect(editor.serialize('trig')).toBe(before);

      editor.setValues(shop + 'web-shop', definition, [{ kind: 'literal', value: 'New description', language: 'en' }]);
      expect(session.rows.map(row => row.iri)).toEqual([shop + 'customer']);
      expect((await opened.query({ sourceOrigins: [operations] })).items.map(row => row.iri)).toEqual([shop + 'customer']);
      await session.undo();
      expect(session.rows.map(row => row.iri).sort()).toEqual([shop + 'customer', shop + 'web-shop']);
      expect(editor.serialize('trig')).toBe(before);
    } finally {
      await session.stop();
    }
  });

  it('matches outgoing relation clauses against SPARQL and refreshes them after an edit and undo', async () => {
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const shop = 'https://example.org/acme/shop/';
    const gift = { typeIri: am4 + 'Realization', target: { kind: 'element', iri: shop + 'gift-wrapping' } } as const;
    const process = { typeIri: am4 + 'Assignment', target: { kind: 'type', iri: am4 + 'Process' } } as const;
    const behavior = { typeIri: am4 + 'Realization', target: { kind: 'type', iri: am4 + 'ExternalBehaviorElement' } } as const;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource(options));
    try {
      const editor = session.editor!;
      const iris = () => session.rows.map(row => row.iri).sort();
      const reference = (clauses: string) => {
        const result = editor.query(`PREFIX arch: <https://meta.linked.archi/core#>
          SELECT DISTINCT ?element WHERE {
            ?relationship arch:source ?element; arch:target ?target; a ?relationshipType .
            ${clauses}
          }`);
        if (result.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return result.results.map(row => row.element.value).sort();
      };

      session.relationFilters = [gift, process];
      expect(iris()).toEqual(reference(`{
        VALUES (?relationshipType ?target) { (<${gift.typeIri}> <${gift.target.iri}>) }
      } UNION {
        VALUES ?relationshipType { <${process.typeIri}> }
        ?target a <${process.target.iri}> .
      }`));
      expect(iris()).toEqual([shop + 'customer', shop + 'payments']);
      const page = await session.openModel!.query({ relations: [gift, process], text: 'payments' });
      expect(page.items.map(row => row.iri)).toEqual([shop + 'payments']);
      session.selectedTypes = [am4 + 'ApplicationComponent'];
      expect(iris()).toEqual([shop + 'payments']);
      session.search = 'customer';
      expect(iris()).toEqual([]);
      session.selectedTypes = [];
      expect(iris()).toEqual([shop + 'customer']);
      session.search = '';

      session.relationFilters = [behavior];
      const inherited = reference(`VALUES ?relationshipType { <${behavior.typeIri}> }
        ?target a ?asserted .
        GRAPH ?ontology { ?asserted <http://www.w3.org/2000/01/rdf-schema#subClassOf>+ <${behavior.target.iri}> . }`);
      expect(inherited).toEqual([shop + 'payments', shop + 'shop-server', shop + 'web-shop']);
      expect(iris()).toEqual(inherited);
      expect(session.relationTypes.find(option => option.iri === behavior.typeIri)?.type)
        .toContainEqual({ iri: behavior.target.iri, label: editor.labelOf(behavior.target.iri) });
      expect(editor.serialize('trig')).toBe(text);

      session.relationFilters = [gift];
      editor.unrelate(shop + 'payments-realizes-gift-wrapping');
      expect(iris()).toEqual([]);
      editor.undo();
      expect(iris()).toEqual([shop + 'payments']);
    } finally {
      await session.stop();
    }
  });

  it('names the filters that no element of the model can meet, and follows the model (Req 6.7)', async () => {
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const shop = 'https://example.org/acme/shop/';
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource(options));
    try {
      const editor = session.editor!;
      const empty = () => [...session.emptyInventoryFilters].sort();
      const field = session.inventoryFilterFields[0]!.path;
      expect(empty()).toEqual([]);

      // A type with elements finds something, and so does a more general type of theirs. A type that no element
      // has finds nothing, whether the language has the type or not.
      session.selectedTypes = [am4 + 'ApplicationComponent', am4 + 'ExternalBehaviorElement', am4 + 'Plateau', 'urn:test:retired#Type'];
      expect(empty()).toEqual([`type:${am4}Plateau`, 'type:urn:test:retired#Type']);
      expect(session.rows.length).toBeGreaterThan(0);

      session.selectedTypes = [];
      session.selectedLifecycleStages = ['urn:test:retired#stage'];
      session.selectedOrigins = ['urn:test:retired#export'];
      session.selectedTags = ['urn:test:retired#tag'];
      session.selectedStatuses = ['urn:test:retired#status'];
      expect(empty()).toEqual([
        'lifecycle:urn:test:retired#stage', 'source:urn:test:retired#export', 'status:urn:test:retired#status',
        'tag:urn:test:retired#tag',
      ]);
      expect(session.rows).toEqual([]);

      // A condition has no identifier of its own, so it is named by its place among the conditions of its kind.
      session.clearInventoryFilters();
      const gift = { typeIri: am4 + 'Realization', target: { kind: 'element', iri: shop + 'gift-wrapping' } } as const;
      session.relationFilters = [
        gift, { typeIri: am4 + 'Realization', target: { kind: 'element', iri: shop + 'removed-service' } },
        { typeIri: 'urn:test:retired#Relationship', target: { kind: 'type', iri: am4 + 'Service' } },
      ];
      session.propertyFilters = [{ path: field, test: 'any' }, { path: 'urn:test:retired#field', test: 'none' }];
      expect(empty()).toEqual(['property:1', 'relation:1', 'relation:2']);

      // The model changes under the open search: a condition that found something finds nothing, and back.
      session.propertyFilters = [];
      session.relationFilters = [gift];
      expect(empty()).toEqual([]);
      editor.unrelate(shop + 'payments-realizes-gift-wrapping');
      expect(empty()).toEqual(['relation:0']);
      editor.undo();
      expect(empty()).toEqual([]);
      expect(editor.serialize('trig')).toBe(text);
    } finally {
      await session.stop();
    }
  });

  it('matches SHACL severity rows and distinct element counts against reference SPARQL', async () => {
    const am4 = 'https://meta.linked.archi/archimate4/onto#';
    const arch = 'https://meta.linked.archi/core#';
    const shop = 'https://example.org/acme/shop/';
    const findings: readonly [string, ValidationSeverity][] = [
      ['payments', 'Violation'], ['payments', 'Warning'], ['payments', 'Warning'],
      ['web-shop', 'Info'], ['card-payment', 'Info'], ['view-service-realization', 'Warning'],
    ];
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource(options));
    try {
      const editor = session.editor!;
      session.validation = {
        conforms: false,
        results: findings.map(([resource, severity]) => ({
          focusNode: nn(shop + resource), severity, message: severity,
          resultPath: nn('urn:test:path'), sourceShape: nn('urn:test:shape'),
        })),
      };
      const report = findings.map(([resource, severity]) => `(<${shop}${resource}> "${severity}")`).join(' ');
      const typeScope = `?element a ?type; <${arch}inModel> <${editor.iri}> .
        VALUES ?type { <${am4}ApplicationComponent> <${am4}Service> }`;
      const reference = (projection: string, scope: string, suffix = '') => {
        const result = editor.query(`SELECT ${projection} WHERE {
          VALUES (?element ?severity) { ${report} }
          ${scope}
        } ${suffix}`);
        if (result.type !== 'bindings') throw new Error('Expected SPARQL bindings');
        return result.results;
      };
      const count = (scope: string) => Object.fromEntries(reference('?severity (COUNT(DISTINCT ?element) AS ?count)', scope, 'GROUP BY ?severity')
        .map(row => [row.severity.value, Number(row.count.value)]));
      const inventoryCounts = () => Object.fromEntries(session.inventoryFindingSeverities.map(({ severity, count }) => [severity, count]));

      session.setInventoryFindings(true, ['Warning', 'Info']);
      const filtered = `${typeScope} FILTER(?severity IN ("Warning", "Info"))`;
      const expected = reference('DISTINCT ?element', filtered).map(row => row.element.value).sort();
      expect(session.rows.map(row => row.iri).sort()).toEqual(expected);
      expect(inventoryCounts()).toEqual(count(typeScope));
      expect(inventoryCounts()).toEqual({ Violation: 1, Warning: 1, Info: 2 });

      session.selectedTypes = [am4 + 'ApplicationComponent'];
      session.search = 'pay';
      session.relationFilters = [{ typeIri: am4 + 'Realization', target: { kind: 'element', iri: shop + 'gift-wrapping' } }];
      const narrowed = `?element a <${am4}ApplicationComponent> ; <http://www.w3.org/2004/02/skos/core#prefLabel> ?label .
        ?relationship a <${am4}Realization> ; <${arch}source> ?element ; <${arch}target> <${shop}gift-wrapping> .
        FILTER(CONTAINS(LCASE(STR(?label)), "pay"))`;
      expect(session.rows.map(row => row.iri)).toEqual(reference('DISTINCT ?element', narrowed).map(row => row.element.value));
      expect(inventoryCounts()).toEqual({ Info: 0, ...count(narrowed) });
      session.selectedFindingSeverities = ['Info'];
      expect(session.rows).toEqual([]);
      expect(inventoryCounts()).toEqual({ Violation: 1, Warning: 1, Info: 0 });
      expect(editor.serialize('trig')).toBe(text);
    } finally {
      await session.stop();
    }
  });

  it('finds elements from Jump-to without applying the active inventory filter', async () => {
    const iri = demo.rows.find(row => row.label === 'Web shop')!.iri;
    const labelled = `${text}\n<${iri}>
      <http://www.w3.org/2004/02/skos/core#prefLabel> "Boutique"@fr ;
      <http://www.w3.org/2004/02/skos/core#notation> "WEB-17" ;
      <http://www.w3.org/2008/05/skos-xl#altLabel> <urn:test:context-name> .
      <urn:test:context-name> <http://www.w3.org/2008/05/skos-xl#literalForm> "Digitale winkel"@nl .`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: labelled, name: 'search.trig' } }));
    try {
      session.search = 'no matches';
      expect(session.rows).toEqual([]);
      for (const query of ['boutique', 'WEB-17', 'Digitale winkel', iri]) {
        expect(session.jumpResults(query)).toEqual([expect.objectContaining({
          iri, label: 'Web shop', typeLabel: 'Application Component', glyph: expect.stringContaining('assets/'),
        })]);
      }
      expect(session.jumpResults('no matches')).toEqual([]);
    } finally {
      await session.stop();
    }
  });

  it('identifies an element by its dcterms:identifier, and by its skos:notation where it has none (Req 4.2, 6.3)', async () => {
    const [shopIri, otherIri, thirdIri] = demo.rows.slice(0, 3).map(row => row.iri);
    const identifier = '<http://purl.org/dc/terms/identifier>';
    const notation = '<http://www.w3.org/2004/02/skos/core#notation>';
    // One with both, as a file holds an identifier beside a code of its own; one converted earlier; one newly.
    const identified = `${text}
      <${shopIri}> ${identifier} "id-17" ; ${notation} "CODE-17" .
      <${otherIri}> ${notation} "earlier-18" .
      <${thirdIri}> ${identifier} "id-19" .`;
    const session = useSessionStore(createPinia());
    await session.start(new LocalModelSource({ initial: { text: identified, name: 'identified.trig' } }));
    try {
      const row = (iri: string) => session.rows.find(candidate => candidate.iri === iri)!;
      expect([shopIri, otherIri, thirdIri].map(iri => row(iri).notation)).toEqual(['id-17', 'earlier-18', 'id-19']);
      expect(session.rows.filter(candidate => candidate.notation !== undefined).map(candidate => candidate.iri).sort())
        .toEqual([shopIri, otherIri, thirdIri].sort());
      // Found by either, in the inventory's text filter and in Jump to.
      for (const [query, iri] of [['id-17', shopIri], ['code-17', shopIri], ['earlier-18', otherIri], ['ID-19', thirdIri]] as const) {
        session.search = query;
        expect(session.rows.map(candidate => candidate.iri)).toEqual([iri]);
        expect(session.jumpResults(query).map(result => result.iri)).toEqual([iri]);
      }
    } finally {
      await session.stop();
    }
  });

  it('keeps the model and view identities minted while normalizing an older file', async () => {
    const source = new LocalModelSource({
      initial: {
        name: 'legacy.ttl',
        text: '<urn:example:work> a <https://meta.linked.archi/archimate4/onto#BusinessActor> .',
      },
    });
    const [summary] = await source.listModels();
    const model = await source.open(summary!.ref, summary!.latest);
    try {
      expect(model.editor!.format).toBe('turtle');
      expect(model.editor!.normalization.added.length).toBeGreaterThan(0);
      expect(model.editor!.contents().views).toHaveLength(1);
      expect(model.base).toEqual(summary!.latest);
    } finally {
      await model.close();
    }
  });

  it('publishes an immutable new base before notifying listeners and rejects a competing save', async () => {
    const source = new LocalModelSource(options);
    const [summary] = await source.listModels();
    const model = await source.open(summary!.ref);
    try {
      const editor = model.editor!;
      const startingBase = model.base;
      const startingId = startingBase.id;
      editor.rename(demo.rows[0]!.iri, 'Save me');
      const id = 'urn:test:competing-save';
      const trig = editor.changeSet(id);
      const change = {
        id, trig, sha256: await digest(trig), model: model.ref, base: startingBase,
        origin: 'workspace' as const, intent: 'save' as const,
      };
      const expected = await digest(editor.snapshot().join('\n'));
      const observed: string[] = [];
      editor.subscribe(() => observed.push(model.base.id));
      const results = await Promise.all([model.submit(change), model.submit(change)]);
      expect(results.map(result => result.status).sort()).toEqual(['conflict', 'saved']);
      expect(observed).toEqual([expected]);
      expect(model.base.id).toBe(expected);
      expect(startingBase.id).toBe(startingId);
      expect(editor.dirty).toBe(false);
    } finally {
      await model.close();
    }
  });

  it('keeps a newer edit when the submitted draft changes during hashing', async () => {
    const source = new LocalModelSource(options);
    const [summary] = await source.listModels();
    const model = await source.open(summary!.ref);
    try {
      const editor = model.editor!;
      const base = model.base;
      const element = demo.rows[0]!.iri;
      editor.rename(element, 'Version for export');
      const id = 'urn:test:stale-draft';
      const trig = editor.changeSet(id);
      const saving = model.submit({
        id, trig, sha256: await digest(trig), model: model.ref, base,
        origin: 'workspace', intent: 'save',
      });
      editor.rename(element, 'Edit made during save');

      expect(await saving).toMatchObject({ status: 'refused' });
      expect(model.base).toBe(base);
      expect(editor.dirty).toBe(true);
      expect(editor.labelOf(element)).toBe('Edit made during save');
    } finally {
      await model.close();
    }
  });
});
