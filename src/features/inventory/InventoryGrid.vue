<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
import type { PropertyShape } from '@linked.archi/kernel/property-shapes';
import { useWorkspace } from '../../app/context';
import type { ElementRow, OpenModel } from '../../sources/model-source';
import { defaultColumnWidth, type InventoryColumn, type InventorySort } from '../../stores/inventory-columns';
import InventoryCellEditor from './InventoryCellEditor.vue';

const props = defineProps<{
  rows: readonly ElementRow[];
  columns: readonly InventoryColumn[];
  widths: Readonly<Record<string, number>>;
  sort?: InventorySort;
  frozen?: string;
  cellValue: (row: ElementRow, column: string) => string;
  typeGlyphs: ReadonlyMap<string, string | undefined>;
  editField: (row: ElementRow, column: string) => PropertyShape | undefined;
  editable: boolean;
  selectable: boolean;
  selection: ReadonlySet<string>;
  model: OpenModel | null;
  resetKey?: string;
}>();
const emit = defineEmits<{ toggleRow: [iri: string]; toggleAll: [selected: boolean] }>();
const { t } = useWorkspace();
const rowHeight = 36; // Keep in sync with the fixed row height in workspace.css (Req 6.8).
const selectionWidth = 44; // Keep in sync with the selection column width in workspace.css.
const overscan = 6;
const headerRow = -1; // Data rows are zero-based for keyboard navigation.
const viewport = ref<HTMLDivElement>();
const grid = ref<HTMLTableElement>();
const firstVisible = ref(0);
const viewportWidth = ref(0);
const capacity = ref(16);
const activeRow = ref(0);
const activeColumn = ref(0);
const focusWithin = ref(false);
const editHintId = useId();
const editing = shallowRef<{ iri: string; columnId: string; field: PropertyShape }>();
const from = computed(() => Math.max(0, firstVisible.value - overscan));
const to = computed(() => Math.min(props.rows.length, firstVisible.value + capacity.value + overscan + 1));
const sized = computed(() => props.columns.length > 3 || props.columns.some(column => props.widths[column.id] !== undefined));
const widthOf = (id: string) => props.widths[id] ?? defaultColumnWidth(id);
const width = computed(() => sized.value
  ? props.columns.reduce((total, column) => total + widthOf(column.id), props.selectable ? selectionWidth : 0)
  : undefined);
const columnOffset = computed(() => Number(props.selectable));
const columnCount = computed(() => props.columns.length + columnOffset.value);
const allSelected = computed(() => !!props.rows.length && props.selection.size === props.rows.length);
const sticky = computed(() => {
  const id = props.frozen;
  // Leave space for at least part of an unfrozen cell in a narrow workspace.
  return id && widthOf(id) + (props.selectable ? selectionWidth : 0) + 64 < viewportWidth.value ? id : undefined;
});
let observer: ResizeObserver | undefined;
let focusRequest: object | undefined;

type Entry =
  | { key: string; row: ElementRow; index: number; cells: string[] }
  | { key: string; height: number };

const entries = computed(() => {
  const result: Entry[] = [];
  const addGap = (start: number, end: number) => {
    if (end > start) result.push({ key: `gap:${start}`, height: (end - start) * rowHeight });
  };
  const addRow = (index: number) => {
    const row = props.rows[index];
    if (row) result.push({
      key: `row:${row.iri}`, row, index,
      cells: props.columns.map(column => props.cellValue(row, column.id)),
    });
  };
  let next = 0;
  const pin = focusWithin.value && activeRow.value >= 0 && activeRow.value < props.rows.length;
  // Keep the focused cell mounted when pointer scrolling moves it out of the rendered range.
  if (pin && activeRow.value < from.value) {
    addGap(0, activeRow.value);
    addRow(activeRow.value);
    next = activeRow.value + 1;
  }
  addGap(next, from.value);
  for (let index = from.value; index < to.value; index++) addRow(index);
  next = to.value;
  if (pin && activeRow.value >= to.value) {
    addGap(next, activeRow.value);
    addRow(activeRow.value);
    next = activeRow.value + 1;
  }
  addGap(next, props.rows.length);
  return result;
});

