import { DataFactory } from 'n3';
import type { NamedNode } from '@rdfjs/types';
import { typeClosure, type TypeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { T } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { EditableModel } from '../model/editor-session';
import type { ElementRow } from './model-source';

export interface InventoryTypeFacet {
  iri: string;
  label: string;
  count: number;
  children: InventoryTypeFacet[];
  otherParents: string[];
}

export interface InventoryTypeFacetGroup {
  label: string;
  types: InventoryTypeFacet[];
}

interface InventoryTypes {
  revision: number;
  byElement: ReadonlyMap<string, readonly string[]>;
  used: ReadonlySet<string>;
  facetIris: ReadonlySet<string>;
  groups: InventoryTypeFacetGroup[];
}

const projections = new WeakMap<EditableModel, InventoryTypes>();
const modelGraph = DataFactory.defaultGraph() as unknown as NamedNode;

function strictAncestors(iri: string, ancestors: TypeClosure): ReadonlySet<string> {
  // A cycle makes classes mutually inclusive. Only strict relationships are displayed (WD-30).
  return new Set(ancestors(iri).filter(parent => !ancestors(parent).includes(iri)));
}

function closestParents<T extends { iri: string }>(candidates: readonly T[], ancestors: TypeClosure): T[] {
  return candidates.filter(parent => !candidates.some(other => other !== parent
    && ancestors(other.iri).includes(parent.iri) && !ancestors(parent.iri).includes(other.iri)));
}

export function elementParentTypes(editor: EditableModel, type: string): readonly string[] {
  const ancestors = typeClosure(editor.store);
  const parents = strictAncestors(type, ancestors);
  return closestParents(editor.types().filter(candidate => parents.has(candidate.iri)), ancestors).map(parent => parent.iri);
}

function buildInventoryTypes(editor: EditableModel): InventoryTypes {
  const { elements, unclassified } = editor.contents();
  const rows = [...elements, ...unclassified];
  const assertedTypes = new Map(rows.map(row => [row.iri, [row.typeIri]]));
  for (const { subject, object } of editor.store.getQuads(null, T.rdfType, null, modelGraph)) {
    if (subject.termType !== 'NamedNode' || object.termType !== 'NamedNode') continue;
    const types = assertedTypes.get(subject.value);
    if (types && !types.includes(object.value)) types.push(object.value);
  }

  const ancestors = typeClosure(editor.store);
  const used = new Set<string>();
  const byElement = new Map<string, readonly string[]>();
  for (const [iri, asserted] of assertedTypes) {
    // All asserted classes contribute, even when the grid displays another primary type (Req 6.1).
    const types = asserted.length === 1 ? ancestors(asserted[0]) : [...new Set(asserted.flatMap(ancestors))];
    byElement.set(iri, types);
    for (const type of types) used.add(type);
  }

  const options = new Map<string, InventoryTypeFacet>();
  const option = (iri: string, label: string): InventoryTypeFacet => {
    const entry = { iri, label, count: 0, children: [], otherParents: [] };
    options.set(iri, entry);
    return entry;
  };
  const sections: InventoryTypeFacetGroup[] = [];
  for (const group of editor.palette.elementGroups) {
    const types = group.elements.filter(type => used.has(type.iri) && !options.has(type.iri))
      .map(type => option(type.iri, type.label));
    if (types.length) sections.push({ label: group.category, types });
  }
  const ungrouped = new Map(rows.map(({ typeIri, typeLabel }) => [typeIri, typeLabel]));
  const fallback = [...ungrouped].filter(([iri]) => !options.has(iri)).map(([iri, label]) => option(iri, label));
  if (fallback.length) sections.push({ label: '', types: fallback });

  const groups = sections.map(({ label, types }) => {
    const roots: InventoryTypeFacet[] = [];
    for (const entry of types) {
      const moreGeneral = strictAncestors(entry.iri, ancestors);
      const parents = [...options.values()].filter(other => moreGeneral.has(other.iri));
      const [localParent] = closestParents(types.filter(other => moreGeneral.has(other.iri)), ancestors);
      if (localParent) localParent.children.push(entry);
      else roots.push(entry);
      // A separately authored taxonomy group still owns the subtype's checkbox (WD-15).
      entry.otherParents = closestParents(parents, ancestors).filter(other => other !== localParent).map(other => other.label);
    }
    return { label, types: roots };
  });
  return { revision: editor.dataRevision, byElement, used, facetIris: new Set(options.keys()), groups };
}

function indexFor(editor: EditableModel): InventoryTypes {
  const current = projections.get(editor);
  if (current?.revision === editor.dataRevision) return current;
  const next = buildInventoryTypes(editor);
  projections.set(editor, next);
  return next;
}

export function inventoryTypeMatcher(editor: EditableModel | undefined, types: readonly string[]): (row: ElementRow) => boolean {
  const selected = new Set(types);
  if (!selected.size) return () => true;
  const byElement = editor && indexFor(editor).byElement;
  return row => byElement?.get(row.iri)?.some(type => selected.has(type)) ?? selected.has(row.type);
}

/** Returns the types that at least one element of the model has, each with its more general types (Req 6.1). */
export function inventoryTypesInUse(editor: EditableModel): ReadonlySet<string> {
  return indexFor(editor).used;
}

export function inventoryTypeCounts(editor: EditableModel, rows: readonly ElementRow[]): Map<string, number> {
  const { byElement, facetIris } = indexFor(editor);
  const counts = new Map<string, number>();
  for (const { iri } of rows) {
    for (const type of byElement.get(iri) ?? []) {
      if (facetIris.has(type)) counts.set(type, (counts.get(type) ?? 0) + 1);
    }
  }
  return counts;
}

export function inventoryTypeFacets(editor: EditableModel, rows: readonly ElementRow[]): InventoryTypeFacetGroup[] {
  const counts = inventoryTypeCounts(editor, rows);
  const withCounts = (entry: InventoryTypeFacet): InventoryTypeFacet => ({
    ...entry, count: counts.get(entry.iri) ?? 0, children: entry.children.map(withCounts),
  });
  return indexFor(editor).groups.map(group => ({ ...group, types: group.types.map(withCounts) }));
}
