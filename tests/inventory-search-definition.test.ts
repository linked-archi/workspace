import { describe, expect, it } from 'vitest';
import { SEARCH_DEFINITION_BYTES } from '../src/sources/model-searches';
import {
  fitsSearchDefinition, INVENTORY_SEARCH_KIND, readSearchDefinition, sameSearchSettings, searchDefinitionBytes, writeSearchDefinition,
} from '../src/stores/inventory-search-definition';
import type { InventoryViewSettings } from '../src/stores/saved-inventory-views';

const OWNER = 'https://example.test/model#owner';
const PLAIN: InventoryViewSettings = {
  search: '', types: [], relations: [], findingsOnly: false, columns: { order: ['name', 'type', 'iri'], widths: {} },
};
const FULL: InventoryViewSettings = {
  search: 'shop',
  types: ['https://example.test/types#Application', 'https://example.test/types#Service'],
  relations: [
    { typeIri: 'https://example.test/types#Serving', target: { kind: 'element', iri: 'https://example.test/model#web-shop' } },
    { typeIri: 'https://example.test/types#Serving', target: { kind: 'type', iri: 'https://example.test/types#Service' } },
  ],
  lifecycleStages: ['https://example.test/stages#live'],
  sourceOrigins: ['https://example.test/origins#cmdb'],
  tags: ['https://example.test/tags#cloud'],
  statuses: ['https://example.test/status#review'],
  properties: [
    { path: OWNER, test: 'any' },
    { path: 'https://example.test/model#cost', test: 'none' },
    { path: OWNER, test: 'contains', value: 'team' },
    { path: OWNER, test: 'is', value: { value: 'Équipe', kind: 'literal', language: 'fr' } },
    { path: OWNER, test: 'is', value: { value: '7', kind: 'literal', datatype: 'http://www.w3.org/2001/XMLSchema#integer' } },
    { path: OWNER, test: 'is', value: { value: 'https://example.test/model#team', kind: 'iri' } },
  ],
  findingsOnly: true,
  findingSeverities: ['Violation', 'Info'],
  columns: { order: ['name', OWNER, 'type'], widths: { name: 240, [OWNER]: 96 }, sort: { id: OWNER, direction: 'descending' }, frozen: 'name' },
};

