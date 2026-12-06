import type { NamedNode } from '@rdfjs/types';
import { DataFactory } from 'n3';
import { typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { T } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { EditableModel } from '../model/editor-session';
import type { InventoryRelationFilter } from './model-source';

interface Option {
  readonly iri: string;
  readonly label: string;
}

export interface InventoryRelationType extends Option {
  readonly element: readonly Option[];
  readonly type: readonly Option[];
}

type Targets = Record<InventoryRelationFilter['target']['kind'], Map<string, Set<string>>>;
interface Projection {
  readonly revision: number;
  readonly options: readonly InventoryRelationType[];
  readonly byRelation: ReadonlyMap<string, Targets>;
}

const projections = new WeakMap<EditableModel, Projection>();
const defaultGraph = DataFactory.defaultGraph() as unknown as NamedNode;
const byLabel = (a: Option, b: Option) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri);

function relationProjection(editor: EditableModel): Projection {
  const cached = projections.get(editor);
  if (cached?.revision === editor.dataRevision) return cached;

  // The kernel resolves the qualified relationships, including normalized legacy relations (Req 6.1).
  const { elements, unclassified, relationships } = editor.contents();
  const modelElements = new Map([...elements, ...unclassified].map(element => [element.iri, element]));
  const edges = relationships.flatMap(({ typeIri, typeLabel, sourceIri, targetIri, derivation }) =>
    sourceIri && targetIri && modelElements.has(sourceIri) && modelElements.has(targetIri) && !derivation
      ? [{ typeIri, typeLabel, sourceIri, targetIri }] : []);
  const byRelation = new Map<string, Targets>();
  const labels = new Map<string, string>();
  const classLabels = new Map<string, string>();
  if (edges.length) {
    const typesByTarget = new Map(edges.map(edge => [edge.targetIri, new Set<string>()]));
    const ancestors = typeClosure(editor.store);
    for (const { subject, object } of editor.store.getQuads(null, T.rdfType, null, defaultGraph)) {
      const types = typesByTarget.get(subject.value);
      if (types && object.termType === 'NamedNode') {
        for (const type of ancestors(object.value)) types.add(type);
      }
    }
    for (const group of editor.palette.elementGroups) {
      for (const type of group.elements) classLabels.set(type.iri, type.label);
    }
    for (const element of modelElements.values()) classLabels.set(element.typeIri, element.typeLabel);

    for (const { typeIri, typeLabel, sourceIri, targetIri } of edges) {
      labels.set(typeIri, typeLabel);
      const targets = byRelation.get(typeIri) ?? { element: new Map(), type: new Map() };
      byRelation.set(typeIri, targets);
      addSource(targets.element, targetIri, sourceIri);
      for (const type of typesByTarget.get(targetIri) ?? []) addSource(targets.type, type, sourceIri);
    }
  }

  const options = [...byRelation].map(([iri, targets]) => ({
    iri,
    label: labels.get(iri)!,
    element: [...targets.element.keys()].map(iri => ({ iri, label: modelElements.get(iri)!.label })).sort(byLabel),
    type: [...targets.type.keys()].map(iri => ({ iri, label: classLabels.get(iri) ?? editor.labelOf(iri) })).sort(byLabel),
  })).sort(byLabel);
  const projection = { revision: editor.dataRevision, byRelation, options };
  projections.set(editor, projection);
  return projection;
}

function addSource(index: Map<string, Set<string>>, targetIri: string, sourceIri: string) {
  const sources = index.get(targetIri) ?? new Set<string>();
  sources.add(sourceIri);
  index.set(targetIri, sources);
}

export function inventoryRelationTypes(editor: EditableModel): readonly InventoryRelationType[] {
  return relationProjection(editor).options;
}

export function matchingRelationSources(editor: EditableModel, filters: readonly InventoryRelationFilter[]): ReadonlySet<string> {
  const { byRelation } = relationProjection(editor);
  const sources = new Set<string>();
  for (const filter of filters) {
    for (const iri of byRelation.get(filter.typeIri)?.[filter.target.kind].get(filter.target.iri) ?? []) sources.add(iri);
  }
  return sources;
}
