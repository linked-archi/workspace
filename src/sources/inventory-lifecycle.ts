import { createNamedInventoryFacet, type NamedInventoryFacetChoice } from './inventory-named-values';

export type InventoryLifecycleStage = NamedInventoryFacetChoice;

export const lifecycleNamespace = 'https://meta.linked.archi/arch-processes#';
export const lifecycleStagePath = lifecycleNamespace + 'atLifecycleStage';

export const { choices: inventoryLifecycleStages, matchingElements: matchingLifecycleElements } =
  createNamedInventoryFacet([lifecycleStagePath]);