describe('the definition of an Inventory search (Req 6.7)', () => {
  it('writes only what is set, with the kind and the version that say who reads it', () => {
    expect(writeSearchDefinition(PLAIN)).toEqual({ kind: 'inventory', version: 1, columns: { order: ['name', 'type', 'iri'] } });
    expect(INVENTORY_SEARCH_KIND).toBe('inventory');
    // The text filter is kept without the space around it, and severities only with the findings filter.
    expect(writeSearchDefinition({ ...PLAIN, search: '  web shop ', findingSeverities: ['Info'] })).toEqual({
      kind: 'inventory', version: 1, search: 'web shop', columns: { order: ['name', 'type', 'iri'] },
    });
  });

  it('reads back what it wrote, whatever order a store kept the fields in', () => {
    expect(readSearchDefinition(writeSearchDefinition(PLAIN))).toEqual(PLAIN);
    const written = writeSearchDefinition(FULL);
    expect(readSearchDefinition(written)).toEqual(FULL);
    // PostgreSQL returns the keys of a record in its own order.
    const reordered = JSON.parse(JSON.stringify(written, Object.keys(flatten(written)).sort().reverse())) as unknown;
    expect(reordered).toEqual(written);
    expect(readSearchDefinition(reordered)).toEqual(FULL);
    expect(sameSearchSettings(readSearchDefinition(reordered)!, FULL)).toBe(true);
  });

  it('is plain JSON that the platform keeps: text, whole numbers, truth values, lists and records', () => {
    const plain = (value: unknown): boolean => typeof value === 'string' || typeof value === 'boolean'
      || (typeof value === 'number' && Number.isInteger(value))
      || (Array.isArray(value) ? value.every(plain) : typeof value === 'object' && value !== null && Object.values(value).every(plain));
    expect(plain(writeSearchDefinition(FULL))).toBe(true);
    expect(JSON.parse(JSON.stringify(writeSearchDefinition(FULL)))).toEqual(writeSearchDefinition(FULL));
  });

  it('does not open a definition of another kind or version, or one with a field that it does not know', () => {
    const written = writeSearchDefinition(FULL);
    const unknown: unknown[] = [
      undefined, null, 'inventory', [written], {},
      { ...written, kind: 'heat-map' }, { ...written, version: 2 }, { ...written, version: '1' }, { ...written, groups: [] },
      (({ columns: _columns, ...rest }) => rest)(written),
    ];
    for (const definition of unknown) expect(readSearchDefinition(definition), JSON.stringify(definition)).toBeUndefined();
  });

  it('does not open a definition with a condition that it does not know, which would be another question', () => {
    const base = writeSearchDefinition(PLAIN);
    const conditions: unknown[] = [
      // Tests that a later version may add.
      { path: OWNER, test: 'is-not', value: { value: 'a', kind: 'literal' } },
      { path: OWNER, test: 'between', from: '1', to: '2' },
      { path: OWNER, test: 'any', negate: true },
      { path: OWNER, test: 'any', value: 'a' },
      { path: OWNER, test: 'contains' }, { path: OWNER, test: 'contains', value: '' }, { path: OWNER, test: 'contains', value: 7 },
      { path: OWNER, test: 'is', value: 'a' }, { path: OWNER, test: 'is', value: { value: 'a', kind: 'blank' } },
      { path: OWNER, test: 'is', value: { value: 'a', kind: 'literal', direction: 'rtl' } },
      { path: '', test: 'any' }, { test: 'any' }, 'owner',
    ];
    for (const condition of conditions) {
      expect(readSearchDefinition({ ...base, properties: [condition] }), JSON.stringify(condition)).toBeUndefined();
    }
    const relations: unknown[] = [
      { typeIri: 'urn:serving', target: { kind: 'none', iri: 'urn:a' } }, { typeIri: 'urn:serving', target: { kind: 'element' } },
      { typeIri: 'urn:serving', target: { kind: 'element', iri: 'urn:a' }, direction: 'incoming' }, { typeIri: 'urn:serving' },
      { typeIri: '', target: { kind: 'type', iri: 'urn:a' } },
    ];
    for (const relation of relations) {
      expect(readSearchDefinition({ ...base, relations: [relation] }), JSON.stringify(relation)).toBeUndefined();
    }
  });

  it('does not open a definition whose filters or columns are not what Inventory sets', () => {
    const base = writeSearchDefinition(PLAIN);
    const columns = (over: Record<string, unknown>) => ({ ...base, columns: { order: ['name'], ...over } });
    const invalid: unknown[] = [
      { ...base, search: 7 }, { ...base, types: 'urn:a' }, { ...base, types: [''] }, { ...base, tags: [7] },
      { ...base, findingsOnly: 'yes' }, { ...base, findingsOnly: true, findingSeverities: ['Fatal'] },
      // Severities narrow the elements with findings, so they mean nothing without that filter.
      { ...base, findingSeverities: ['Info'] },
      { ...base, columns: ['name'] }, { ...base, columns: {} }, columns({ order: 'name' }), columns({ order: ['name', 'name'] }),
      columns({ widths: [] }), columns({ widths: { name: 95 } }), columns({ widths: { name: 641 } }), columns({ widths: { name: 120.5 } }),
      columns({ widths: { name: '120' } }), columns({ sort: { id: 'name' } }), columns({ sort: { id: 'name', direction: 'up' } }),
      columns({ sort: null }), columns({ frozen: '' }), columns({ hidden: ['iri'] }),
    ];
    for (const definition of invalid) expect(readSearchDefinition(definition), JSON.stringify(definition)).toBeUndefined();
    expect(readSearchDefinition(columns({ widths: { name: 96, type: 640 } }))?.columns.widths).toEqual({ name: 96, type: 640 });
  });
});

