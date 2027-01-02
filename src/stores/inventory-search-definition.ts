import type { ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import type { RdfValue } from '@linked.archi/kernel/property-shapes';
import { canonicalJson } from '../sources/canonical-json';
import { SEARCH_DEFINITION_BYTES, type SearchDefinition } from '../sources/model-searches';
import type { InventoryPropertyFilter, InventoryRelationFilter } from '../sources/model-source';
import { maxColumnWidth, minColumnWidth, type InventorySort } from './inventory-columns';
import { copyInventoryViewSettings, type InventoryViewSettings } from './saved-inventory-views';

/** The kind of definition that Inventory reads: its filters, its columns and its sort (Req 6.7). */
export const INVENTORY_SEARCH_KIND = 'inventory';
/**
 * Changes when a field of the definition gets another meaning. A new field needs no new version, because an earlier
 * workspace does not open a definition with a field that it does not know.
 */
const VERSION = 1;

const FIELDS = ['kind', 'version', 'search', 'types', 'relations', 'lifecycleStages', 'sourceOrigins', 'tags', 'statuses',
  'properties', 'findingsOnly', 'findingSeverities', 'columns'];
/** The lists whose order says nothing: each is a set of choices or of conditions. */
const SETS = ['types', 'relations', 'lifecycleStages', 'sourceOrigins', 'tags', 'statuses', 'properties', 'findingSeverities'];
const SEVERITIES: readonly unknown[] = ['Violation', 'Warning', 'Info'] satisfies ValidationSeverity[];

/**
 * Writes the filters, the columns and the sort of Inventory as a definition that a source keeps (Req 6.7). What is
 * not set is left out, and the text filter is written without the space around it.
 */
export function writeSearchDefinition(settings: InventoryViewSettings): SearchDefinition {
  const { search, types, relations, lifecycleStages, sourceOrigins, tags, statuses, properties, findingsOnly,
    findingSeverities, columns } = copyInventoryViewSettings(settings);
  const list = (name: string, values: readonly unknown[] | undefined) => values?.length ? { [name]: values } : {};
  return {
    kind: INVENTORY_SEARCH_KIND, version: VERSION,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...list('types', types),
    ...list('relations', relations),
    ...list('lifecycleStages', lifecycleStages),
    ...list('sourceOrigins', sourceOrigins),
    ...list('tags', tags),
    ...list('statuses', statuses),
    ...list('properties', properties?.map(filter => filter.test === 'is' ? { ...filter, value: writeValue(filter.value) } : filter)),
    ...(findingsOnly ? { findingsOnly: true } : {}),
    ...(findingsOnly ? list('findingSeverities', findingSeverities) : {}),
    columns: {
      order: columns.order,
      ...(Object.keys(columns.widths).length ? { widths: columns.widths } : {}),
      ...(columns.sort ? { sort: columns.sort } : {}),
      ...(columns.frozen ? { frozen: columns.frozen } : {}),
    },
  };
}

function writeValue({ value, kind, language, datatype }: RdfValue): RdfValue {
  return { value, kind, ...(language ? { language } : {}), ...(datatype ? { datatype } : {}) };
}

/** Returns the size of a definition as the platform measures it: the bytes of its compact JSON in UTF-8. */
export function searchDefinitionBytes(definition: SearchDefinition): number {
  return new TextEncoder().encode(JSON.stringify(definition)).length;
}

/** Checks that a source with the platform's limit keeps the definition (PD-32). */
export function fitsSearchDefinition(definition: SearchDefinition): boolean {
  return searchDefinitionBytes(definition) <= SEARCH_DEFINITION_BYTES;
}

/**
 * Checks whether two sets of Inventory settings are the same search. The order of the chosen types, stages, tags,
 * statuses, origins and conditions does not count, and neither does the order in which a store kept the fields.
 */
export function sameSearchSettings(a: InventoryViewSettings, b: InventoryViewSettings): boolean {
  return comparable(a) === comparable(b);
}

function comparable(settings: InventoryViewSettings): string {
  const definition: Record<string, unknown> = { ...writeSearchDefinition(settings) };
  for (const name of SETS) {
    const values = definition[name];
    if (Array.isArray(values)) definition[name] = values.map(canonicalJson).sort();
  }
  return canonicalJson(definition);
}

type Fields = Record<string, unknown>;

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Checks that a record has no field besides `allowed`, and each of `required`. */
function hasOnly(record: Fields, allowed: readonly string[], required: readonly string[] = []): boolean {
  return Object.keys(record).every(field => allowed.includes(field)) && required.every(field => Object.hasOwn(record, field));
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

/** Returns a list of texts that are not empty. An absent list is an empty one. Returns `undefined` for anything else. */
function names(value: unknown): string[] | undefined {
  if (value === undefined) return [];
  return Array.isArray(value) && value.every(isName) ? [...value] : undefined;
}

function readRelation(value: unknown): InventoryRelationFilter | undefined {
  if (!isRecord(value) || !hasOnly(value, ['typeIri', 'target'], ['typeIri', 'target'])) return;
  const { typeIri, target } = value;
  if (!isName(typeIri) || !isRecord(target) || !hasOnly(target, ['kind', 'iri'], ['kind', 'iri'])) return;
  const { kind, iri } = target;
  if ((kind !== 'element' && kind !== 'type') || !isName(iri)) return;
  return { typeIri, target: { kind, iri } };
}

function readValue(value: unknown): RdfValue | undefined {
  if (!isRecord(value) || !hasOnly(value, ['value', 'kind', 'language', 'datatype'], ['value', 'kind'])) return;
  const { value: text, kind, language, datatype } = value;
  if (typeof text !== 'string' || (kind !== 'literal' && kind !== 'iri')
      || (language !== undefined && !isName(language)) || (datatype !== undefined && !isName(datatype))) return;
  return { value: text, kind, ...(language === undefined ? {} : { language }), ...(datatype === undefined ? {} : { datatype }) };
}

function readCondition(value: unknown): InventoryPropertyFilter | undefined {
  if (!isRecord(value) || !isName(value.path)) return;
  const { path, test } = value;
  if (test === 'any' || test === 'none') return hasOnly(value, ['path', 'test']) ? { path, test } : undefined;
  if (!hasOnly(value, ['path', 'test', 'value'], ['value'])) return;
  if (test === 'contains') return isName(value.value) ? { path, test, value: value.value } : undefined;
  if (test !== 'is') return;
  const exact = readValue(value.value);
  return exact && { path, test, value: exact };
}

/** Returns each item as `read` reads it. An absent list is an empty one. Returns `undefined` if one item cannot be read. */
function items<T>(value: unknown, read: (item: unknown) => T | undefined): T[] | undefined {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return;
  const result: T[] = [];
  for (const item of value) {
    const one = read(item);
    if (one === undefined) return;
    result.push(one);
  }
  return result;
}

function readSort(value: unknown): InventorySort | undefined {
  if (!isRecord(value) || !hasOnly(value, ['id', 'direction'], ['id', 'direction'])) return;
  const { id, direction } = value;
  return isName(id) && (direction === 'ascending' || direction === 'descending') ? { id, direction } : undefined;
}

function readColumns(value: unknown): InventoryViewSettings['columns'] | undefined {
  if (!isRecord(value) || !hasOnly(value, ['order', 'widths', 'sort', 'frozen'], ['order'])) return;
  const order = names(value.order);
  const widths = value.widths ?? {};
  if (!order || value.order === undefined || new Set(order).size !== order.length || !isRecord(widths)
      || Object.values(widths).some(width => !Number.isInteger(width) || (width as number) < minColumnWidth || (width as number) > maxColumnWidth)
      || (value.frozen !== undefined && !isName(value.frozen))) return;
  const sort = value.sort === undefined ? undefined : readSort(value.sort);
  if (value.sort !== undefined && !sort) return;
  return { order, widths: { ...widths as Record<string, number> }, ...(sort ? { sort } : {}),
    ...(value.frozen === undefined ? {} : { frozen: value.frozen as string }) };
}

/**
 * Reads a definition that another account, another version of the workspace or another program wrote (Req 6.7).
 * Returns the settings only for a definition that this version reads completely: one of Inventory's kind and version,
 * with no field and no condition that this version does not know. A definition with a condition that was left out
 * would open as another question under the same name, so it is not opened at all.
 */
export function readSearchDefinition(definition: unknown): InventoryViewSettings | undefined {
  if (!isRecord(definition) || definition.kind !== INVENTORY_SEARCH_KIND || definition.version !== VERSION
      || !hasOnly(definition, FIELDS, ['columns'])) return;
  const { search = '', findingsOnly = false } = definition;
  const types = names(definition.types);
  const relations = items(definition.relations, readRelation);
  const lifecycleStages = names(definition.lifecycleStages);
  const sourceOrigins = names(definition.sourceOrigins);
  const tags = names(definition.tags);
  const statuses = names(definition.statuses);
  const properties = items(definition.properties, readCondition);
  const findingSeverities = names(definition.findingSeverities);
  const columns = readColumns(definition.columns);
  if (typeof search !== 'string' || typeof findingsOnly !== 'boolean' || !types || !relations || !lifecycleStages
      || !sourceOrigins || !tags || !statuses || !properties || !findingSeverities || !columns
      || findingSeverities.some(severity => !SEVERITIES.includes(severity))
      // Severities narrow the elements with findings, so they mean nothing without that filter.
      || (findingSeverities.length > 0 && !findingsOnly)) return;
  return copyInventoryViewSettings({
    search, types, relations, lifecycleStages, sourceOrigins, tags, statuses, properties, findingsOnly,
    findingSeverities: findingSeverities as ValidationSeverity[], columns,
  });
}
