export interface InventoryColumn {
  readonly id: string;
  readonly label: string;
}

export interface InventorySort {
  readonly id: string;
  readonly direction: 'ascending' | 'descending';
}

export interface InventoryView {
  order: string[];
  widths: Record<string, number>;
  sort?: InventorySort;
  frozen?: string;
}

export function defaultInventoryView(): InventoryView {
  return { order: ['name', 'type', 'iri'], widths: {} };
}

export const minColumnWidth = 96;
export const maxColumnWidth = 640;

export function defaultColumnWidth(id: string): number {
  if (id === 'name') return 184;
  if (id === 'type') return 132;
  if (id === 'iri') return 228;
  return 184;
}
