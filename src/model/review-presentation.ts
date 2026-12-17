import type { ConceptChange, ModelDiff } from '@linked.archi/kernel/model-manager/model-diff.js';
import { conceptName, endsText, shapeText, shownType, termLabel } from '@linked.archi/kernel/model-manager/model-diff-text.js';
import { labelOf, typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { propertyShapesForType } from '@linked.archi/kernel/property-shapes';
import type { RdfStore } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import type { EditableModel } from './editor-session';

/** Labels for model resources come from the compared versions. Only the pinned asset graphs
 * supply the vocabulary and SHACL field names, even if a different branch is currently open. */
export function reviewPresenter(model: EditableModel, diff: ModelDiff) {
  const named = model.store.namedGraphStore();
  const unsupported = (): never => { throw new Error('Review vocabulary supports only reading asserted quads.'); };
  const assets: RdfStore = {
    getQuads: (s, p, o, g) => named.getQuads(s, p, o, g),
    addQuads: unsupported, removeQuads: unsupported, update: unsupported, query: unsupported,
  };
  const typeName = (iri: string) => labelOf(assets, iri, model.locale);
  const labelsByType = new Map<string, Map<string, string>>();
  function labelsFor(type: string) {
    let labels = labelsByType.get(type);
    if (!labels) {
      labels = new Map(propertyShapesForType(assets, type, model.locale).map(field => [field.path, field.label]));
      labelsByType.set(type, labels);
    }
    return labels;
  }
  const ancestors = typeClosure(assets);
  return (change: ConceptChange) => {
    // A concept of several types (a type an extension adds beside the one it specializes) is named by the type the
    // kernel lists it with, the most specific of its kind's types, so a review names it as the inventory and the
    // fact sheet do (Req 9.4, WD-74). A field is named by that type's form first, then by the form of another type
    // the concept has. The same hierarchy names the concepts a change mentions, through the words.
    const types = diff.about[change.subject]?.types ?? [];
    const type = shownType(diff, change.subject, ancestors);
    const forms = [...new Set(type ? [type, ...types] : types)];
    function propertyName(path: string) {
      for (const each of forms) {
        const label = labelsFor(each).get(path);
        if (label !== undefined) return label;
      }
      return typeName(path);
    }
    const words = { typeName, propertyName, classesAbove: ancestors };
    function value(term: string, language = true) {
      if (term.startsWith('<') && !term.startsWith('<<')) {
        const iri = term.slice(1, -1);
        if (!diff.about[iri]?.name && !diff.about[iri]?.types.length) return typeName(iri);
      }
      return termLabel(diff, term, words, language);
    }
    const fields = change.values.map(field => ({
      predicate: field.predicate, label: words.propertyName(field.predicate),
      language: field.language,
      before: field.from.map(term => value(term, field.language === undefined)),
      after: field.to.map(term => value(term, field.language === undefined)),
    }));
    const properties = (side: 'added' | 'removed') => change[side].map(field => ({
      label: words.propertyName(field.predicate), value: value(field.object),
    }));
    return {
      change, title: conceptName(diff, change.subject, words),
      typeLabel: type ? typeName(type) : undefined,
      ends: endsText(diff, change, words), fields,
      added: properties('added'), removed: properties('removed'),
      shapes: change.shapes.map(shape => ({ ...shape, description: shapeText(diff, shape, words) })),
      shows: {
        added: change.shows.added.map(iri => conceptName(diff, iri, words)),
        removed: change.shows.removed.map(iri => conceptName(diff, iri, words)),
      },
    };
  };
}
