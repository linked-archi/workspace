import { DataFactory } from 'n3';
import type { NamedNode } from '@rdfjs/types';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { PropertyShape } from '@linked.archi/kernel/property-shapes';
import type { EditableModel } from '../model/editor-session';
import type { ElementRow } from './model-source';

type NamedValues = ReadonlyMap<string, ReadonlySet<string>>;
const modelGraph = DataFactory.defaultGraph() as unknown as NamedNode;
const subPropertyOf = nn(NAMESPACES.rdfs + 'subPropertyOf');

/** Property family declared by the loaded ontologies, independent of model assertions. */
export function authoredPropertyFamily(editor: EditableModel, roots: readonly string[]): ReadonlySet<string> {
  const paths = new Set(roots);
  const children = new Map<string, string[]>();
  for (const { subject, object, graph } of editor.store.getQuads(null, subPropertyOf, null)) {
    if (graph.termType === 'DefaultGraph' || subject.termType !== 'NamedNode' || object.termType !== 'NamedNode') continue;
    const edges = children.get(object.value) ?? [];
    edges.push(subject.value);
    children.set(object.value, edges);
  }
  for (const path of paths) for (const child of children.get(path) ?? []) paths.add(child);
  return paths;
}

export function applicableNamedFields(fields: readonly PropertyShape[], paths: ReadonlySet<string>): PropertyShape[] {
  return fields.filter(field => paths.has(field.path) && field.maxCount !== 0);
}

/** Named values of applicable SHACL fields in the named ontology property family (Req 6.1). */
export function authoredNamedFacetValues(editor: EditableModel, roots: readonly string[]): Map<string, Set<string>> {
  const paths = authoredPropertyFamily(editor, roots);
  const { elements, unclassified } = editor.contents();
  const rows = [...elements, ...unclassified];
  const typesByPath = new Map<string, Set<string>>();
  for (const type of new Set(rows.map(row => row.typeIri))) {
    for (const field of applicableNamedFields(editor.inventoryFields(type), paths)) {
      const applicable = typesByPath.get(field.path) ?? new Set<string>();
      applicable.add(type);
      typesByPath.set(field.path, applicable);
    }
  }
  const valuesByElement = new Map<string, Set<string>>();
  if (!typesByPath.size) return valuesByElement;
  const typesByElement = new Map(rows.map(({ iri, typeIri }) => [iri, typeIri]));
  for (const [path, types] of typesByPath) {
    for (const { subject, object } of editor.store.getQuads(null, nn(path), null, modelGraph)) {
      if (subject.termType !== 'NamedNode' || object.termType !== 'NamedNode') continue;
      const type = typesByElement.get(subject.value);
      if (!type || !types.has(type)) continue;
      const values = valuesByElement.get(subject.value) ?? new Set<string>();
      values.add(object.value);
      valuesByElement.set(subject.value, values);
    }
  }
  return valuesByElement;
}

export function matchingNamedFacetElements(valuesByElement: NamedValues, selected: readonly string[]): ReadonlySet<string> {
  const choices = new Set(selected);
  const matches = new Set<string>();
  for (const [iri, values] of valuesByElement) {
    for (const value of values) {
      if (!choices.has(value)) continue;
      matches.add(iri);
      break;
    }
  }
  return matches;
}

export function countNamedFacetValues(valuesByElement: NamedValues, rows: readonly ElementRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  if (!valuesByElement.size) return counts;
  for (const { iri } of rows) {
    for (const value of valuesByElement.get(iri) ?? []) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

export interface NamedInventoryFacetChoice {
  readonly iri: string;
  readonly label: string;
  readonly count: number;
}

export function createNamedInventoryFacet(roots: readonly string[]) {
  const projections = new WeakMap<EditableModel, {
    revision: number;
    byElement: NamedValues;
    labels: ReadonlyMap<string, string>;
  }>();

  function projectionFor(editor: EditableModel) {
    const cached = projections.get(editor);
    if (cached?.revision === editor.dataRevision) return cached;
    const byElement = authoredNamedFacetValues(editor, roots);
    const labels = new Map<string, string>();
    for (const values of byElement.values()) {
      for (const iri of values) if (!labels.has(iri)) labels.set(iri, editor.labelOf(iri));
    }
    const result = { revision: editor.dataRevision, byElement, labels };
    projections.set(editor, result);
    return result;
  }

  return {
    matchingElements(editor: EditableModel, selected: readonly string[]) {
      return matchingNamedFacetElements(projectionFor(editor).byElement, selected);
    },
    choices(editor: EditableModel, rows: readonly ElementRow[], selected: readonly string[] = []): NamedInventoryFacetChoice[] {
      const { byElement, labels } = projectionFor(editor);
      const counts = countNamedFacetValues(byElement, rows);
      return [...new Set([...labels.keys(), ...selected])].map(iri => ({
        iri, label: labels.get(iri) ?? editor.labelOf(iri), count: counts.get(iri) ?? 0,
      })).sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri));
    },
  };
}
