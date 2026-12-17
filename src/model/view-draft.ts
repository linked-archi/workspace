import { SparqlViewpointManager } from '@linked.archi/kernel/metamodel-manager/viewpoint-manager.js';
import { AUTO_LAYOUT } from '@linked.archi/kernel/model-manager/grid.js';
import type { ViewKind } from '@linked.archi/kernel/model-manager/interfaces.js';
import { typeClosure } from '@linked.archi/kernel/model-manager/model-queries.js';
import { replacePropertyValues } from '@linked.archi/kernel/model-manager/resource-edits.js';
import { planView, type ViewPlan } from '@linked.archi/kernel/model-manager/view-from-results.js';
import { addRelationshipsToView } from '@linked.archi/kernel/model-manager/view-manager.js';
import { IRI, nn } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { termOf } from '@linked.archi/kernel/property-shapes';
import type { SparqlResult } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import type { EditableModel } from './editor-session';

type Members = { readonly [Key in keyof ViewPlan]: readonly string[] };
export const viewKinds = ['Diagram', 'Catalog', 'Matrix'] as const satisfies readonly ViewKind[];

export interface ViewDraft {
  readonly members: Members;
  readonly kinds: readonly { readonly kind: ViewKind; readonly label: string }[];
  readonly viewpoints: readonly { readonly iri: string; readonly label: string; readonly kinds: readonly ViewKind[] }[];
  readonly suggestedViewpoint?: string;
}

export function viewPlanFor(model: EditableModel, iris: Iterable<string>, includeConnections = false): ViewPlan {
  const requested = new Set(iris);
  const ends = new Map<string, { source: string; target: string }>();
  for (const { iri, sourceIri, targetIri } of model.contents().relationships) {
    if (!sourceIri || !targetIri) continue;
    const betweenSelected = includeConnections && requested.has(sourceIri) && requested.has(targetIri);
    if ((requested.has(iri) || betweenSelected) && model.canEditRelationship(iri)) {
      ends.set(iri, { source: sourceIri, target: targetIri });
    }
  }
  // The shared planner includes both ends of a named relationship and deduplicates the view.
  return planView([...requested, ...ends.keys()], {
    isElement: iri => model.canEditElement(iri),
    endsOf: iri => ends.get(iri),
  });
}

export function reportConceptIris(result: SparqlResult): string[] {
  if (result.type === 'boolean') return [];
  const terms = result.type === 'bindings'
    ? result.results.flatMap(row => Object.values(row))
    : result.quads.flatMap(quad => [quad.subject, quad.object]);
  // A literal that happens to spell an IRI still describes a value.
  return terms.flatMap(term => 'termType' in term && term.termType === 'NamedNode' ? [term.value] : []);
}

export function describeViewDraft(model: EditableModel, members: ViewPlan, suggestedViewpoint?: string): ViewDraft {
  const viewType = nn(NAMESPACES.arch + 'viewType');
  const ancestors = typeClosure(model.store);
  // The kernel lists the model's own viewpoints with the metamodels', each named in the model's language.
  const viewpoints = new SparqlViewpointManager(model.store).getViewpoints(model.locale).map(({ iri, label }) => {
    const types = new Set(model.store.getQuads(nn(iri), viewType).map(quad => quad.object.value));
    const kinds = viewKinds.filter(kind => !types.size || ancestors(IRI[kind]).some(type => types.has(type)));
    return { iri, label, kinds };
  }).sort((left, right) => left.label.localeCompare(right.label) || left.iri.localeCompare(right.iri));
  return Object.freeze({
    members,
    kinds: viewKinds.map(kind => ({ kind, label: model.labelOf(IRI[kind]) })),
    viewpoints,
    suggestedViewpoint,
  });
}

export function createViewFromPlan(
  model: EditableModel, plan: Members, kind: ViewKind, name: string, viewpoint?: string, editLabel = 'Create view',
): string {
  const label = name.trim();
  if (!label) throw new Error('Enter a view name.');
  return model.edit(editLabel, () => model.store.batch(() => {
    const iri = model.views.createView(kind, viewpoint, { modelIri: model.iri }).value;
    // Write the localized name once so undo replays only the persistent statements.
    replacePropertyValues(model.store, iri, IRI.prefLabel, [termOf({ kind: 'literal', value: label, language: model.locale })]);
    if (kind === 'Diagram') {
      // Use the kernel's default placement grid for a view that has no existing geometry.
      const { columns, dx, dy, x0, y0, width, height } = AUTO_LAYOUT;
      plan.elements.forEach((element, index) => model.views.addElementToView(iri, element, {
        x: x0 + (index % columns) * dx, y: y0 + Math.floor(index / columns) * dy, width, height,
      }));
      addRelationshipsToView(model.views, iri, plan.relationships);
    } else {
      for (const member of [...plan.elements, ...plan.relationships]) model.views.addMember(iri, member);
    }
    return iri;
  }));
}
