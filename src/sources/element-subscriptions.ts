import { labelOf, modelNameOf, typeClosure, type TypeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { nn, T } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import { propertyShapesForNodeShapes, type PropertyShape } from '@linked.archi/kernel/property-shapes';
import {
  addressPaths, contactPaths, emailAddress, isContactAddress, isContactField, mentionsContactAddress, schemaNamespaces,
} from '../model/contact-details';
import type { EditableModel } from '../model/editor-session';
import { applicableNamedFields, authoredPropertyFamily } from './inventory-named-values';
import type { SourceIdentity } from './model-source';

const subscriptionClasses = new Set(schemaNamespaces.map(namespace => namespace + 'SubscribeAction'));
const personPaths = schemaNamespaces.map(namespace => namespace + 'agent');
const namePaths = [...schemaNamespaces.map(namespace => namespace + 'name'), 'http://xmlns.com/foaf/0.1/name'];
const typePath = NAMESPACES.dcterms + 'type';
const rolePaths = schemaNamespaces.map(namespace => namespace + 'roleName');
const shapeClass = nn(NAMESPACES.sh + 'class');

export interface ElementSubscription {
  key: string;
  subscriber?: string;
  types: string[];
  roles: string[];
  contacts: string[];
}

/** A fact sheet that the signed-in account subscribes to, as Home lists it (Req 5.1). */
export interface AccountSubscription {
  iri: string;
  /** The fact sheet's name. */
  label: string;
  /** The name of the fact sheet's type. */
  typeLabel: string;
  /**
   * The labels of the subscription types and roles of the account's subscriptions to the fact sheet. A label that
   * contains an address is left out.
   */
  details: string[];
}

/** The signed-in account's subscriptions in the open model (Req 5.1, WD-89). */
export interface AccountSubscriptions {
  /** How the account was found: by the resource the source names, or among the subscribers by its address. */
  found: 'resource' | 'address';
  /**
   * True when more than one subscriber has the account's address, not counting a subscriber given by the address
   * alone. No fact sheet is listed then.
   */
  ambiguous: boolean;
  /** The fact sheets, sorted by name. */
  subscriptions: AccountSubscription[];
}

/** The property families by which the fields of a subscription record are recognized, and the model's class closure. */
interface SubscriptionVocabulary {
  people: ReadonlySet<string>;
  types: ReadonlySet<string>;
  roles: ReadonlySet<string>;
  contacts: ReadonlySet<string>;
  ancestors: TypeClosure;
}

/** A field of a fact sheet's form whose values are subscription records, with the fields of a record that are read. */
interface SubscriptionField {
  field: PropertyShape;
  agents: PropertyShape[];
  types: PropertyShape[];
  roles: PropertyShape[];
  contacts: PropertyShape[];
}

function subscriptionVocabulary(editor: EditableModel): SubscriptionVocabulary {
  return {
    people: authoredPropertyFamily(editor, personPaths),
    types: authoredPropertyFamily(editor, [typePath]),
    roles: authoredPropertyFamily(editor, rolePaths),
    contacts: contactPaths(editor),
    ancestors: typeClosure(editor.store),
  };
}

/**
 * Returns the fields of a type's form that hold subscription records (WD-42): a field whose class, or the class that
 * its node shape describes, is Schema.org `SubscribeAction` or a subclass of it, and whose node shape has a field for
 * the subscriber.
 */
function subscriptionFields(editor: EditableModel, type: string, vocabulary: SubscriptionVocabulary): SubscriptionField[] {
  return editor.inventoryFields(type).flatMap(field => {
    if (field.maxCount === 0 || field.unsupported.length || !field.nodeShapes?.length) return [];
    const shape = propertyShapesForNodeShapes(editor.store, field.nodeShapes, editor.locale);
    if (shape.unsupported.length) return [];
    const classes = field.classIri ? [...shape.classIris, field.classIri] : shape.classIris;
    if (!classes.some(classIri => vocabulary.ancestors(classIri).some(parent => subscriptionClasses.has(parent)))) return [];
    const agents = applicableNamedFields(shape.fields, vocabulary.people);
    if (!agents.length) return [];
    return [{
      field,
      agents,
      types: applicableNamedFields(shape.fields, vocabulary.types),
      roles: applicableNamedFields(shape.fields, vocabulary.roles),
      contacts: applicableNamedFields(shape.fields, vocabulary.contacts),
    }];
  });
}

function values(editor: EditableModel, iri: string, paths: readonly string[]): string[] {
  return paths.flatMap(path => editor.propertyTerms(iri, path))
    .filter(term => term.termType === 'Literal' || term.termType === 'NamedNode').map(term => term.value);
}

function namedValues(editor: EditableModel, iri: string, fields: readonly PropertyShape[]): string[] {
  return [...new Set(fields.flatMap(({ path }) => editor.propertyTerms(iri, path))
    .filter(term => term.termType === 'NamedNode').map(term => term.value))];
}

/** Returns the labels of a subscription record's types, leaving out any that is a contact address. */
function typeLabels(editor: EditableModel, item: string, record: SubscriptionField): string[] {
  return namedValues(editor, item, record.types).filter(value => !isContactAddress(value))
    .map(value => editor.labelOf(value)).filter(label => !isContactAddress(label));
}

/**
 * Returns the labels of a subscription record's roles, one list for each role field that has any. A contact field is
 * left out, and so is each value whose label is a contact address, also when the field has other values.
 */
function roleLabels(editor: EditableModel, item: string, record: SubscriptionField): string[][] {
  return record.roles.filter(role => !isContactField(editor, item, role.path))
    .map(role => editor.inventoryLabels(item, role.path).filter(label => !!label && !isContactAddress(label)))
    .filter(labels => labels.length > 0);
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
  const vocabulary = subscriptionVocabulary(editor);
  const records = subscriptionFields(editor, type, vocabulary);
  if (!records.length) return;
  const rows = new Map<string, ElementSubscription>();
  for (const record of records) for (const item of namedValues(editor, iri, [record.field])) {
    const agents = namedValues(editor, item, record.agents);
    const recordTypes = typeLabels(editor, item, record);
    const recordRoles = roleLabels(editor, item, record).map(labels => labels.join(' · '));
    const recordContacts = showContactDetails ? values(editor, item, record.contacts.map(field => field.path)) : [];
    for (const person of agents.length ? agents : ['']) {
      const key = item + '\n' + person;
      const row = rows.get(key) ?? { key, subscriber: person ? subscriberName(editor, person) : undefined, types: [], roles: [], contacts: [] };
      row.types = [...new Set([...row.types, ...recordTypes])];
      row.roles = [...new Set([...row.roles, ...recordRoles])];
      if (showContactDetails) {
        const personContacts = person ? values(editor, person, [...vocabulary.contacts]) : [];
        const details = [...recordContacts, ...personContacts, ...(isContactAddress(person) ? [person] : [])]
          .map(value => value.replace(/^(?:mailto|tel):/i, '').trim()).filter(Boolean);
        row.contacts = [...new Set([...row.contacts, ...details])];
      }
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => (a.subscriber ?? '').localeCompare(b.subscriber ?? '') || a.key.localeCompare(b.key));
}

/**
 * Returns the subscribers that are the account with e-mail address `address` (WD-89). A subscriber is the account
 * when one of its e-mail addresses is that address, or when it is given by that address alone, as a `mailto:` IRI.
 * Returns `'ambiguous'` when two or more subscribers that are not given by an address alone have it, because Home
 * cannot then tell which one is the account.
 */
function subscribersWithAddress(editor: EditableModel, subscribers: ReadonlySet<string>, address: string): ReadonlySet<string> | 'ambiguous' {
  const paths = [...addressPaths(editor)];
  const matching = [...subscribers].filter(subscriber => {
    const own = emailAddress(subscriber);
    return own ? own === address : values(editor, subscriber, paths).some(value => emailAddress(value) === address);
  });
  return matching.filter(subscriber => !emailAddress(subscriber)).length > 1 ? 'ambiguous' : new Set(matching);
}

/**
 * Returns how the account is found in the model: by the resource that the source names, or else by the account's
 * e-mail address. A source that gives no address can give one as the account's name, as the platform source did before
 * it knew people's names. Returns `undefined` when the source gives none of these.
 */
function accountKey(identity: SourceIdentity | undefined): { resource: string } | { address: string } | undefined {
  if (identity?.iri) return { resource: identity.iri };
  const given = identity?.address ?? identity?.name;
  const address = given ? emailAddress(given) : undefined;
  return address ? { address } : undefined;
}

/**
 * Returns true when a shape in the model gives Schema.org `SubscribeAction`, or a subclass of it, as the class of a
 * property's values (`sh:class`). Every field of subscription records has such a statement, in its own shape or in
 * its node shape. Without one, the forms of the model's types are not read, because reading them all after a change
 * takes tens of milliseconds. The classes are looked up one at a time, from `SubscribeAction` down through its
 * subclasses, because a metamodel's shapes hold thousands of other `sh:class` statements, and reading them all takes
 * about as long as reading the forms.
 */
function declaresSubscriptions(editor: EditableModel): boolean {
  const classes = [...subscriptionClasses];
  const seen = new Set(classes);
  for (let current = classes.pop(); current !== undefined; current = classes.pop()) {
    if (editor.store.getQuads(null, shapeClass, nn(current)).length) return true;
    for (const { subject } of editor.store.getQuads(null, T.subClassOf, nn(current))) {
      if (subject.termType === 'NamedNode' && !seen.has(subject.value)) {
        seen.add(subject.value);
        classes.push(subject.value);
      }
    }
  }
  return false;
}

/**
 * Returns the labels of a subscription record's types and roles as Home shows them. Home shows no address, whatever
 * the host's privacy setting says, so a label that contains an address is left out too (Req 5.1).
 */
function homeDetails(editor: EditableModel, item: string, record: SubscriptionField): string[] {
  return [...typeLabels(editor, item, record), ...roleLabels(editor, item, record).flat()]
    .filter(label => !mentionsContactAddress(label));
}

/**
 * Returns the fact sheets that the signed-in account subscribes to (Req 5.1, WD-89). The account is the resource
 * that the source names as `identity.iri`. Otherwise it is found among the model's subscribers by the e-mail address
 * that the source gives for the account, as the platform's source does. Only subscribers are compared, so a
 * contact elsewhere in the model never makes a resource the account. No subscriber's address is returned, and
 * neither is a subscription type or role whose label contains an address.
 *
 * Returns `undefined` when the source names no resource and gives no address, or when the form of no fact sheet's
 * type in the model has a subscription field.
 */
export function readAccountSubscriptions(editor: EditableModel, identity: SourceIdentity | undefined): AccountSubscriptions | undefined {
  const key = accountKey(identity);
  if (!key) return;
  if (!declaresSubscriptions(editor)) return;
  const vocabulary = subscriptionVocabulary(editor);
  const fieldsByType = new Map<string, SubscriptionField[]>();
  const records: { element: { iri: string; label: string; typeLabel: string }; item: string; field: SubscriptionField;
    agents: string[] }[] = [];
  // A resource whose type the metamodel does not classify has a fact sheet too, and the fact sheet shows its
  // subscriptions, so Home lists them as well.
  const { elements, unclassified } = editor.contents();
  for (const element of [...elements, ...unclassified]) {
    let fields = fieldsByType.get(element.typeIri);
    if (!fields) fieldsByType.set(element.typeIri, fields = subscriptionFields(editor, element.typeIri, vocabulary));
    for (const field of fields) for (const item of namedValues(editor, element.iri, [field.field])) {
      records.push({ element, item, field, agents: namedValues(editor, item, field.agents) });
    }
  }
  if (![...fieldsByType.values()].some(fields => fields.length)) return;
  const found = 'resource' in key ? 'resource' : 'address';
  const account = 'resource' in key ? new Set([key.resource])
    : subscribersWithAddress(editor, new Set(records.flatMap(record => record.agents)), key.address);
  if (account === 'ambiguous') return { found, ambiguous: true, subscriptions: [] };
  const rows = new Map<string, AccountSubscription>();
  for (const { element, item, field, agents } of records) {
    if (!agents.some(agent => account.has(agent))) continue;
    const row = rows.get(element.iri) ?? { iri: element.iri, label: element.label, typeLabel: element.typeLabel, details: [] };
    row.details = [...new Set([...row.details, ...homeDetails(editor, item, field)])];
    rows.set(element.iri, row);
  }
  return {
    found, ambiguous: false,
    subscriptions: [...rows.values()].sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri)),
  };
}
