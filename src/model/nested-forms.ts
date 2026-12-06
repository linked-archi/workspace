import { collectNestedResourceQuads, createNestedResource, isNestedResourceProperty, nestedResourceAccess, removeNestedResource,
  replaceNestedResourceValues, type NestedResourceLink } from '@linked.archi/kernel/model-manager/nested-resources.js';
import { propertyShapesForNodeShapes, termOf, type PropertyShape, type RdfValue } from '@linked.archi/kernel/property-shapes';
import type { EditableModel } from './editor-session';
import { contactPaths, isContactAddress, isContactField } from './contact-details';

export type NestedTrail = readonly NestedResourceLink[];

interface Scope {
  iri: string;
  fields: PropertyShape[];
  editable: boolean;
}

function descriptor(model: EditableModel, field: PropertyShape) {
  if (!field.nodeShapes?.length || field.unsupported.some(feature => feature !== 'node')
    || field.datatype || field.choices.length || !isNestedResourceProperty(model.store, field.path)) return undefined;
  const node = propertyShapesForNodeShapes(model.store, field.nodeShapes, model.locale);
  if (node.unsupported.length) return undefined;
  const contacts = contactPaths(model);
  return { fields: node.fields.filter(child => isNestedResourceProperty(model.store, child.path) && !contacts.has(child.path)
      && !child.choices.some(value => isContactAddress(value.value))),
    classIris: [...new Set([...(field.classIri ? [field.classIri] : []), ...node.classIris])] };
}

function preserveStructuredTerms(model: EditableModel, iri: string, fields: PropertyShape[]): PropertyShape[] {
  return fields.filter(field => !isContactField(model, iri, field.path))
    .map(field => model.propertyTerms(iri, field.path).some(term => term.termType !== 'NamedNode' && term.termType !== 'Literal')
    ? { ...field, unsupported: [...field.unsupported, 'term'] } : field);
}

function removablePaths(fields: PropertyShape[]): string[] {
  return fields.filter(field => !field.unsupported.length && !field.nodeShapes?.length).map(field => field.path);
}

function resolve(model: EditableModel, root: string, trail: NestedTrail): Scope | undefined {
  let scope: Scope = { iri: root, fields: model.fields(root), editable: model.canEditElement(root) };
  const visited = new Set([root]);
  for (const link of trail) {
    if (link.parentIri !== scope.iri || visited.has(link.childIri)) return undefined;
    const field = scope.fields.find(property => property.path === link.path);
    const node = field && descriptor(model, field);
    const access = nestedResourceAccess(model.store, link);
    if (!node || access === 'missing') return undefined;
    scope = { iri: link.childIri, fields: preserveStructuredTerms(model, link.childIri, node.fields),
      editable: scope.editable && access === 'owned' };
    visited.add(link.childIri);
  }
  return scope;
}

function selectedField(model: EditableModel, root: string, trail: NestedTrail, path: string) {
  const scope = resolve(model, root, trail);
  const field = scope?.fields.find(property => property.path === path);
  return scope && field ? { scope, field } : undefined;
}

export function nestedField(model: EditableModel, root: string, trail: NestedTrail, path: string, showContactDetails = true) {
  const selection = selectedField(model, root, trail, path);
  if (!selection) return undefined;
  const { scope, field } = selection;
  const node = descriptor(model, field);
  const values = model.values(scope.iri, path);
  if (!node || values.some(value => value.kind !== 'iri')) {
    return { records: [], canAdd: false, unsupported: true, statements: model.propertyStatements(scope.iri, path, showContactDetails) };
  }
  const records = values.map(value => {
    const link = { parentIri: scope.iri, path, childIri: value.value };
    const childTrail = [...trail, link];
    const access = nestedResourceAccess(model.store, link);
    const cyclic = link.childIri === root || trail.some(ancestor => ancestor.childIri === link.childIri);
    const editable = scope.editable && access === 'owned' && !cyclic;
    const fields = preserveStructuredTerms(model, link.childIri, node.fields);
    const removal = scope.editable && access !== 'missing'
      ? (collectNestedResourceQuads(model.store, link, { paths: removablePaths(fields), classIris: node.classIris }).length > 1
        ? 'remove' : 'unlink')
      : undefined;
    return { iri: link.childIri, trail: childTrail, editable, removal, fields: editable ? fields : [],
      rdf: editable ? '' : model.elementRdf(link.childIri, showContactDetails) };
  });
  return { records, canAdd: scope.editable && (field.maxCount === undefined || values.length < field.maxCount),
    unsupported: false, statements: [] };
}

export function addNestedResource(model: EditableModel, root: string, trail: NestedTrail, path: string): void {
  const selection = selectedField(model, root, trail, path);
  const node = selection && descriptor(model, selection.field);
  if (!selection?.scope.editable || !node) throw new Error('This property has no supported nested editor.');
  const { scope, field } = selection;
  const values = model.values(scope.iri, path);
  if (values.some(value => value.kind !== 'iri') || (field.maxCount !== undefined && values.length >= field.maxCount)) {
    throw new Error('This property cannot accept another resource.');
  }
  model.edit(`Add ${field.label}`, () => createNestedResource(model.store, scope.iri, path, node.classIris));
}

export function removeNestedValue(model: EditableModel, root: string, trail: NestedTrail, path: string, iri: string): void {
  const selection = selectedField(model, root, trail, path);
  const node = selection && descriptor(model, selection.field);
  if (!selection?.scope.editable || !node) throw new Error('This property has no supported nested editor.');
  const fields = preserveStructuredTerms(model, iri, node.fields);
  model.edit(`Remove ${selection.field.label}`, () =>
    removeNestedResource(model.store, { parentIri: selection.scope.iri, path, childIri: iri },
      { paths: removablePaths(fields), classIris: node.classIris }));
}

export function setNestedValues(model: EditableModel, root: string, trail: NestedTrail, path: string, values: RdfValue[]): void {
  if (contactPaths(model).has(path) || values.some(value => isContactAddress(value.value))) {
    throw new Error('Contact details are read-only.');
  }
  const selection = selectedField(model, root, trail, path);
  const link = trail.at(-1);
  if (!link || !selection?.scope.editable || selection.field.nodeShapes?.length || selection.field.unsupported.length) {
    throw new Error('This property has no supported editor.');
  }
  const { field } = selection;
  if (field.maxCount !== undefined && values.length > field.maxCount) throw new Error(`At most ${field.maxCount} value(s) allowed.`);
  model.edit(`Edit ${field.label}`, () => replaceNestedResourceValues(model.store, link, path, values.map(termOf)));
}
