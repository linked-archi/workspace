import type { ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import type { InventoryPropertyFilter, InventoryRelationFilter } from '../sources/model-source';
import type { InventoryView } from './inventory-columns';
import { savedViewList, type SavedViewList } from './saved-view-list';

export { DuplicateSavedViewNameError as DuplicateInventoryViewNameError } from './saved-view-list';

export interface InventoryViewSettings {
  readonly search: string;
  readonly types: readonly string[];
  readonly relations: readonly InventoryRelationFilter[];
  readonly lifecycleStages?: readonly string[];
  readonly sourceOrigins?: readonly string[];
  readonly tags?: readonly string[];
  readonly statuses?: readonly string[];
  readonly properties?: readonly InventoryPropertyFilter[];
  readonly findingsOnly: boolean;
  readonly findingSeverities?: readonly ValidationSeverity[];
  readonly columns: InventoryView;
}

export interface SavedInventoryView extends InventoryViewSettings {
  readonly id: string;
  readonly name: string;
}

export type SavedInventoryViews = SavedViewList<SavedInventoryView>;

export function copyInventoryViewSettings(settings: InventoryViewSettings): InventoryViewSettings {
  const { order, widths, sort, frozen } = settings.columns;
  return {
    search: settings.search,
    types: [...settings.types],
    relations: settings.relations.map(({ typeIri, target }) => ({ typeIri, target: { kind: target.kind, iri: target.iri } })),
    ...(settings.lifecycleStages?.length ? { lifecycleStages: [...settings.lifecycleStages] } : {}),
    ...(settings.sourceOrigins?.length ? { sourceOrigins: [...settings.sourceOrigins] } : {}),
    ...(settings.tags?.length ? { tags: [...settings.tags] } : {}),
    ...(settings.statuses?.length ? { statuses: [...settings.statuses] } : {}),
    ...(settings.properties?.length ? {
      properties: settings.properties.map(filter => filter.test === 'is'
        ? { ...filter, value: { ...filter.value } } : { ...filter }),
    } : {}),
    findingsOnly: settings.findingsOnly,
    ...(settings.findingSeverities?.length ? { findingSeverities: [...settings.findingSeverities] } : {}),
    columns: { order: [...order], widths: { ...widths }, sort: sort && { id: sort.id, direction: sort.direction }, frozen },
  };
}

function copyView(view: SavedInventoryView): SavedInventoryView {
  return { ...copyInventoryViewSettings(view), id: view.id, name: view.name };
}

export const savedInventoryViewsForModel = savedViewList(
  'linked-archi-workspace-inventory-views', 'views', copyView,
);
