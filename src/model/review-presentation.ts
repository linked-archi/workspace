import type { ConceptChange, ModelDiff } from '@linked.archi/kernel/model-manager/model-diff.js';
import { conceptName, endsText, shapeText, shownType, termLabel } from '@linked.archi/kernel/model-manager/model-diff-text.js';
import { labelOf } from '@linked.archi/kernel/model-manager/model-queries.js';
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
  return (change: ConceptChange) => {
    const type = shownType(diff, change.subject);
    const labels = type ? labelsFor(type) : undefined;
    const words = { typeName, propertyName: (path: string) => labels?.get(path) ?? typeName(path) };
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
