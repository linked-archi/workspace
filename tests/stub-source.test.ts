import { describe, expect, it } from 'vitest';
import { createStubSource, STUB_MODEL, STUB_ROWS } from '../src/testing';
import { MODEL_SOURCE_INTERFACE_VERSION } from '../src/sources/model-source';

const AM = 'https://meta.linked.archi/archimate4/onto#';

describe('the stub source', () => {
  it('implements interface version 1 and is read only (design: Model-source interface)', async () => {
    const source = createStubSource({ capabilities: { administer: true } });
    expect(source.interfaceVersion).toBe(MODEL_SOURCE_INTERFACE_VERSION);
    const capabilities = await source.capabilities();
    expect(capabilities.write).toBe('none');
    expect(capabilities.administer).toBe(true);
    expect((await createStubSource().capabilities()).administer).toBe(false);
  });

  it('holds the ten elements of the shared ArchiMate shop example', async () => {
    const model = await createStubSource().open(STUB_MODEL);
    expect(STUB_ROWS).toHaveLength(10);
    expect((await model.query({ limit: 0 })).total).toBe(10);
    expect(await model.metamodels()).toEqual(['https://meta.linked.archi/archimate4/metamodel#ArchiMate4']);
  });

  it('filters by name or identifier, by exact class, and pages', async () => {
    const model = await createStubSource().open(STUB_MODEL);
    expect((await model.query({ text: 'shop' })).total).toBe(3);
    const applications = await model.query({ types: [`${AM}ApplicationComponent`] });
    expect(applications.items.map(row => row.label).sort()).toEqual(['Payments', 'Web shop']);
    const page = await model.query({ sort: { by: 'label', direction: 'asc' }, offset: 2, limit: 2 });
    expect(page.items).toHaveLength(2);
    expect(page.offset).toBe(2);
  });

  it('counts types for facets', async () => {
    const model = await createStubSource().open(STUB_MODEL);
    const facets = await model.facets({});
    expect(facets.types[`${AM}ApplicationComponent`]).toBe(2);
    expect(facets.types[`${AM}Service`]).toBe(4);
    expect(facets.types[`${AM}Node`]).toBe(1);
  });

  it('refuses every change and holds no triples', async () => {
    const model = await createStubSource().open(STUB_MODEL);
    const result = await model.submit({
      id: 'urn:example:change', model: STUB_MODEL, base: model.base, origin: 'workspace', intent: 'save', trig: '', sha256: '',
    });
    expect(result.status).toBe('refused');
    expect((await model.element(STUB_ROWS[0]!.iri)).quads).toEqual([]);
  });

  it("lists its one version as each element's History, and claims History only when asked to (Req 7.7)", async () => {
    expect((await createStubSource().capabilities()).history).toBe(false);
    expect((await createStubSource({ capabilities: { history: true } }).capabilities()).history).toBe(true);
    const model = await createStubSource().open(STUB_MODEL);
    await expect(model.history!(STUB_ROWS[0]!.iri)).resolves.toEqual({ versions: [{ id: 'stub', parents: [] }], unrecorded: false });
    await expect(model.history!('https://example.org/other')).resolves.toEqual({ versions: [], unrecorded: false });
  });

  it('has no other model', async () => {
    await expect(createStubSource().open({ iri: 'https://example.org/other' })).rejects.toThrow(/no model/);
  });
});
