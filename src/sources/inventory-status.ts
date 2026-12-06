import { createNamedInventoryFacet, type NamedInventoryFacetChoice } from './inventory-named-values';

export type InventoryStatus = NamedInventoryFacetChoice;

// Authors opt into record workflow status with an applicable ADMS field (WD-34).
export const workflowStatusPath = 'http://www.w3.org/ns/adms#status';

export const { choices: inventoryStatuses, matchingElements: matchingStatusElements } =
  createNamedInventoryFacet([workflowStatusPath]);
