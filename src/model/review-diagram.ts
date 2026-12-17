import type { ConceptChange, ModelDiff } from '@linked.archi/kernel/model-manager/model-diff.js';
import { IRI } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { EditableModel } from './editor-session';

export function isReviewDiagram(change: ConceptChange, about: ModelDiff['about']): boolean {
  const types = about[change.subject]?.types ?? [];
  return change.kind === 'view' && (change.shapes.length > 0 || !types.some(type => type === IRI.Catalog || type === IRI.Matrix));
}

export async function openReviewView(source: EditableModel, snapshot: readonly string[], viewIri: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  // The snapshot supplies all model data. Reuse the verified asset documents, including uploaded
  // metamodels, without adopting the model or fetching anything while inspecting a review.
  const assets = new Map(source.editingAssets());
  const model = await EditableModel.open(snapshot.join('\n'), 'review.nt', {
    assetBase: source.options.assetBase,
    locale: source.locale,
    assetSource: {
      kind: 'chain',
      fetch: async iri => {
        signal?.throwIfAborted();
        return assets.get(iri) ?? null;
      },
    },
    readOnlyProjection: { modelIri: source.iri },
  });
  try {
    signal?.throwIfAborted();
    if (model.errors.length) throw new Error('Review metamodel assets are unavailable.');
    const view = model.views.getView(viewIri);
    const label = view && model.labelOf(viewIri);
    const drawn = view?.type === 'Diagram' && (model.views.getNodes(viewIri).length > 0 || model.views.getLinks(viewIri).length > 0);
    const members = view && view.type !== 'Diagram'
      ? model.views.getMembers(viewIri).map(iri => ({ iri, label: model.labelOf(iri) })).sort((a, b) => a.label.localeCompare(b.label, model.locale))
      : [];
    return { model, view, label, drawn, members };
  } catch (error) {
    model.dispose();
    throw error;
  }
}

export interface DiagramFrame { x: number; y: number; width: number; height: number }

/** Fit both drawings to the same coordinates, including when a lone shape moves. */
export function comparisonFrame(first?: DiagramFrame, second?: DiagramFrame): string | undefined {
  if (!first || !second) return undefined;
  const x = Math.min(first.x, second.x);
  const y = Math.min(first.y, second.y);
  const right = Math.max(first.x + first.width, second.x + second.width);
  const bottom = Math.max(first.y + first.height, second.y + second.height);
  return [x, y, right - x, bottom - y].join(' ');
}