function syncViewport() {
  const port = viewport.value;
  if (!port) return;
  firstVisible.value = Math.max(0, Math.min(Math.floor(port.scrollTop / rowHeight), props.rows.length - 1));
  if (!focusRequest && !focusWithin.value && activeRow.value !== headerRow
    && (activeRow.value < firstVisible.value || activeRow.value >= firstVisible.value + capacity.value)) {
    activeRow.value = firstVisible.value;
  }
}

function resizeViewport() {
  const port = viewport.value;
  if (!port) return;
  capacity.value = Math.max(1, Math.ceil((port.clientHeight - rowHeight) / rowHeight));
  viewportWidth.value = port.clientWidth;
  syncViewport();
}

onMounted(() => {
  resizeViewport();
  if (viewport.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resizeViewport);
    observer.observe(viewport.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());

function position(target: EventTarget | null) {
  if (!(target instanceof HTMLElement) || target.dataset.gridColumn === undefined) return;
  const row = target.closest<HTMLTableRowElement>('tr[aria-rowindex]');
  if (row) return { row: Number(row.getAttribute('aria-rowindex')) - 2, column: Number(target.dataset.gridColumn) };
}

function onFocusIn(event: FocusEvent) {
  focusWithin.value = true;
  const focused = position(event.target);
  if (focused) {
    activeRow.value = focused.row;
    activeColumn.value = focused.column;
  }
}

function onFocusOut(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && viewport.value?.contains(event.relatedTarget)) return;
  // Jumping across the model can remove the focused cell before the destination has rendered.
  if (focusRequest && !event.relatedTarget) return;
  if (event.relatedTarget) editing.value = undefined;
  focusRequest = undefined;
  focusWithin.value = false;
  syncViewport();
}

function moveFocus(row: number, column: number) {
  const port = viewport.value;
  if (!port || !props.rows.length) return;
  const request = {};
  focusRequest = request;
  activeRow.value = row;
  activeColumn.value = column;
  if (row !== headerRow) {
    const top = row * rowHeight;
    const available = port.clientHeight - rowHeight;
    if (top < port.scrollTop) port.scrollTop = top;
    else if (top + rowHeight > port.scrollTop + available) port.scrollTop = top + rowHeight - available;
  }
  syncViewport();

  void nextTick(() => {
    if (focusRequest !== request) return;
    focusRequest = undefined;
    if (activeRow.value !== row || activeColumn.value !== column || viewport.value !== port) return;
    const cell = port.querySelector<HTMLElement>(`tr[aria-rowindex="${row + 2}"] [data-grid-column="${column}"]`);
    cell?.focus({ preventScroll: true });
    const td = cell?.closest('td');
    if (!td || td.hasAttribute('data-frozen') || column < 0) return;
    const bounds = td.getBoundingClientRect();
    const edge = port.getBoundingClientRect().left + port.clientLeft;
    const pinnedWidth = port.querySelector('th[data-frozen]')?.getBoundingClientRect().width ?? 0;
    const left = edge + pinnedWidth + (props.selectable ? selectionWidth : 0);
    const right = edge + port.clientWidth;
    if (bounds.left < left) port.scrollLeft += bounds.left - left;
    else if (bounds.right > right) port.scrollLeft += bounds.right - right;
  });
}

function startEditing(rowIndex: number, columnIndex: number) {
  const row = props.rows[rowIndex];
  const column = props.columns[columnIndex];
  const field = props.editable && row && column ? props.editField(row, column.id) : undefined;
  if (!row || !column || !field) return false;
  activeRow.value = rowIndex;
  activeColumn.value = columnIndex;
  editing.value = { iri: row.iri, columnId: column.id, field };
  return true;
}

function completeEditing() {
  const cell = editing.value;
  editing.value = undefined;
  if (!cell) return;
  void nextTick(() => {
    if (editing.value) return;
    const row = props.rows.findIndex(item => item.iri === cell.iri);
    const column = props.columns.findIndex(item => item.id === cell.columnId);
    if (!props.rows.length) grid.value?.focus({ preventScroll: true });
    else moveFocus(row < 0 ? activeRow.value : row, column < 0 ? activeColumn.value : column);
  });
}

function onKeydown(event: KeyboardEvent) {
  const current = position(event.target);
  if (!current || event.altKey || event.shiftKey) return;
  const edge = event.ctrlKey || event.metaKey;
  if (event.key === 'F2' && !edge) {
    if (startEditing(current.row, current.column)) event.preventDefault();
    return;
  }
  if (edge && event.key !== 'Home' && event.key !== 'End') return;
  let { row, column } = current;
  switch (event.key) {
    case 'ArrowUp': row--; break;
    case 'ArrowDown': row++; break;
    case 'ArrowLeft': if (row !== headerRow) column--; break;
    case 'ArrowRight': if (row !== headerRow) column++; break;
    case 'PageUp': row -= capacity.value; break;
    case 'PageDown': row += capacity.value; break;
    case 'Home':
      if (edge) row = 0;
      column = -columnOffset.value;
      break;
    case 'End':
      if (edge) row = props.rows.length - 1;
      if (row !== headerRow) column = props.columns.length - 1;
      break;
    case 'Enter':
      if (column < 0) {
        if (row === headerRow) emit('toggleAll', !allSelected.value);
        else if (props.rows[row]) emit('toggleRow', props.rows[row].iri);
        break;
      }
      if (props.columns[column]?.id === 'name') return; // Activate the native link normally.
      viewport.value?.querySelector<HTMLAnchorElement>(`tr[aria-rowindex="${row + 2}"] a`)?.click();
      break;
    default: return;
  }
  event.preventDefault();
  if (event.key !== 'Enter') {
    // The select-all checkbox shares the grid's roving Tab stop (Req 15.1).
    const first = props.selectable && column < 0 && (current.row === headerRow || event.key === 'ArrowUp') ? headerRow : 0;
    moveFocus(Math.max(first, Math.min(row, props.rows.length - 1)),
      Math.max(-columnOffset.value, Math.min(column, props.columns.length - 1)));
  }
}

watch(
  [() => props.rows, () => props.resetKey, () => props.columns, () => props.model, () => props.editable, () => props.selectable],
  ([rows, key, columns, model, editable, selectable], [before, priorKey, priorColumns, priorModel, , wasSelectable]) => {
    const wasFocused = focusWithin.value;
    const cell = editing.value;
    if (cell && (!editable || model !== priorModel || key !== priorKey ||
      !rows.some(row => row.iri === cell.iri) || !columns.some(column => column.id === cell.columnId))) {
      editing.value = undefined;
    }
    if (key !== priorKey || model !== priorModel) {
      if (viewport.value) viewport.value.scrollTop = 0;
      firstVisible.value = 0;
      activeRow.value = 0;
      activeColumn.value = selectable ? -1 : 0;
    } else {
      if (activeRow.value !== headerRow || !selectable || !rows.length) {
        const previous = before[activeRow.value]?.iri;
        const matching = previous ? rows.findIndex(row => row.iri === previous) : -1;
        activeRow.value = matching < 0 ? Math.max(0, Math.min(activeRow.value, rows.length - 1)) : matching;
      }
      const column = priorColumns[activeColumn.value]?.id;
      const matchingColumn = columns.findIndex(item => item.id === column);
      activeColumn.value = selectable && !wasSelectable ? -1 : matchingColumn < 0
        ? Math.max(selectable ? -1 : 0, Math.min(activeColumn.value, columns.length - 1))
        : matchingColumn;
    }
    const rowToRestore = activeRow.value;
    const columnToRestore = activeColumn.value;
    void nextTick(() => {
      resizeViewport();
      const port = viewport.value;
      if (editing.value || !wasFocused || !port || props.rows !== rows || props.columns !== columns) return;
      const root = port.getRootNode() as Document | ShadowRoot;
      const focused = root.activeElement;
      if (focused && !port.contains(focused) && focused !== port.ownerDocument.body) return;
      if (rows.length) moveFocus(rowToRestore, columnToRestore);
      else grid.value?.focus({ preventScroll: true });
    });
  },
);

function tabIndex(row: number, column: number) {
  return !editing.value && row === activeRow.value && column === activeColumn.value ? 0 : -1;
}
</script>

<template>
  <div ref="viewport" class="law-table-wrap law-inventory-viewport" @scroll.passive="syncViewport"
    @focusin="onFocusIn" @focusout="onFocusOut" @keydown="onKeydown">
    <table ref="grid" class="law-table law-inventory-table"
      :class="{ 'law-inventory-sized': sized, 'law-inventory-selectable': selectable }" :width="width"
      role="grid" :aria-label="t('inventory.title')"
      :aria-describedby="editable ? editHintId : undefined" :aria-keyshortcuts="editable ? 'F2' : undefined"
      :aria-multiselectable="selectable || undefined"
      :aria-rowcount="rows.length + 1" :aria-colcount="columnCount" :tabindex="rows.length ? undefined : 0">
      <colgroup>
        <col v-if="selectable" class="law-inventory-selection-column">
        <col v-for="column in columns" :key="column.id" :width="sized ? widthOf(column.id) : undefined"
          :class="{ 'law-inventory-name-column': column.id === 'name', 'law-inventory-type-column': column.id === 'type',
            'law-inventory-id-column': column.id === 'iri' }">
      </colgroup>
      <thead>
        <tr aria-rowindex="1">
          <th v-if="selectable" scope="col" aria-colindex="1" class="law-inventory-selection-cell">
            <input type="checkbox" :aria-label="t('inventory.selectAllResults')" :checked="allSelected"
              data-grid-column="-1" :tabindex="tabIndex(headerRow, -1)"
              :indeterminate.prop="selection.size > 0 && !allSelected" :disabled="!rows.length"
              @change="emit('toggleAll', !allSelected)">
          </th>
          <th v-for="(column, index) in columns" :key="column.id" scope="col" :aria-colindex="index + 1 + columnOffset"
            :aria-sort="column.id === sort?.id ? sort.direction : undefined" :data-frozen="column.id === sticky || undefined">
            <span class="law-inventory-cell-content">{{ column.label }}<span v-if="column.id === sort?.id"
              class="law-inventory-sort-indicator" aria-hidden="true"></span></span>
          </th>
        </tr>
      </thead>
      <tbody>
        <template v-for="entry in entries" :key="entry.key">
          <tr v-if="'row' in entry" class="law-inventory-row" :aria-rowindex="entry.index + 2"
            :aria-selected="selectable ? selection.has(entry.row.iri) : undefined">
            <td v-if="selectable" role="gridcell" aria-colindex="1" class="law-inventory-selection-cell">
              <input type="checkbox" :aria-label="t('inventory.selectRow', { name: entry.row.label })"
                :checked="selection.has(entry.row.iri)" data-grid-column="-1" :tabindex="tabIndex(entry.index, -1)"
                @change="emit('toggleRow', entry.row.iri)">
            </td>
            <td v-for="(column, index) in columns" :key="column.id" role="gridcell" :aria-colindex="index + 1 + columnOffset"
              :data-grid-column="column.id === 'name' ? undefined : index"
              :tabindex="column.id === 'name' ? undefined : tabIndex(entry.index, index)"
              :title="entry.cells[index]" :data-frozen="column.id === sticky || undefined"
              :data-editing="editing?.iri === entry.row.iri && editing.columnId === column.id || undefined"
              @dblclick="column.id !== 'name' && startEditing(entry.index, index)">
              <RouterLink v-if="column.id === 'name'" :to="{name:'element', query:{iri:entry.row.iri}}" :data-grid-column="index"
                :tabindex="tabIndex(entry.index, index)" class="law-inventory-cell-content law-inventory-name">{{ entry.cells[index] }}</RouterLink>
              <span v-else-if="column.id === 'type'" class="law-inventory-cell-content">
                <span class="law-inventory-type">
                  <img v-if="typeGlyphs.get(entry.row.type)" :src="typeGlyphs.get(entry.row.type)" width="15" height="15"
                    alt="" decoding="async" referrerpolicy="no-referrer">
                  <span>{{ entry.cells[index] }}</span>
                </span>
              </span>
              <code v-else-if="column.id === 'iri'" class="law-inventory-cell-content"
                :class="{ 'law-inventory-iri': !entry.row.notation }"><bdi dir="ltr">{{ entry.row.notation || entry.cells[index] }}</bdi></code>
              <span v-else class="law-inventory-cell-content">{{ entry.cells[index] }}</span>
              <InventoryCellEditor v-if="editing?.iri === entry.row.iri && editing.columnId === column.id"
                :field="editing.field" :iri="entry.row.iri" :column-id="column.id"
                @complete="completeEditing" @dismiss="editing = undefined" />
            </td>
          </tr>
          <tr v-else class="law-inventory-spacer" aria-hidden="true">
            <td :colspan="columnCount" :height="entry.height"></td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
  <p v-if="editable" :id="editHintId" class="law-inventory-edit-hint">
    {{ t('inventory.editHint') }} <span v-if="selectable">{{ t('inventory.selectionHint') }}</span>
  </p>
</template>
