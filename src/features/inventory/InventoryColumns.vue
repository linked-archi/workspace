<script setup lang="ts">
import { useWorkspace } from '../../app/context';
import { defaultColumnWidth, maxColumnWidth, minColumnWidth, type InventoryColumn, type InventorySort } from '../../stores/inventory-columns';

const props = defineProps<{
  panelId: string;
  fields: readonly InventoryColumn[];
  columns: readonly InventoryColumn[];
  widths: Readonly<Record<string, number>>;
  sort?: InventorySort;
  frozen?: string;
}>();
const emit = defineEmits<{
  toggle: [id: string];
  resize: [id: string, width: number];
  move: [id: string, offset: -1 | 1];
  sort: [sort: InventorySort | undefined];
  freeze: [id: string];
}>();
const { t } = useWorkspace();

function widthOf(id: string) {
  return props.widths[id] ?? defaultColumnWidth(id);
}

function resize(id: string, event: Event) {
  const input = event.target as HTMLInputElement;
  const value = input.valueAsNumber;
  const width = Number.isFinite(value) ? Math.max(minColumnWidth, Math.min(maxColumnWidth, Math.round(value))) : widthOf(id);
  input.value = String(width);
  emit('resize', id, width);
}

function sortBy(event: Event) {
  const id = (event.target as HTMLSelectElement).value;
  emit('sort', id ? { id, direction: props.sort?.direction ?? 'ascending' } : undefined);
}

function sortDirection(event: Event) {
  if (!props.sort) return;
  const direction = (event.target as HTMLSelectElement).value === 'descending' ? 'descending' : 'ascending';
  emit('sort', { id: props.sort.id, direction });
}
</script>

<template>
  <section :id="panelId" class="law-panel law-inventory-column-settings" :aria-label="t('inventory.columns')">
    <fieldset v-if="fields.length">
      <legend>{{ t('inventory.availableFields') }}</legend>
      <div class="law-inventory-column-options">
        <label v-for="field in fields" :key="field.id" :title="field.id">
          <input type="checkbox" :checked="columns.some(column => column.id === field.id)" @change="emit('toggle', field.id)">
          {{ field.label }}
        </label>
      </div>
    </fieldset>
    <fieldset>
      <legend>{{ t('inventory.visibleColumns') }}</legend>
      <ul class="law-inventory-column-list">
        <li v-for="(column, index) in columns" :key="column.id">
          <span>{{ column.label }}</span>
          <input type="number" :min="minColumnWidth" :max="maxColumnWidth" :value="widthOf(column.id)"
            :aria-label="t('inventory.columnWidth', { column: column.label })" @change="resize(column.id, $event)">
          <button type="button" :aria-label="t('inventory.moveColumnLeft', { column: column.label })"
            :disabled="index === 0 || (index === 1 && columns[0]?.id === frozen)" @click="emit('move', column.id, -1)">←</button>
          <button type="button" :aria-label="t('inventory.moveColumnRight', { column: column.label })"
            :disabled="index === columns.length - 1 || column.id === frozen" @click="emit('move', column.id, 1)">→</button>
        </li>
      </ul>
    </fieldset>
    <div class="law-inventory-column-controls">
      <label>
        {{ t('inventory.sortBy') }}
        <select :value="sort?.id ?? ''" @change="sortBy">
          <option value="">{{ t('inventory.defaultSort') }}</option>
          <option v-for="column in columns" :key="column.id" :value="column.id">{{ column.label }}</option>
        </select>
      </label>
      <label>
        {{ t('inventory.sortDirection') }}
        <select :value="sort?.direction ?? 'ascending'" :disabled="!sort" @change="sortDirection">
          <option value="ascending">{{ t('inventory.ascending') }}</option>
          <option value="descending">{{ t('inventory.descending') }}</option>
        </select>
      </label>
      <label>
        {{ t('inventory.frozenColumn') }}
        <select :value="columns.some(column => column.id === frozen) ? frozen : ''"
          @change="emit('freeze', ($event.target as HTMLSelectElement).value)">
          <option value="">{{ t('inventory.noFrozenColumn') }}</option>
          <option v-for="column in columns" :key="column.id" :value="column.id">{{ column.label }}</option>
        </select>
      </label>
    </div>
  </section>
</template>