describe('whether the filters are those of a search (Req 6.7)', () => {
  it('does not count the order of chosen values and conditions, or space around the text', () => {
    const shuffled: InventoryViewSettings = {
      ...FULL, search: ' shop ', types: [...FULL.types].reverse(), relations: [...FULL.relations].reverse(),
      properties: [...FULL.properties!].reverse(), findingSeverities: ['Info', 'Violation'],
    };
    expect(sameSearchSettings(FULL, shuffled)).toBe(true);
    expect(sameSearchSettings(PLAIN, { ...PLAIN, lifecycleStages: [], properties: [], findingSeverities: ['Info'] })).toBe(true);
  });

  it('counts every filter, and the order, the widths, the sort and the frozen column', () => {
    const changes: Partial<InventoryViewSettings>[] = [
      { search: 'shops' }, { types: FULL.types.slice(1) }, { relations: FULL.relations.slice(1) }, { lifecycleStages: [] },
      { sourceOrigins: [] }, { tags: [...FULL.tags!, 'https://example.test/tags#spare'] }, { statuses: [] },
      { properties: FULL.properties!.slice(1) }, { findingsOnly: false }, { findingSeverities: ['Violation'] },
      { columns: { ...FULL.columns, order: ['name', 'type', OWNER] } }, { columns: { ...FULL.columns, widths: { name: 241, [OWNER]: 96 } } },
      { columns: { ...FULL.columns, sort: { id: OWNER, direction: 'ascending' } } }, { columns: { ...FULL.columns, sort: undefined } },
      { columns: { ...FULL.columns, frozen: undefined } },
    ];
    for (const change of changes) expect(sameSearchSettings(FULL, { ...FULL, ...change }), JSON.stringify(change)).toBe(false);
    // A value and the same text with a language are two conditions.
    const language = FULL.properties!.map(filter => filter.test === 'is' && filter.value.language ? { ...filter, value: { ...filter.value, language: 'en' } } : filter);
    expect(sameSearchSettings(FULL, { ...FULL, properties: language })).toBe(false);
  });
});

describe('the size of a definition (PD-32)', () => {
  it('measures the compact JSON in UTF-8, as the platform does', () => {
    const definition = writeSearchDefinition({ ...PLAIN, search: 'é' });
    expect(searchDefinitionBytes(definition)).toBe(JSON.stringify(definition).length + 1);
    expect(fitsSearchDefinition(definition)).toBe(true);
    // Text outside ASCII has more bytes than characters, and the platform counts the bytes.
    const accented = writeSearchDefinition({ ...PLAIN, search: 'é'.repeat(SEARCH_DEFINITION_BYTES / 2) });
    expect(JSON.stringify(accented).length).toBeLessThan(SEARCH_DEFINITION_BYTES);
    expect(fitsSearchDefinition(accented)).toBe(false);
  });

  it('says when the filters are more than a source keeps as one search', () => {
    const tags = (count: number) => Array.from({ length: count }, (_, index) => `https://example.test/tags#${String(index).padStart(6, '0')}`);
    const size = (count: number) => searchDefinitionBytes(writeSearchDefinition({ ...PLAIN, tags: tags(count) }));
    let count = 1;
    while (size(count + 1) <= SEARCH_DEFINITION_BYTES) count++;
    expect(fitsSearchDefinition(writeSearchDefinition({ ...PLAIN, tags: tags(count) }))).toBe(true);
    expect(fitsSearchDefinition(writeSearchDefinition({ ...PLAIN, tags: tags(count + 1) }))).toBe(false);
  });
});

/** Every key of a value, at any depth, for writing the value again with its keys in another order. */
function flatten(value: unknown, keys: Record<string, true> = {}): Record<string, true> {
  if (Array.isArray(value)) for (const item of value) flatten(item, keys);
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      keys[key] = true;
      flatten(item, keys);
    }
  }
  return keys;
}
