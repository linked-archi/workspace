import type { ConceptSummary } from '@linked.archi/kernel/model-manager/model-queries.js';
import { derivationDetails } from '@linked.archi/kernel/model-manager/derivations.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { EditableModel } from '../model/editor-session';
import { authoredPropertyFamily } from './inventory-named-values';

export function readElementRelations(model: EditableModel, iri: string) {
  const groups = new Map<string, RelationGroup>();
  const relations = model.relationships.getRelationshipsOf(iri);
  for (const relation of relations) {
    const outgoing = relation.sourceIri === iri;
    const other = outgoing ? relation.targetIri : relation.sourceIri;
    const key = `${outgoing}:${relation.classIri}`;
    const group = groups.get(key) ?? { key, type: model.labelOf(relation.classIri), outgoing, rows: [] };
    const type = model.typeOf(other);
    group.rows.push({
      iri: relation.iri, other, type, typeLabel: type && model.labelOf(type), label: model.labelOf(other),
      ownLabel: relation.label ? model.labelOf(relation.iri) : undefined,
      derivation: derivationDetails(model.store, relation.iri),
    });
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Number(b.outgoing) - Number(a.outgoing) || a.type.localeCompare(b.type));
}

export interface RelationGroup {
  key: string;
  type: string;
  outgoing: boolean;
  rows: {
    iri: string; other: string; type: string; typeLabel: string; label: string; ownLabel?: string;
    derivation?: ReturnType<typeof derivationDetails>;
  }[];
}

/** Get the type pairs once, then project them to existing and new targets (Req 8.2). */
export function readRelationChoices(model: EditableModel, source: string) {
  const choices = new Map<string, { iri: string; label: string; rank: number; types: Set<string> }>();
  const elements = model.contents().elements.filter(element => model.canEditElement(element.iri));
  const types = model.types();
  const sourceType = model.typeOf(source);
  for (const type of new Set([...types.map(type => type.iri), ...elements.map(element => element.typeIri)])) {
    model.relationships.getValidRelationships(sourceType, type).forEach((relation, rank) => {
      const choice = choices.get(relation.iri) ?? { iri: relation.iri, label: model.labelOf(relation.iri), rank, types: new Set() };
      choice.rank = Math.min(choice.rank, rank);
      choice.types.add(type);
      choices.set(choice.iri, choice);
    });
  }
  const existing = new Map<string, Set<string>>();
  for (const relation of model.relationships.getRelationshipsOf(source)) {
    if (relation.sourceIri !== source || derivationDetails(model.store, relation.iri)) continue;
    const targets = existing.get(relation.classIri) ?? new Set();
    targets.add(relation.targetIri);
    existing.set(relation.classIri, targets);
  }
  return {
    relations: [...choices.values()].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label)),
    elements, types, existing,
  };
}

interface HierarchyLink { iri: string; type: string; parent: string; child: string; parentAtSource: boolean }

export function readHierarchyLinks(model: EditableModel): HierarchyLink[] {
  const parts = authoredPropertyFamily(model, [NAMESPACES.arch + 'hasPart']);
  const wholes = authoredPropertyFamily(model, [NAMESPACES.arch + 'partOf']);
  const directions = new Map<string, boolean>();
  // Part predicates and single-ended nesting in the resolved notation both declare a direction.
  for (const type of model.palette.relationshipTypes) {
    const ends = type.relationshipStyle?.nestedEnds;
    if (type.unqualifiedPredicateIri && parts.has(type.unqualifiedPredicateIri)) directions.set(type.iri, true);
    else if (type.unqualifiedPredicateIri && wholes.has(type.unqualifiedPredicateIri)) directions.set(type.iri, false);
    else if (ends?.length === 1) directions.set(type.iri, ends[0] === 'target');
  }
  const { elements, relationships } = model.contents();
  const elementIris = new Set(elements.map(element => element.iri));
  return relationships.flatMap(relation => {
    const parentAtSource = directions.get(relation.typeIri);
    const { sourceIri: source, targetIri: target } = relation;
    if (parentAtSource === undefined || relation.derivation || !source || !target
      || !elementIris.has(source) || !elementIris.has(target)) return [];
    return [{ iri: relation.iri, type: relation.typeIri, parent: parentAtSource ? source : target,
      child: parentAtSource ? target : source, parentAtSource }];
  });
}

export interface HierarchyBranch extends ConceptSummary { children: HierarchyBranch[] }

function childrenByParent(links: readonly HierarchyLink[]): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const { parent, child } of links) {
    const siblings = children.get(parent) ?? [];
    siblings.push(child);
    children.set(parent, siblings);
  }
  return children;
}

export function readElementHierarchy(model: EditableModel, root: string) {
  const links = readHierarchyLinks(model);
  const nodes = new Map(model.contents().elements.map(element => [element.iri, element]));
  const parents = links.filter(link => link.child === root).map(link => ({
    ...link, label: nodes.get(link.parent)!.label, typeLabel: model.labelOf(link.type),
  }));
  const children = childrenByParent(links);
  const tree: HierarchyBranch[] = [];
  const seen = new Set([root]);
  const queue = [{ iri: root, children: tree }];
  for (const branch of queue) {
    for (const next of children.get(branch.iri) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      const node = { ...nodes.get(next)!, children: [] };
      branch.children.push(node);
      queue.push(node);
    }
    branch.children.sort((a, b) => a.label.localeCompare(b.label));
  }
  return { parents, children: tree };
}

export function readReparentOptions(model: EditableModel, iri: string) {
  if (!model.canRemoveRelationship(iri)) return;
  const links = readHierarchyLinks(model);
  const relation = links.find(link => link.iri === iri);
  if (!relation) return;
  const children = childrenByParent(links);
  const descendants = new Set([relation.child]);
  for (const node of descendants) for (const child of children.get(node) ?? []) descendants.add(child);
  const currentParents = new Set(links.filter(link => link.child === relation.child && link.type === relation.type).map(link => link.parent));
  const typeChoices = new Map<string, boolean>();
  const candidates = model.contents().elements.filter(element => {
    if (descendants.has(element.iri) || currentParents.has(element.iri) || !model.canEditElement(element.iri)) return false;
    let allowed = typeChoices.get(element.typeIri);
    if (allowed === undefined) {
      const ends = relation.parentAtSource ? [element.iri, relation.child] : [relation.child, element.iri];
      allowed = model.permitted(ends[0], ends[1]).some(type => type.iri === relation.type);
      typeChoices.set(element.typeIri, allowed);
    }
    return allowed;
  });
  return { relation, candidates };
}
