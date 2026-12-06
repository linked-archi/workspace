import type { InventoryRelationFilter, InventoryPropertyFilter } from '../../sources/model-source';
import type { InventoryTypeFacet } from '../../sources/inventory-types';

export const facetLabels = {
  type: 'inventory.type',
  lifecycle: 'inventory.lifecycleStage',
  tag: 'inventory.tags',
  status: 'inventory.status',
  source: 'inventory.source',
  findings: 'validation.title',
} as const;

export type InventoryFacet = keyof typeof facetLabels;

export type InventoryFilterRequest =
  | { kind: 'all' | 'relationships' }
  | { kind: 'facet'; facet: InventoryFacet; value: string }
  | { kind: 'relation'; filter: InventoryRelationFilter }
  | { kind: 'property'; filter: InventoryPropertyFilter };

export function matchesFilterText(query: string, ...values: string[]): boolean {
  return values.some(value => value.toLocaleLowerCase().includes(query));
}

export function flattenInventoryTypes(types: readonly InventoryTypeFacet[]): InventoryTypeFacet[] {
  return types.flatMap(type => [type, ...flattenInventoryTypes(type.children)]);
}

/** Leave selected types and their ancestor path visible while searching the rail. */
export function visibleInventoryTypes(
  types: readonly InventoryTypeFacet[], query: string, selected: ReadonlySet<string>,
): InventoryTypeFacet[] {
  return types.flatMap(type => {
    if (matchesFilterText(query, type.label, type.iri)) return [type];
    const children = visibleInventoryTypes(type.children, query, selected);
    return selected.has(type.iri) || children.length ? [{ ...type, children }] : [];
  });
}
