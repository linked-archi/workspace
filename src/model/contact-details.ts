import type { Quad, Term } from '@rdfjs/types';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { authoredPropertyFamily } from '../sources/inventory-named-values';
import type { EditableModel } from './editor-session';

export const schemaNamespaces = [NAMESPACES.schema, 'http://schema.org/'];
const foaf = 'http://xmlns.com/foaf/0.1/';
const roots = [...schemaNamespaces.flatMap(namespace => [namespace + 'email', namespace + 'telephone']),
  foaf + 'mbox', foaf + 'phone'];
const addressRoots = [...schemaNamespaces.map(namespace => namespace + 'email'), foaf + 'mbox'];
const emailPattern = /^[^\s@<>/:]+@[^\s@<>/:]+\.[^\s@<>/:]+$/;
type FamilyCache = WeakMap<EditableModel, { revision: number; paths: ReadonlySet<string> }>;
const contactPathsByModel: FamilyCache = new WeakMap();
const addressPathsByModel: FamilyCache = new WeakMap();

function cachedFamily(cache: FamilyCache, editor: EditableModel, familyRoots: readonly string[]): ReadonlySet<string> {
  const cached = cache.get(editor);
  if (cached?.revision === editor.dataRevision) return cached.paths;
  const paths = authoredPropertyFamily(editor, familyRoots);
  cache.set(editor, { revision: editor.dataRevision, paths });
  return paths;
}

export function contactPaths(editor: EditableModel): ReadonlySet<string> {
  return cachedFamily(contactPathsByModel, editor, roots);
}

/**
 * Returns the properties that hold an e-mail address: Schema.org `email`, FOAF `mbox` and the subproperties of
 * either that the model declares.
 */
export function addressPaths(editor: EditableModel): ReadonlySet<string> {
  return cachedFamily(addressPathsByModel, editor, addressRoots);
}

export function isContactAddress(text: string): boolean {
  const value = text.trim();
  return /^(?:mailto|tel):/i.test(value) || emailPattern.test(value);
}

/**
 * Returns the e-mail address in a value, such as a literal or a `mailto:` IRI, in lower case, so that two spellings of
 * one address are equal. A `mailto:` IRI is read without `mailto:` and without its header fields (`?subject=…`), and
 * percent-decoded. Returns `undefined` when the value is not an e-mail address.
 */
export function emailAddress(value: string): string | undefined {
  const text = value.trim();
  const address = /^mailto:/i.test(text) ? mailbox(text.slice('mailto:'.length)) : text;
  return address !== undefined && emailPattern.test(address) ? address.toLowerCase() : undefined;
}

/**
 * Returns the address in the part of a `mailto:` IRI after `mailto:`, without its header fields and percent-decoded.
 * Returns `undefined` when its percent-encoding is malformed.
 */
function mailbox(target: string): string | undefined {
  const end = target.indexOf('?');
  try {
    return decodeURIComponent(end < 0 ? target : target.slice(0, end));
  } catch {
    return undefined;
  }
}

function isPrivateTerm(term: Term, paths: ReadonlySet<string>): boolean {
  if (term.termType === 'Quad') {
    return paths.has(term.predicate.value) || isPrivateTerm(term.subject, paths) || isPrivateTerm(term.object, paths);
  }
  return (term.termType === 'NamedNode' || term.termType === 'Literal') && isContactAddress(term.value);
}

export function isContactField(editor: EditableModel, iri: string, path: string): boolean {
  const paths = contactPaths(editor);
  return paths.has(path) || editor.propertyTerms(iri, path).some(term => isPrivateTerm(term, paths));
}

/**
 * Whether a validation finding would reveal a contact detail (WD-42, WD-54): the resource it is about, or the name
 * it is shown by, is a contact address, or its path is a contact field of that resource. A local finding gives the
 * IRIs of its terms, a hosted one the strings the platform sends, empty where it sends none.
 */
export function isContactFinding(editor: EditableModel, focus: string, name: string, path: string): boolean {
  return isContactAddress(focus) || isContactAddress(name)
    || (!!focus && !!path && isContactField(editor, focus, path));
}

const characters = String.raw`[^\s@<>/:"'()[\]{},;]+`;
const containedAddress = new RegExp(String.raw`\b(?:mailto|tel):|${characters}@${characters}\.${characters}`, 'i');

/**
 * Whether a text has in it a contact address of the kinds `isContactAddress` recognizes: a validation message can
 * quote a name or a value of the resource it is about, or of another one.
 */
export function mentionsContactAddress(text: string): boolean {
  return containedAddress.test(text);
}

export function withoutContactDetails(editor: EditableModel, statements: readonly Quad[]): Quad[] {
  const paths = contactPaths(editor);
  return statements.filter(quad => !isPrivateTerm(quad, paths));
}
