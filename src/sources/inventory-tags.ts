import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { IRI, nn, T } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { EditableModel } from '../model/editor-session';
import type { ElementRow } from './model-source';
import { authoredNamedFacetValues, authoredPropertyFamily, countNamedFacetValues, matchingNamedFacetElements } from './inventory-named-values';

const schemaNamespaces = [NAMESPACES.schema, 'http://schema.org/'];
const keywordPaths = schemaNamespaces.map(namespace => namespace + 'keywords');
const termSets = [NAMESPACES.skos + 'inScheme', ...schemaNamespaces.map(namespace => namespace + 'inDefinedTermSet')].map(nn);
const member = nn(NAMESPACES.skos + 'member');
const naming = [T.prefLabel, T.rdfsLabel, nn(IRI.dctermsTitle), ...schemaNamespaces.map(namespace => nn(namespace + 'name'))];

export interface InventoryTagGroup {
  readonly iri: string;
  readonly label: string;
  readonly tags: Array<{ iri: string; label: string; count: number }>;
}

interface TagProjection {
  readonly revision: number;
  readonly byElement: ReadonlyMap<string, ReadonlySet<string>>;
  readonly tags: Set<string>;
  readonly labels: Map<string, string>;
  readonly groups: Map<string, string[]>;
}

const projections = new WeakMap<EditableModel, TagProjection>();

function projectionFor(editor: EditableModel): TagProjection {
  const cached = projections.get(editor);
  if (cached?.revision === editor.dataRevision) return cached;
  const byElement = authoredNamedFacetValues(editor, keywordPaths);
  const tags = new Set<string>();
  for (const values of byElement.values()) for (const tag of values) tags.add(tag);
  const result = { revision: editor.dataRevision, byElement, tags, labels: new Map(), groups: new Map() };
  projections.set(editor, result);
  return result;
}

function labelFor(editor: EditableModel, projection: TagProjection, iri: string): string {
  const cached = projection.labels.get(iri);
  if (cached !== undefined) return cached;
  const label = readTagLabel(editor, iri, editor.locale);
  projection.labels.set(iri, label);
  return label;
}

function readTagLabel(editor: EditableModel, iri: string, language: string): string {
  const names = naming.flatMap(predicate => editor.store.getQuads(nn(iri), predicate).map(q => q.object));
  return selectLocalizedLiteral(names, language)?.value ?? editor.labelOf(iri, language);
}

function groupsFor(editor: EditableModel, projection: TagProjection, iri: string): string[] {
  const cached = projection.groups.get(iri);
  if (cached) return cached;
  const groups = readTagGroups(editor, iri);
  projection.groups.set(iri, groups);
  return groups;
}

function readTagGroups(editor: EditableModel, iri: string): string[] {
  const tag = nn(iri);
  const sets = termSets.flatMap(predicate => editor.store.getQuads(tag, predicate).map(q => q.object));
  const collections = editor.store.getQuads(null, member, tag).map(q => q.subject);
  return [...new Set([...sets, ...collections].filter(term => term.termType === 'NamedNode').map(term => term.value))];
}

export function tagPresentation(editor: EditableModel, iri: string, language: string) {
  return {
    label: readTagLabel(editor, iri, language),
    groups: readTagGroups(editor, iri).map(group => readTagLabel(editor, group, language)).sort(),
  };
}

export function inventoryTagPaths(editor: EditableModel): ReadonlySet<string> {
  return authoredPropertyFamily(editor, keywordPaths);
}

export function inventoryTagLabel(editor: EditableModel, iri: string): string {
  return labelFor(editor, projectionFor(editor), iri);
}

export function matchingTaggedElements(editor: EditableModel, tags: readonly string[]): ReadonlySet<string> {
  return matchingNamedFacetElements(projectionFor(editor).byElement, tags);
}

export function inventoryTagCounts(editor: EditableModel, rows: readonly ElementRow[]): Readonly<Record<string, number>> {
  const { byElement, tags } = projectionFor(editor);
  const counts = countNamedFacetValues(byElement, rows);
  return Object.fromEntries([...tags].map(iri => [iri, counts.get(iri) ?? 0]));
}

export function inventoryTagGroups(editor: EditableModel, rows: readonly ElementRow[], selected: readonly string[]): InventoryTagGroup[] {
  const projection = projectionFor(editor);
  const counts = countNamedFacetValues(projection.byElement, rows);
  const groups = new Map<string, InventoryTagGroup>();
  for (const iri of new Set([...projection.tags, ...selected])) {
    const memberships = groupsFor(editor, projection, iri);
    const tag = { iri, label: labelFor(editor, projection, iri), count: counts.get(iri) ?? 0 };
    for (const groupIri of memberships.length ? memberships : ['']) {
      const group = groups.get(groupIri) ?? { iri: groupIri, label: groupIri ? labelFor(editor, projection, groupIri) : '', tags: [] };
      group.tags.push(tag);
      groups.set(groupIri, group);
    }
  }
  const byLabel = (a: { label: string; iri: string }, b: { label: string; iri: string }) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri);
  for (const group of groups.values()) group.tags.sort(byLabel);
  return [...groups.values()].sort((a, b) => Number(!a.iri) - Number(!b.iri) || byLabel(a, b));
}
