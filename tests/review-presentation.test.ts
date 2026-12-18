// @vitest-environment node
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Parser } from 'n3';
import { EditableModel } from '../src/model/editor-session';
import { reviewPresenter } from '../src/model/review-presentation';

const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const shop = readFileSync(join(kernel, 'fixtures/interoperability/archimate4-demo.trig'), 'utf8');

it('uses the pinned SHACL field and vocabulary labels when the open model has other names', async () => {
  const model = await EditableModel.open(shop, 'shop.trig', { locale: 'fr' });
  try {
    const terms = 'https://example.org/review/';
    const assets = new Parser().parse(`
      @prefix ex: <${terms}> .
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
      @prefix am: <https://meta.linked.archi/archimate4/onto#> .
      ex:shapes {
        ex:form a sh:NodeShape ; sh:targetClass am:ApplicationComponent ; sh:property ex:tierShape .
        ex:tierShape sh:path ex:tier ; sh:name "Support tier"@en, "Niveau"@fr ; sh:maxCount 1 .
        ex:gold skos:prefLabel "Gold"@en, "Or"@fr .
      }`);
    model.store.addQuads(assets);
    const payments = 'https://example.org/acme/shop/payments';
    const before = model.snapshot();
    model.setValues(payments, terms + 'tier', [{ kind: 'iri', value: terms + 'gold' }]);
    const after = model.snapshot();
    model.store.addQuads(new Parser().parse(`
      @prefix ex: <${terms}> .
      @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
      ex:gold skos:prefLabel "Later branch label"@fr .
      <${payments}> skos:prefLabel "Later branch subject"@fr .`));
    const { diff } = model.compareVersions(before, after);
    const card = reviewPresenter(model, diff)(diff.changes.find(change => change.subject === payments)!);
    expect(card.title).toBe('Payments');
    expect(card.fields).toContainEqual({
      predicate: terms + 'tier', label: 'Niveau', language: undefined, before: [], after: ['Or'],
    });
  } finally { model.dispose(); }
}, 10_000);

it('names an element of an extension type, and its fields, as the fact sheet does (Req 9.4)', async () => {
  const model = await EditableModel.open(shop, 'shop.trig');
  try {
    const terms = 'https://example.org/review/';
    // The extension's type specializes the type the element already has; a second, unrelated type has a field too.
    model.store.addQuads(new Parser().parse(`
      @prefix ex: <${terms}> .
      @prefix sh: <http://www.w3.org/ns/shacl#> .
      @prefix owl: <http://www.w3.org/2002/07/owl#> .
      @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
      @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
      @prefix am: <https://meta.linked.archi/archimate4/onto#> .
      ex:concepts {
        ex:SupportedApplication a owl:Class ; rdfs:subClassOf am:ApplicationComponent ; skos:prefLabel "Supported application"@en .
        ex:Audited a owl:Class ; skos:prefLabel "Audited"@en .
      }
      ex:shapes {
        ex:supportForm a sh:NodeShape ; sh:targetClass ex:SupportedApplication ;
          sh:property [ sh:path ex:tier ; sh:name "Support tier"@en ; sh:maxCount 1 ] .
        ex:auditForm a sh:NodeShape ; sh:targetClass ex:Audited ;
          sh:property [ sh:path ex:auditor ; sh:name "Audited by"@en ; sh:maxCount 1 ] .
      }`));
    const payments = 'https://example.org/acme/shop/payments';
    for (const [type, path, value] of [['SupportedApplication', 'tier', 'Standard'], ['Audited', 'auditor', 'Internal audit']]) {
      model.store.addQuads(new Parser().parse(
        `<${payments}> a <${terms}${type}> ; <${terms}${path}> "${value}" .`));
    }
    const before = model.snapshot();
    model.setValues(payments, terms + 'tier', [{ kind: 'literal', value: 'Premium' }]);
    model.setValues(payments, terms + 'auditor', [{ kind: 'literal', value: 'External audit' }]);
    const { diff } = model.compareVersions(before, model.snapshot());
    const card = reviewPresenter(model, diff)(diff.changes.find(change => change.subject === payments)!);

    expect(card.typeLabel).toBe(model.labelOf(model.typeOf(payments)));
    expect(card.typeLabel).toBe('Supported application');
    expect(card.fields.map(({ label, before, after }) => ({ label, before, after }))).toEqual(expect.arrayContaining([
      { label: 'Support tier', before: ['“Standard”'], after: ['“Premium”'] },
      { label: 'Audited by', before: ['“Internal audit”'], after: ['“External audit”'] },
    ]));
  } finally { model.dispose(); }
}, 10_000);

it('never names an element by a class it has beside its own, however many classes that one is under (Req 9.4, WD-74)', async () => {
  const model = await EditableModel.open(shop, 'shop.trig');
  try {
    const terms = 'https://example.org/review/';
    // A profile: a class the element is typed with that specializes none of its types, under more classes than
    // the element's own type is, so the most ancestors alone would choose it.
    const chain = Array.from({ length: 12 }, (_, level) => `ex:Level${level} rdfs:subClassOf ex:Level${level + 1} .`);
    model.store.addQuads(new Parser().parse(`
      @prefix ex: <${terms}> .
      @prefix owl: <http://www.w3.org/2002/07/owl#> .
      @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
      @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
      ex:concepts {
        ex:Audited a owl:Class ; rdfs:subClassOf ex:Level0 ; skos:prefLabel "Audited"@en .
        ${chain.join('\n')}
      }`));
    const payments = 'https://example.org/acme/shop/payments';
    model.store.addQuads(new Parser().parse(`<${payments}> a <${terms}Audited> ; <${terms}auditor> "Internal audit" .`));
    const before = model.snapshot();
    model.setValues(payments, terms + 'auditor', [{ kind: 'literal', value: 'External audit' }]);
    const { diff } = model.compareVersions(before, model.snapshot());
    const card = reviewPresenter(model, diff)(diff.changes.find(change => change.subject === payments)!);

    expect(card.typeLabel).toBe(model.labelOf(model.typeOf(payments)));
    expect(card.typeLabel).not.toBe('Audited');
  } finally { model.dispose(); }
});
