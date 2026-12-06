import { replacePropertyValues } from '@linked.archi/kernel/model-manager/resource-edits.js';
import { typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { nn, T, triple } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { termOf, valueOf, type PropertyShape, type RdfValue } from '@linked.archi/kernel/property-shapes';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { authoredPropertyFamily } from '../sources/inventory-named-values';
import { inventoryTagLabel, inventoryTagPaths } from '../sources/inventory-tags';
import type { EditableModel } from './editor-session';
import { isContactAddress } from './contact-details';

export type InventoryBulkOperation = 'replace' | 'add-tag' | 'archive';

const archivePath = 'http://open-services.net/ns/core#archived';
export const archivedValue = { kind: 'literal', datatype: NAMESPACES.xsd + 'boolean', value: 'true' } as const;

export interface InventoryBulkTagField {
  readonly field: PropertyShape;
  readonly tags: readonly { readonly iri: string; readonly label: string }[];
}

export interface InventoryBulkPreview {
  readonly field: PropertyShape;
  readonly addedTag?: string;
  readonly changes: readonly {
    readonly iri: string;
    readonly label: string;
    readonly before: readonly RdfValue[];
    readonly after: readonly RdfValue[];
  }[];
}

// Shape identities and presentation can differ by class. The value editor must agree on the constraints it shows.
function editorSignature(field: PropertyShape): string {
  return JSON.stringify([
    field.datatype, field.classIri, field.minCount, field.maxCount,
    field.choices.map(({ kind, value, language, datatype }) => JSON.stringify([kind, value, language, datatype])).sort(),
    field.languages.map(language => language.toLowerCase()).sort(),
  ]);
}

export function inventoryBulkFields(
  model: EditableModel, iris: readonly string[],
  acceptsField: (field: PropertyShape, subject: string) => boolean = () => true, signatureFor = editorSignature,
): PropertyShape[] {
  const subjects = [...new Set(iris)];
  if (subjects.length < 2) return [];
  let common: Map<string, { field: PropertyShape; signature: string }> | undefined;
  for (const iri of subjects) {
    if (!model.canEditElement(iri)) return [];
    const fields = model.fields(iri).filter(field => field.shapes.length && !field.unsupported.length
      && field.maxCount !== 0 && acceptsField(field, iri));
    const byPath = new Map(fields.map(field => [field.path, { field, signature: signatureFor(field) }]));
    if (!common) common = byPath;
    else for (const [path, option] of common) {
      if (byPath.get(path)?.signature !== option.signature) common.delete(path);
    }
    if (!common.size) return [];
  }
  return [...(common?.values() ?? [])].map(({ field }) => field);
}

function shapeDeclarations(model: EditableModel, predicate: string) {
  return model.store.getQuads(null, nn(NAMESPACES.sh + predicate), null)
    .filter(({ graph }) => graph.termType !== 'DefaultGraph');
}

export function inventoryBulkTagFields(model: EditableModel, iris: readonly string[]): InventoryBulkTagField[] {
  const paths = inventoryTagPaths(model);
  const sh = NAMESPACES.sh;
  const declarations = (predicate: string) => shapeDeclarations(model, predicate);
  const namedKinds = new Set(['IRI', 'BlankNodeOrIRI', 'IRIOrLiteral'].map(kind => sh + kind));
  const blocked = new Set(declarations('datatype').map(({ subject }) => subject.value));
  for (const { subject, object } of declarations('nodeKind')) {
    if (object.termType !== 'NamedNode' || !namedKinds.has(object.value)) blocked.add(subject.value);
  }
  const classConstraints = new Set(declarations('class').map(({ subject }) => subject.value));
  const fields = inventoryBulkFields(model, iris, field => paths.has(field.path) && !field.languages.length
    && (!!field.classIri || !!field.choices.length)
    // The flat editor descriptor can omit conflicting conjunctive class constraints.
    && field.shapes.every(shape => !blocked.has(shape) && (field.classIri || !classConstraints.has(shape))));
  const classes = new Map(fields.flatMap(({ classIri }) => classIri ? [[classIri, new Set<string>()] as const] : []));
  if (classes.size) {
    const ancestors = typeClosure(model.store);
    // Tag vocabularies can be supplied by an ontology or taxonomy without any existing model assertion (WD-35).
    for (const { subject, object } of model.store.getQuads(null, T.rdfType, null)) {
      if (subject.termType !== 'NamedNode' || object.termType !== 'NamedNode') continue;
      for (const type of ancestors(object.value)) classes.get(type)?.add(subject.value);
    }
  }
  return fields.flatMap(field => {
    const members = field.classIri ? classes.get(field.classIri) : undefined;
    const choices = field.choices.length
      ? field.choices.filter(value => value.kind === 'iri' && (!members || members.has(value.value))).map(value => value.value)
      : members ?? [];
    const tags = [...new Set(choices)].map(iri => ({ iri, label: inventoryTagLabel(model, iri) }))
      .sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri));
    return tags.length ? [{ field, tags }] : [];
  });
}

