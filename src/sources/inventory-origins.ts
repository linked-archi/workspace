import { DataFactory } from 'n3';
import type { NamedNode } from '@rdfjs/types';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { nn, T } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { EditableModel } from '../model/editor-session';
import type { ElementRow } from './model-source';

const modelGraph = DataFactory.defaultGraph() as unknown as NamedNode;
const prov = (name: string) => nn(NAMESPACES.prov + name);
const direct = ['hadPrimarySource', 'wasDerivedFrom', 'wasQuotedFrom'].map(prov);
const qualified = ['qualifiedPrimarySource', 'qualifiedDerivation', 'qualifiedQuotation'].map(prov);
const entity = prov('entity');

export interface InventoryOrigin {
  readonly iri: string;
  readonly label: string;
  readonly count: number;
}

interface OriginProjection {
  readonly revision: number;
  readonly byElement: ReadonlyMap<string, ReadonlySet<string>>;
  readonly labels: ReadonlyMap<string, string>;
}

const projections = new WeakMap<EditableModel, OriginProjection>();

function collectNamedLinks(editor: EditableModel, predicates: readonly NamedNode[]): Map<string, Set<string>> {
  const links = new Map<string, Set<string>>();
  for (const predicate of predicates) {
    for (const { subject, object } of editor.store.getQuads(null, predicate, null, modelGraph)) {
      if (subject.termType !== 'NamedNode' || object.termType !== 'NamedNode') continue;
      const values = links.get(subject.value) ?? new Set<string>();
      values.add(object.value);
      links.set(subject.value, values);
    }
  }
  return links;
}

function projectionFor(editor: EditableModel): OriginProjection {
  const cached = projections.get(editor);
  if (cached?.revision === editor.dataRevision) return cached;

  const origins = collectNamedLinks(editor, direct);
  const qualifications = collectNamedLinks(editor, qualified);
  if (qualifications.size) {
    const entities = collectNamedLinks(editor, [entity]);
    for (const [subject, records] of qualifications) {
      const values = origins.get(subject) ?? new Set<string>();
      for (const record of records) for (const source of entities.get(record) ?? []) values.add(source);
      if (values.size) origins.set(subject, values);
    }
  }

  const byElement = new Map<string, Set<string>>();
  const labels = new Map<string, string>();
  if (origins.size) {
    const { elements, unclassified } = editor.contents();
    const inventory = new Set([...elements, ...unclassified].map(element => element.iri));
    for (const [subject, sources] of origins) {
      if (inventory.has(subject)) byElement.set(subject, new Set(sources));
    }
    // A source on a reifier speaks for its asserted statement, even when the RDF has several reifiers (WD-32).
    for (const { subject, object } of editor.store.getQuads(null, T.reifies, null, modelGraph)) {
      if (subject.termType !== 'NamedNode' || object.termType !== 'Quad' || object.subject.termType !== 'NamedNode'
        || object.predicate.termType !== 'NamedNode' || !inventory.has(object.subject.value)) continue;
      const sources = origins.get(subject.value);
      if (!sources || !editor.store.getQuads(object.subject, object.predicate, object.object as NamedNode, modelGraph).length) continue;
      const values = byElement.get(object.subject.value) ?? new Set<string>();
      for (const source of sources) values.add(source);
      byElement.set(object.subject.value, values);
    }
    for (const sources of byElement.values()) {
      for (const source of sources) if (!labels.has(source)) labels.set(source, editor.labelOf(source));
    }
  }
  const result = { revision: editor.dataRevision, byElement, labels };
  projections.set(editor, result);
  return result;
}

export function matchingOriginElements(editor: EditableModel, origins: readonly string[]): ReadonlySet<string> {
  const matches = new Set<string>();
  for (const [iri, sources] of projectionFor(editor).byElement) {
    if (origins.some(origin => sources.has(origin))) matches.add(iri);
  }
  return matches;
}

export function elementOrigins(editor: EditableModel, iri: string): readonly { iri: string; label: string }[] {
  const { byElement, labels } = projectionFor(editor);
  const sources = byElement.get(iri) ?? [];
  return [...sources].map(iri => ({ iri, label: labels.get(iri) ?? editor.labelOf(iri) }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri));
}

export function inventoryOrigins(editor: EditableModel, rows: readonly ElementRow[], selected: readonly string[] = []): InventoryOrigin[] {
  const { byElement, labels } = projectionFor(editor);
  const counts = new Map<string, number>();
  for (const { iri } of rows) {
    for (const origin of byElement.get(iri) ?? []) counts.set(origin, (counts.get(origin) ?? 0) + 1);
  }
  return [...new Set([...labels.keys(), ...selected])].map(iri => ({
    iri, label: labels.get(iri) ?? editor.labelOf(iri), count: counts.get(iri) ?? 0,
  })).sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri));
}
