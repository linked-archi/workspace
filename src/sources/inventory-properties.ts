import { DataFactory } from 'n3';
import type { NamedNode } from '@rdfjs/types';
import { comparePropertyShapes, termOf, valueOf, type PropertyShape, type RdfValue } from '@linked.archi/kernel/property-shapes';
import { nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { EditableModel } from '../model/editor-session';
import type { ElementRow, InventoryPropertyFilter } from './model-source';

const modelGraph = DataFactory.defaultGraph() as unknown as NamedNode;

export function inventoryFieldsByType(editor: EditableModel, rows: readonly ElementRow[]) {
  const fields = new Map<string, ReadonlyMap<string, PropertyShape>>();
  for (const type of [...new Set(rows.map(row => row.type))].sort()) {
    fields.set(type, new Map(editor.inventoryFields(type).map(field => [field.path, field])));
  }
  return fields;
}

export function inventoryFieldOptions(
  fieldsByType: ReadonlyMap<string, ReadonlyMap<string, PropertyShape>>,
  accepts: (field: PropertyShape) => boolean = () => true,
) {
  const options = new Map<string, PropertyShape>();
  for (const fields of fieldsByType.values()) {
    for (const [path, field] of fields) if (!options.has(path) && accepts(field)) options.set(path, field);
  }
  return [...options.values()].sort(comparePropertyShapes);
}

function applicableElements(editor: EditableModel, rows: readonly ElementRow[], path: string): Set<string> {
  const types = new Set(rows.map(row => row.type));
  const applicableTypes = new Set([...types].filter(type =>
    editor.inventoryFields(type).some(field => field.path === path && field.maxCount !== 0)));
  return new Set(rows.filter(row => applicableTypes.has(row.type)).map(row => row.iri));
}

/** Match only assertions in the draft and only fields authored for the element type (Req 6.10). */
export function filterInventoryProperties(
  editor: EditableModel, rows: ElementRow[], filters: readonly InventoryPropertyFilter[],
): ElementRow[] {
  let matches = rows;
  for (const filter of filters) {
    if (!matches.length) break;
    const applicable = applicableElements(editor, matches, filter.path);
    if (!applicable.size) return [];
    const needle = filter.test === 'contains' ? filter.value.trim().toLocaleLowerCase() : undefined;
    if (needle === '') return [];
    const exact = filter.test === 'is' ? termOf(filter.value) : null;
    const hits = new Set<string>();
    const referenceLabels = new Map<string, string>();
    for (const { subject, object } of editor.store.getQuads(null, nn(filter.path), null, modelGraph)) {
      if (!applicable.has(subject.value) || (exact && !object.equals(exact))) continue;
      if (needle !== undefined) {
        if (object.termType !== 'Literal' && object.termType !== 'NamedNode') continue;
        if (!object.value.toLocaleLowerCase().includes(needle)) {
          if (object.termType !== 'NamedNode') continue;
          let label = referenceLabels.get(object.value);
          if (label === undefined) {
            label = editor.labelOf(object.value).toLocaleLowerCase();
            referenceLabels.set(object.value, label);
          }
          if (!label.includes(needle)) continue;
        }
      }
      hits.add(subject.value);
    }
    // Absent includes eligible elements with no assertion. It excludes types without the field.
    matches = matches.filter(row => applicable.has(row.iri) && hits.has(row.iri) !== (filter.test === 'none'));
  }
  return matches;
}

export function inventoryPropertyValueKey(value: RdfValue): string {
  return JSON.stringify([value.kind, value.value, value.language ?? '', value.datatype ?? '']);
}

export function inventoryPropertyValueLabel(editor: EditableModel, value: RdfValue): string {
  if (value.kind === 'iri') return editor.labelOf(value.value);
  const text = value.value || '""';
  if (value.language) return `${text} @${value.language}`;
  return value.datatype && value.datatype !== NAMESPACES.xsd + 'string'
    ? `${text} (${editor.labelOf(value.datatype)})` : text;
}

export function inventoryPropertyValues(editor: EditableModel, rows: readonly ElementRow[], path: string) {
  const applicable = applicableElements(editor, rows, path);
  const choices = new Map<string, RdfValue>();
  if (!applicable.size) return [];
  for (const { subject, object } of editor.store.getQuads(null, nn(path), null, modelGraph)) {
    if (!applicable.has(subject.value) || object.termType !== 'NamedNode' && object.termType !== 'Literal') continue;
    const value = valueOf(object);
    choices.set(inventoryPropertyValueKey(value), value);
  }
  return [...choices].map(([key, value]) => ({ key, value, label: inventoryPropertyValueLabel(editor, value) }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
}