export function inventoryBulkArchiveFields(model: EditableModel, iris: readonly string[]): PropertyShape[] {
  const paths = authoredPropertyFamily(model, [archivePath]);
  const sh = NAMESPACES.sh;
  const literalKinds = new Set(['Literal', 'BlankNodeOrLiteral', 'IRIOrLiteral'].map(kind => sh + kind));
  const term = termOf(archivedValue);
  // Archive has a fixed literal. Defer fields with relational or unsupported value constraints to their form.
  const unsupported = [
    'class', 'and', 'or', 'xone', 'not', 'node', 'qualifiedValueShape', 'sparql', 'js',
    'equals', 'disjoint', 'lessThan', 'lessThanOrEquals', 'pattern', 'minLength', 'maxLength',
    'minInclusive', 'minExclusive', 'maxInclusive', 'maxExclusive',
  ];
  const blocked = new Set(unsupported.flatMap(predicate => shapeDeclarations(model, predicate).map(({ subject }) => subject.value)));
  for (const { subject, object } of shapeDeclarations(model, 'datatype')) {
    if (object.termType !== 'NamedNode' || object.value !== archivedValue.datatype) blocked.add(subject.value);
  }
  for (const { subject, object } of shapeDeclarations(model, 'nodeKind')) {
    if (object.termType !== 'NamedNode' || !literalKinds.has(object.value)) blocked.add(subject.value);
  }
  for (const { subject, object } of shapeDeclarations(model, 'hasValue')) {
    if (!object.equals(term)) blocked.add(subject.value);
  }
  const allowsTrue = (field: PropertyShape) => !field.unsupported.length
    && field.minCount <= 1 && (field.maxCount === undefined || field.maxCount >= 1) && !field.languages.length
    && field.shapes.every(shape => !blocked.has(shape))
    && (!field.choices.length || field.choices.some(choice => termOf(choice).equals(term)));
  return inventoryBulkFields(model, iris, (field, subject) => {
    if (!paths.has(field.path) || field.datatype !== archivedValue.datatype || field.maxCount !== 1 || !allowsTrue(field)) return false;
    // A secondary asserted class can constrain the same predicate as the element's displayed class (WD-36).
    return model.propertyTerms(subject, T.rdfType.value).every(type => type.termType !== 'NamedNode'
      || model.inventoryFields(type.value).filter(candidate => candidate.path === field.path).every(allowsTrue));
  }, () => '');
}

