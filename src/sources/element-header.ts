import type { Literal } from '@rdfjs/types';
import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import { IRI } from '@linked.archi/kernel/model-manager/vocabulary.js';
import type { EditableModel } from '../model/editor-session';
import { lifecycleStagePath } from './inventory-lifecycle';
import { applicableNamedFields, authoredPropertyFamily } from './inventory-named-values';
import { workflowStatusPath } from './inventory-status';
import { inventoryTagPaths, tagPresentation } from './inventory-tags';
import { elementParentTypes } from './inventory-types';

function nameTerms(editor: EditableModel, iri: string): Literal[] {
  // Offer the languages in the naming predicate chosen by the kernel's model name reader (Req 7.1).
  for (const path of [IRI.prefLabel, IRI.rdfsLabel, IRI.dctermsTitle]) {
    const names = editor.propertyTerms(iri, path)
      .filter((term): term is Literal => term.termType === 'Literal' && !!term.value.trim());
    if (names.length) return names;
  }
  return [];
}

export function readElementHeader(editor: EditableModel, iri: string, type: string, requestedLanguage?: string) {
  const names = nameTerms(editor, iri);
  const languages = [...new Set(names.map(name => name.language.toLowerCase()))].sort();
  const language = requestedLanguage !== undefined && languages.includes(requestedLanguage) ? requestedLanguage : editor.locale;
  const name = selectLocalizedLiteral(names, language);
  const parentTypes = elementParentTypes(editor, type).map(parent => editor.labelOf(parent, language));
  const tagPaths = inventoryTagPaths(editor);
  const paths = new Set([...authoredPropertyFamily(editor, [lifecycleStagePath, workflowStatusPath]), ...tagPaths]);
  const fields = applicableNamedFields(editor.inventoryFields(type, language), paths).map(({ path, label }) => {
    const iris = editor.propertyTerms(iri, path).filter(term => term.termType === 'NamedNode').map(term => term.value);
    const values = iris.map(value => ({
      iri: value,
      ...(tagPaths.has(path) ? tagPresentation(editor, value, language) : { label: editor.labelOf(value, language), groups: [] }),
    })).sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri));
    return { path, label, values };
  }).filter(field => field.values.length);
  return {
    languages,
    label: name?.value ?? editor.labelOf(iri, language),
    nameLanguage: name?.language.toLowerCase(),
    typeLabel: editor.labelOf(type, language),
    parentTypes,
    definition: editor.inventoryValue(iri, IRI.definition, language),
    fields,
  };
}
