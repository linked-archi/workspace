import { labelOf, modelNameOf, typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import { propertyShapesForNodeShapes, type PropertyShape } from '@linked.archi/kernel/property-shapes';
import { contactPaths, isContactAddress, isContactField, schemaNamespaces } from '../model/contact-details';
import type { EditableModel } from '../model/editor-session';
import { applicableNamedFields, authoredPropertyFamily } from './inventory-named-values';

const subscriptionClasses = new Set(schemaNamespaces.map(namespace => namespace + 'SubscribeAction'));
const personPaths = schemaNamespaces.map(namespace => namespace + 'agent');
const namePaths = [...schemaNamespaces.map(namespace => namespace + 'name'), 'http://xmlns.com/foaf/0.1/name'];
const typePath = NAMESPACES.dcterms + 'type';
const rolePaths = schemaNamespaces.map(namespace => namespace + 'roleName');

export interface ElementSubscription {
  key: string;
  subscriber?: string;
  types: string[];
  roles: string[];
  contacts: string[];
}

function values(editor: EditableModel, iri: string, paths: readonly string[]): string[] {
  return paths.flatMap(path => editor.propertyTerms(iri, path))
    .filter(term => term.termType === 'Literal' || term.termType === 'NamedNode').map(term => term.value);
}

function namedValues(editor: EditableModel, iri: string, fields: readonly PropertyShape[]): string[] {
  return [...new Set(fields.flatMap(({ path }) => editor.propertyTerms(iri, path))
    .filter(term => term.termType === 'NamedNode').map(term => term.value))];
}

function subscriberName(editor: EditableModel, person: string): string | undefined {
  const labels = namePaths.flatMap(path => editor.propertyTerms(person, path));
  const authored = modelNameOf(editor.store, person, editor.locale) ?? selectLocalizedLiteral(labels, editor.locale)?.value;
  if (authored && !isContactAddress(authored)) return authored;
  if (!authored && !isContactAddress(person)) {
    const label = labelOf(editor.store, person, editor.locale);
    if (!isContactAddress(label)) return label;
  }
}

export function readElementSubscriptions(editor: EditableModel, iri: string, type: string, showContactDetails: boolean): ElementSubscription[] | undefined {
  const fields = editor.inventoryFields(type);
  const people = authoredPropertyFamily(editor, personPaths);
  const types = authoredPropertyFamily(editor, [typePath]);
  const roles = authoredPropertyFamily(editor, rolePaths);
  const contacts = contactPaths(editor);
  const ancestors = typeClosure(editor.store);
  const records = fields.flatMap(field => {
    if (field.maxCount === 0 || field.unsupported.length || !field.nodeShapes?.length) return [];
    const shape = propertyShapesForNodeShapes(editor.store, field.nodeShapes, editor.locale);
    if (shape.unsupported.length) return [];
    const classes = field.classIri ? [...shape.classIris, field.classIri] : shape.classIris;
    if (!classes.some(classIri => ancestors(classIri).some(parent => subscriptionClasses.has(parent)))) return [];
    const agents = applicableNamedFields(shape.fields, people);
    if (!agents.length) return [];
    return [{
      field,
      agents,
      types: applicableNamedFields(shape.fields, types),
      roles: applicableNamedFields(shape.fields, roles),
      contacts: applicableNamedFields(shape.fields, contacts),
    }];
  });
  if (!records.length) return;
  const rows = new Map<string, ElementSubscription>();
  for (const record of records) for (const item of namedValues(editor, iri, [record.field])) {
    const agents = namedValues(editor, item, record.agents);
    const typeLabels = namedValues(editor, item, record.types).filter(value => !isContactAddress(value))
      .map(value => editor.labelOf(value)).filter(label => !isContactAddress(label));
    const roleLabels = record.roles.filter(role => !isContactField(editor, item, role.path))
      .map(role => editor.inventoryValue(item, role.path)).filter(label => !!label && !isContactAddress(label));
    const recordContacts = showContactDetails ? values(editor, item, record.contacts.map(field => field.path)) : [];
    for (const person of agents.length ? agents : ['']) {
      const key = item + '\n' + person;
      const row = rows.get(key) ?? { key, subscriber: person ? subscriberName(editor, person) : undefined, types: [], roles: [], contacts: [] };
      row.types = [...new Set([...row.types, ...typeLabels])];
      row.roles = [...new Set([...row.roles, ...roleLabels])];
      if (showContactDetails) {
        const personContacts = person ? values(editor, person, [...contacts]) : [];
        const details = [...recordContacts, ...personContacts, ...(isContactAddress(person) ? [person] : [])]
          .map(value => value.replace(/^(?:mailto|tel):/i, '').trim()).filter(Boolean);
        row.contacts = [...new Set([...row.contacts, ...details])];
      }
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => (a.subscriber ?? '').localeCompare(b.subscriber ?? '') || a.key.localeCompare(b.key));
}