function assertValue(model: EditableModel, field: PropertyShape, value: RdfValue) {
  if (isContactAddress(value.value)) throw new Error('Contact details are read-only.');
  const term = termOf(value);
  if (field.datatype && (term.termType !== 'Literal' || term.datatype.value !== field.datatype)) {
    throw new Error('Use the datatype declared for this property.');
  }
  if (field.classIri && (term.termType !== 'NamedNode' || !model.classReferences(field.classIri).some(item => item.iri === term.value))) {
    throw new Error('Choose a resource of the class declared for this property.');
  }
  if (field.choices.length && !field.choices.some(choice => termOf(choice).equals(term))) {
    throw new Error('Choose one of the values declared for this property.');
  }
  if (field.languages.length) {
    const tag = (term.termType === 'Literal' ? term.language : '').toLowerCase();
    const matches = field.languages.some(range => {
      const language = range.toLowerCase();
      return language === '*' || tag === language || tag.startsWith(`${language}-`);
    });
    if (!tag || !matches) throw new Error('Use a language declared for this property.');
  }
  return term;
}

export function previewInventoryBulkEdit(
  model: EditableModel, iris: readonly string[], path: string, value: RdfValue, operation: InventoryBulkOperation = 'replace',
): InventoryBulkPreview {
  const tagField = operation === 'add-tag' ? inventoryBulkTagFields(model, iris).find(option => option.field.path === path) : undefined;
  const field = operation === 'add-tag' ? tagField?.field
    : (operation === 'archive' ? inventoryBulkArchiveFields(model, iris) : inventoryBulkFields(model, iris))
      .find(candidate => candidate.path === path);
  if (!field) throw new Error('Choose a property supported by every selected row.');
  if (tagField && (value.kind !== 'iri' || !tagField.tags.some(tag => tag.iri === value.value))) {
    throw new Error('Choose a named tag declared for this property.');
  }
  const proposed = operation === 'archive' ? archivedValue : value;
  const proposal = triple(nn(model.iri), nn(path), tagField ? termOf(proposed) : assertValue(model, field, proposed));
  const store = model.store.inner;
  store.check?.([proposal]);
  const term = store.canonical?.([proposal])[0].object ?? proposal.object;
  const language = term.termType === 'Literal' ? term.language.toLowerCase() : '';
  const changes: InventoryBulkPreview['changes'][number][] = [];
  for (const iri of new Set(iris)) {
    const before = model.values(iri, path);
    const alreadyPresent = before.some(existing => termOf(existing).equals(term));
    if (tagField && alreadyPresent) continue;
    const retained = tagField ? before : language ? before.filter(existing => existing.language?.toLowerCase() !== language) : [];
    const after = [...retained, valueOf(term)];
    if (after.length < field.minCount || (field.maxCount !== undefined && after.length > field.maxCount)) {
      throw new Error(`The resulting value count is outside the allowed range for ${model.labelOf(iri)}.`);
    }
    if (before.length === after.length && alreadyPresent) continue;
    changes.push({ iri, label: model.labelOf(iri), before, after });
  }
  return Object.freeze({ field, changes, ...(tagField ? { addedTag: term.value } : {}) });
}

export function applyInventoryBulkEdit(
  model: EditableModel, preview: InventoryBulkPreview, operation: InventoryBulkOperation = 'replace',
): void {
  if (!preview.changes.length) return;
  const { field, changes, addedTag } = preview;
  if (addedTag !== undefined) {
    // Record only the new assertions and their provenance (WD-35).
    const assertions = changes.map(({ iri }) => triple(nn(iri), nn(field.path), nn(addedTag)));
    model.edit(`Add tag to ${field.label}`, () => model.store.addQuads(assertions));
    return;
  }
  const replacements = changes.map(({ iri, after }) => ({ iri, terms: after.map(termOf) }));
  // The outer edit records the kernel's provenance writes as part of the same undo step.
  const label = operation === 'archive' ? 'Archive selected elements' : `Bulk edit ${field.label}`;
  model.edit(label, () => model.store.batch(() => {
    for (const { iri, terms } of replacements) replacePropertyValues(model.store, iri, field.path, terms);
  }));
}
