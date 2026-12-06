import type { Quad, Term } from '@rdfjs/types';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { authoredPropertyFamily } from '../sources/inventory-named-values';
import type { EditableModel } from './editor-session';

export const schemaNamespaces = [NAMESPACES.schema, 'http://schema.org/'];
const foaf = 'http://xmlns.com/foaf/0.1/';
const roots = [...schemaNamespaces.flatMap(namespace => [namespace + 'email', namespace + 'telephone']),
  foaf + 'mbox', foaf + 'phone'];
const pathsByModel = new WeakMap<EditableModel, { revision: number; paths: ReadonlySet<string> }>();

export function contactPaths(editor: EditableModel): ReadonlySet<string> {
  const cached = pathsByModel.get(editor);
  if (cached?.revision === editor.dataRevision) return cached.paths;
  const paths = authoredPropertyFamily(editor, roots);
  pathsByModel.set(editor, { revision: editor.dataRevision, paths });
  return paths;
}

export function isContactAddress(text: string): boolean {
  const value = text.trim();
  return /^(?:mailto|tel):/i.test(value) || /^[^\s@<>/:]+@[^\s@<>/:]+\.[^\s@<>/:]+$/.test(value);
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

export function withoutContactDetails(editor: EditableModel, statements: readonly Quad[]): Quad[] {
  const paths = contactPaths(editor);
  return statements.filter(quad => !isPrivateTerm(quad, paths));
}
