import type { SessionOpen, SessionSnapshot } from '@linked.archi/la-gram-session';
import { modelQuads } from '@linked.archi/kernel/model-manager/model-queries.js';
import { IRI } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { quadKey, type RdfDiff } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { decodeQuads, encodeQuads } from '@linked.archi/kernel/rdf-engine/term-codec.js';
import type { Quad } from '@rdfjs/types';
import type { EditableModel } from './editor-session';

export function stagedEditInput(model: EditableModel, viewIri: string): SessionOpen {
  return {
    type: 'la-gram:open-editing-session',
    modelIri: model.iri,
    viewIri,
    quads: encodeQuads(modelQuads(model.store)),
    metamodels: model.metamodelIris(),
    loadedMetamodels: model.loaded.map(metamodel => metamodel.metamodelIri),
    assets: model.editingAssets(),
    language: model.locale,
  };
}

function metamodelDeclarations(quads: readonly Quad[]): string[] {
  return quads.filter(quad => quad.predicate.value === IRI.modelConformsToMetamodel
    || quad.predicate.value === IRI.legacyConformsToMetamodel).map(quadKey).sort();
}

export function stagedEditDiff(input: SessionOpen, snapshot: SessionSnapshot): RdfDiff {
  const before = decodeQuads(input.quads);
  const after = decodeQuads(snapshot.quads);
  if (snapshot.modelIri !== input.modelIri || after.some(quad => quad.graph.termType !== 'DefaultGraph')
    || !after.some(quad => quad.subject.value === input.modelIri && quad.predicate.value === IRI.rdfType
      && quad.object.value === IRI.Model)) {
    throw new Error('The editing session returned a different model.');
  }
  if (JSON.stringify(metamodelDeclarations(before)) !== JSON.stringify(metamodelDeclarations(after))) {
    throw new Error('The editing session changed the model’s metamodel declarations.');
  }
  const beforeKeys = new Set(before.map(quadKey));
  const afterKeys = new Set(after.map(quadKey));
  return {
    added: after.filter(quad => !beforeKeys.has(quadKey(quad))),
    removed: before.filter(quad => !afterKeys.has(quadKey(quad))),
  };
}
