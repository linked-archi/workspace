<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useWorkspace } from '../../app/context';
import { useCount } from '../../app/formats';
import { imageUrl } from '../../app/image-url';
import type { ElementRow } from '../../sources/model-source';
import { useSessionStore } from '../../stores/session';
import type { ViewDraft } from '../../model/view-draft';
import CreateViewDialog from '../diagrams/CreateViewDialog.vue';
import InventoryActiveFilters from './InventoryActiveFilters.vue';
import InventoryBulkEdit from './InventoryBulkEdit.vue';
import InventoryColumns from './InventoryColumns.vue';
import InventoryFacetGroup from './InventoryFacetGroup.vue';
import InventoryFilterPicker from './InventoryFilterPicker.vue';
import InventoryGrid from './InventoryGrid.vue';
import InventorySavedViews from './InventorySavedViews.vue';
import InventorySpreadsheetImport from './InventorySpreadsheetImport.vue';
import InventoryTypeOptions from './InventoryTypeOptions.vue';
import { flattenInventoryTypes, matchesFilterText, visibleInventoryTypes, type InventoryFilterRequest } from './inventory-filter-choices';

const { config, t } = useWorkspace();
const session = useSessionStore();
// The counts of the list and of the filters are written as the account's settings say (Req 15.3).
const count = useCount();
const route = useRoute();
const name = ref('');
const type = ref('');
type Panel = 'filters' | 'columns' | 'views' | 'spreadsheet' | 'create';
const panel = ref<Panel>();
const filterRequest = shallowRef<InventoryFilterRequest>({ kind: 'all' });
let panelOpener: HTMLElement | undefined;
const railOpen = ref(false);
const typeSearch = ref('');
const tagSearch = ref('');
const showSpreadsheetImport = ref(false);
const selecting = ref(false);
const selection = shallowRef<ReadonlySet<string>>(new Set());
const bulkRows = shallowRef<readonly ElementRow[]>();
const bulkButton = ref<HTMLButtonElement>();
const draftView = shallowRef<ViewDraft>();
const viewButton = ref<HTMLButtonElement>();
const columnPanelId = useId();
const savedViewsPanelId = useId();
const spreadsheetPanelId = useId();
const filterPanelId = useId();
const filterRailId = useId();
const filterButton = ref<HTMLButtonElement>();
const spreadsheetButton = ref<HTMLButtonElement>();
const tagGroupId = useId();
const searchInput = ref<HTMLInputElement>();
const hasFacets = computed(() => !!(session.typeFacets.length || session.inventoryStatuses.length
  || session.lifecycleStages.length || session.tagGroups.length || session.relationTypes.length
  || session.relationFilters.length || session.inventorySources.length || session.validation));
const hasFilterChoices = computed(() => hasFacets.value || session.inventoryFilterFields.length > 0);
const longTypeList = computed(() => flattenInventoryTypes(session.typeFacets.flatMap(group => group.types)).length > 12);
const visibleTypeFacets = computed(() => {
  const selected = new Set(session.selectedTypes);
  const query = typeSearch.value.trim().toLocaleLowerCase();
  return session.typeFacets.flatMap(group => {
    const types = matchesFilterText(query, group.label) ? group.types : visibleInventoryTypes(group.types, query, selected);
    if (!types.length) return [];
    return [{
      label: group.label || t('inventory.otherTypes'), key: group.types[0].iri, types,
      expanded: !!query || !longTypeList.value || flattenInventoryTypes(types).some(type => selected.has(type.iri)),
    }];
  });
});
const longTagList = computed(() => session.tagGroups.reduce((count, group) => count + group.tags.length, 0) > 12);
const visibleTagGroups = computed(() => {
  const query = tagSearch.value.trim().toLocaleLowerCase();
  const selected = new Set(session.selectedTags);
  return session.tagGroups.flatMap(group => {
    const tags = matchesFilterText(query, group.label) ? group.tags : group.tags.filter(tag =>
      selected.has(tag.iri) || matchesFilterText(query, tag.label, tag.iri));
    return tags.length ? [{ ...group, tags }] : [];
  });
});
const resetKey = computed(() => JSON.stringify([
  session.openModel?.ref.iri, session.search, session.selectedTypes, session.relationFilters,
  session.selectedLifecycleStages, session.findingsOnly, session.selectedFindingSeverities, session.selectedOrigins,
  session.selectedTags, session.selectedStatuses, session.propertyFilters,
]));
const fields = computed(() => session.inventoryFields.map(field => ({ id: field.path, label: field.label })));
const columns = computed(() => {
  const available = new Map([
    { id: 'name', label: t('inventory.name') },
    { id: 'type', label: t('inventory.type') },
    { id: 'iri', label: t('inventory.iri') },
    ...fields.value,
  ].map(column => [column.id, column]));
  const visible = session.inventoryView.order.flatMap(id => {
    const column = available.get(id);
    return column ? [column] : [];
  });
  const frozen = visible.findIndex(column => column.id === session.inventoryView.frozen);
  if (frozen > 0) visible.unshift(...visible.splice(frozen, 1));
  return visible;
});
const visibleSort = computed(() => {
  const sort = session.inventoryView.sort;
  return sort && columns.value.some(column => column.id === sort.id) ? sort : undefined;
});
const rows = computed(() => {
  const sort = visibleSort.value;
  if (!sort) return session.rows;
  const direction = sort.direction === 'ascending' ? 1 : -1;
  // Read one sort value per result. The grid reads other property values only for rendered rows.
  return session.rows.map(row => ({ row, key: cellValue(row, sort.id) }))
    .sort((a, b) => a.key && b.key ? direction * a.key.localeCompare(b.key) : Number(!a.key) - Number(!b.key))
    .map(({ row }) => row);
});
const editable = computed(() => session.canWrite && !!session.editor);
const selectable = computed(() => editable.value && selecting.value);
const typeGlyphs = computed(() => new Map(
  [...session.typeLabels.keys()].map(type => [type, imageUrl(session.typeAppearance(type).glyph)]),
));
const allowSpreadsheetImport = computed(() => config.features.import && editable.value);
const allowSpreadsheetExport = computed(() => config.features.export && !!session.editor);

watch(rows, current => {
  if (!selection.value.size) return;
  const kept = current.filter(row => selection.value.has(row.iri));
  if (kept.length !== selection.value.size) {
    selection.value = new Set(kept.map(row => row.iri));
    bulkRows.value = undefined;
  }
});

watch([() => session.openModel, editable], () => {
  exitSelection();
  if (showSpreadsheetImport.value) closeSpreadsheetImport();
  if (draftView.value) closeViewDialog();
});

watch(() => session.openModel, () => {
  const root = searchInput.value?.getRootNode();
  const active = root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
  closePanel(active === panelOpener || !!active?.closest('.law-inventory-overlay-anchor'));
  railOpen.value = false;
  typeSearch.value = '';
  tagSearch.value = '';
});

function exitSelection() {
  selecting.value = false;
  selection.value = new Set();
  bulkRows.value = undefined;
}

function toggleSelectionMode() {
  if (selecting.value) exitSelection();
  else selecting.value = true;
}

function toggleRow(iri: string) {
  if (!selectable.value) return;
  const next = new Set(selection.value);
  if (next.has(iri)) next.delete(iri);
  else next.add(iri);
  selection.value = next;
}

function toggleAll(selected: boolean) {
  if (!selectable.value) return;
  selection.value = new Set(selected ? rows.value.map(row => row.iri) : []);
}

function openBulkEdit() {
  if (selectable.value && selection.value.size > 1) {
    bulkRows.value = rows.value.filter(row => selection.value.has(row.iri));
  }
}

function closeBulkEdit() {
  bulkRows.value = undefined;
  void nextTick(() => bulkButton.value?.focus());
}

function closeSpreadsheetImport() {
  showSpreadsheetImport.value = false;
  void nextTick(() => (spreadsheetButton.value ?? searchInput.value)?.focus());
}

async function openViewDialog() {
  if (!selectable.value || !selection.value.size || session.busy) return;
  const selected = rows.value.filter(row => selection.value.has(row.iri)).map(row => row.iri);
  let draft: ViewDraft | undefined;
  await session.act(() => { draft = session.prepareInventoryView(selected); });
  draftView.value = draft;
}

function closeViewDialog() {
  draftView.value = undefined;
  void nextTick(() => (viewButton.value ?? searchInput.value)?.focus());
}

function cellValue(row: ElementRow, column: string): string {
  if (column === 'name') return row.label;
  if (column === 'type') return session.typeLabels.get(row.type) ?? row.type;
  if (column === 'iri') return row.iri;
  return session.inventoryValue(row, column);
}

function toggleColumn(id: string) {
  const { order } = session.inventoryView;
  session.inventoryView.order = order.includes(id) ? order.filter(column => column !== id) : [...order, id];
}

function moveColumn(id: string, step: -1 | 1) {
  const frozen = session.inventoryView.frozen;
  const index = columns.value.findIndex(column => column.id === id);
  const beside = columns.value[index + step];
  if (index < 0 || id === frozen || !beside || beside.id === frozen) return;
  const order = [...session.inventoryView.order];
  const first = order.indexOf(id), second = order.indexOf(beside.id);
  [order[first], order[second]] = [order[second], order[first]];
  session.inventoryView.order = order;
}

function openPanel(next: Panel, opener: HTMLElement) {
  panelOpener = opener;
  panel.value = next;
}

function togglePanel(next: Panel, event: MouseEvent) {
  if (panel.value === next) closePanel();
  else openPanel(next, event.currentTarget as HTMLElement);
}

function openFilter(request: InventoryFilterRequest, opener: HTMLElement) {
  filterRequest.value = request;
  openPanel('filters', opener);
}

function toggleFilters(event: MouseEvent) {
  if (panel.value === 'filters' && filterRequest.value.kind === 'all') closePanel();
  else openFilter({ kind: 'all' }, event.currentTarget as HTMLElement);
}

function closePanel(restore = true) {
  if (!panel.value) return;
  const opener = panelOpener;
  panel.value = undefined;
  panelOpener = undefined;
  if (restore) void nextTick(() => (opener?.isConnected ? opener : filterButton.value ?? searchInput.value)?.focus());
}

function dismissPanel(event: PointerEvent) {
  if (!(event.target instanceof Element)) return;
  if (!event.target.closest('.law-inventory-toolbar-area,.law-inventory-facets')) closePanel(false);
}

function escapePanel(event: KeyboardEvent) {
  if (!panel.value) return;
  event.preventDefault();
  event.stopPropagation();
  closePanel();
}

function focusSearch() {
  closePanel(false);
  searchInput.value?.focus();
}

function clearFacetSearches() {
  typeSearch.value = '';
  tagSearch.value = '';
  focusSearch();
}

function importSpreadsheet() {
  closePanel(false);
  showSpreadsheetImport.value = true;
}

watch([() => session.openModel, () => route.query], ([opened, query]) => {
  if (!opened || route.name !== 'inventory') return;
  if (query.type === undefined && query.findings === undefined) return;
  const types = Array.isArray(query.type) ? query.type : [query.type];
  session.selectedTypes = [...new Set(types.filter((type): type is string => !!type))];
  session.setInventoryFindings(query.findings === '1' && !!session.validation);
  session.search = '';
}, { immediate: true });

watch(() => session.types, types => {
  if (!types.some(item => item.iri === type.value)) type.value = types[0]?.iri ?? '';
}, { immediate: true });

async function create() {
  await session.create(type.value, name.value);
  if (!session.actionError) {
    name.value = '';
    closePanel();
  }
}

function exportRows(format: 'csv' | 'xlsx') {
  const visible = columns.value;
  const table = [visible.map(column => column.label), ...rows.value.map(row => visible.map(column => cellValue(row, column.id)))];
  closePanel();
  return session.exportInventory(format, table);
}

function clearTypes() {
  session.selectedTypes = [];
  searchInput.value?.focus();
}
</script>

<template>
  <section class="law-wide law-inventory-region" @pointerdown="dismissPanel">
    <div class="law-screen law-wide law-inventory-layout" :class="{ 'law-inventory-with-facets': hasFacets }">
      <div class="law-inventory-toolbar-area" @keydown.esc="escapePanel">
        <div class="law-heading law-inventory-heading">
          <div class="law-inventory-title">
            <h1 tabindex="-1">{{ t('inventory.title') }}</h1>
            <p class="law-lede" role="status" aria-live="polite">
              {{ session.rows.length === session.inventoryTotal
                ? t('inventory.results', { count: count(session.rows.length) })
                : t('inventory.filteredResults', { count: count(session.rows.length), total: count(session.inventoryTotal) }) }}
            </p>
          </div>
          <button v-if="session.savedInventoryViewsStatus !== 'unavailable'" type="button" class="law-inventory-view-button"
            :aria-expanded="panel === 'views'" :title="session.activeInventoryView?.name"
            :aria-controls="panel === 'views' ? savedViewsPanelId : undefined" @click="togglePanel('views', $event)">
            {{ session.activeInventoryView ? t('inventory.currentView', { name: session.activeInventoryView.name }) : t('inventory.savedViews') }}
            <small v-if="session.activeInventoryView?.modified">{{ t('inventory.viewModified') }}</small>
          </button>
        </div>
        <div class="law-filters law-inventory-toolbar">
          <div class="law-inventory-query">
            <input ref="searchInput" v-model="session.search" type="search" autocomplete="off"
              :aria-label="t('inventory.search')" :placeholder="t('inventory.searchPlaceholder')">
            <button v-if="hasFilterChoices" ref="filterButton" type="button" class="law-inventory-add-filter"
              aria-haspopup="dialog" :aria-expanded="panel === 'filters' && filterRequest.kind === 'all'"
              :aria-controls="panel === 'filters' ? filterPanelId : undefined" @click="toggleFilters">
              {{ t('inventory.addFilter') }}
            </button>
          </div>
          <div class="law-actions">
            <button v-if="hasFacets" class="law-inventory-mobile-filter-toggle" type="button" :aria-expanded="railOpen"
              :aria-controls="filterRailId" @click="railOpen = !railOpen; closePanel(false)">{{ t('inventory.filtersButton') }}</button>
            <button type="button" :aria-expanded="panel === 'columns'" :aria-controls="panel === 'columns' ? columnPanelId : undefined"
              @click="togglePanel('columns', $event)">{{ t('inventory.columns') }}</button>
            <button v-if="editable" type="button" :aria-pressed="selectable" @click="toggleSelectionMode">
              {{ t('inventory.selectRows') }}
            </button>
            <button v-if="allowSpreadsheetImport || allowSpreadsheetExport" ref="spreadsheetButton" type="button"
              :aria-expanded="panel === 'spreadsheet'" :aria-controls="panel === 'spreadsheet' ? spreadsheetPanelId : undefined"
              @click="togglePanel('spreadsheet', $event)">{{ t('inventory.spreadsheetActions') }}</button>
            <button class="law-primary" :aria-expanded="panel === 'create'" @click="togglePanel('create', $event)"
              :disabled="!session.canWrite || !session.editor">{{ t('action.create') }}</button>
          </div>
        </div>
        <InventoryActiveFilters @cleared="clearFacetSearches" @search="focusSearch" @edit="openFilter" />
        <div v-if="panel" class="law-inventory-overlay-anchor">
          <InventoryFilterPicker v-if="panel === 'filters'" :panel-id="filterPanelId" :request="filterRequest" @close="closePanel()" />
          <InventoryColumns v-else-if="panel === 'columns'" class="law-inventory-popover law-inventory-settings"
            :panel-id="columnPanelId" :fields="fields" :columns="columns"
            :widths="session.inventoryView.widths" :sort="visibleSort" :frozen="session.inventoryView.frozen"
            @toggle="toggleColumn" @move="moveColumn" @resize="(id, width) => session.inventoryView.widths[id] = width"
            @sort="sort => session.inventoryView.sort = sort" @freeze="id => session.inventoryView.frozen = id" />
          <InventorySavedViews v-else-if="panel === 'views'" class="law-inventory-popover law-inventory-settings"
            :panel-id="savedViewsPanelId" @close="closePanel()" />
          <section v-else-if="panel === 'spreadsheet'" :id="spreadsheetPanelId"
            class="law-panel law-inventory-popover law-inventory-spreadsheet"
            :aria-label="t('inventory.spreadsheetActions')">
            <button v-if="allowSpreadsheetImport" type="button" aria-haspopup="dialog" :disabled="session.busy"
              @click="importSpreadsheet">{{ t('inventory.importAction') }}</button>
            <template v-if="allowSpreadsheetExport">
              <button type="button" :disabled="session.busy" @click="exportRows('csv')">{{ t('action.export') }}</button>
              <button type="button" :disabled="session.busy" @click="exportRows('xlsx')">{{ t('action.exportExcel') }}</button>
            </template>
          </section>
          <form v-else class="law-panel law-inventory-popover law-inventory-create" @submit.prevent="create">
            <label>{{ t('inventory.name') }}<input v-model="name" required></label>
            <label>{{ t('inventory.type') }}
              <select v-model="type" :aria-label="t('inventory.type')">
                <option v-for="item in session.types" :key="item.iri" :value="item.iri">{{ item.label }}</option>
              </select>
            </label>
            <button type="submit" :disabled="session.busy">{{ t('action.create') }}</button>
          </form>
        </div>
      </div>
      <aside v-if="hasFacets" :id="filterRailId" class="law-inventory-facets"
        :class="{ 'law-inventory-facets-open': railOpen }" :aria-label="t('inventory.filters')">
        <h2 class="law-inventory-facets-heading">{{ t('inventory.filtersButton') }}</h2>
        <InventoryFacetGroup v-if="session.typeFacets.length" :label="t('inventory.type')">
          <input v-if="longTypeList" v-model="typeSearch" type="search" class="law-inventory-facet-search" autocomplete="off"
            :aria-label="t('inventory.searchTypes')" :placeholder="t('inventory.searchTypes')">
          <details v-for="group in visibleTypeFacets" :key="group.key" class="law-inventory-type-group" :open="group.expanded">
            <summary>{{ group.label }}</summary>
            <InventoryTypeOptions v-model="session.selectedTypes" :options="group.types" />
          </details>
          <p v-if="!visibleTypeFacets.length" class="law-muted" role="status">{{ t('inventory.noFilterValues') }}</p>
          <button v-if="session.selectedTypes.length" type="button" @click="clearTypes">
            {{ t('inventory.clearTypes') }}
          </button>
        </InventoryFacetGroup>
        <InventoryFacetGroup v-if="session.lifecycleStages.length" :label="t('inventory.lifecycleStage')">
          <label v-for="stage in session.lifecycleStages" :key="stage.iri">
            <input v-model="session.selectedLifecycleStages" type="checkbox" :value="stage.iri">
            <span>{{ stage.label }}</span>
            <span class="law-inventory-facet-count">{{ count(stage.count) }}</span>
          </label>
        </InventoryFacetGroup>
        <InventoryFacetGroup v-if="session.tagGroups.length" :label="t('inventory.tags')">
          <input v-if="longTagList" v-model="tagSearch" type="search" class="law-inventory-facet-search" autocomplete="off"
            :aria-label="t('inventory.searchTags')" :placeholder="t('inventory.searchTags')">
          <div v-for="(group, index) in visibleTagGroups" :key="group.iri" class="law-inventory-facet-group"
            role="group" :aria-labelledby="`${tagGroupId}-${index}`">
            <h2 :id="`${tagGroupId}-${index}`">{{ group.iri ? group.label : t('inventory.ungroupedTags') }}</h2>
            <label v-for="tag in group.tags" :key="tag.iri">
              <input v-model="session.selectedTags" type="checkbox" :value="tag.iri">
              <span>{{ tag.label }}</span>
              <span class="law-inventory-facet-count">{{ count(tag.count) }}</span>
            </label>
          </div>
          <p v-if="!visibleTagGroups.length" class="law-muted" role="status">{{ t('inventory.noFilterValues') }}</p>
        </InventoryFacetGroup>
        <InventoryFacetGroup v-if="session.inventoryStatuses.length" :label="t('inventory.status')">
          <label v-for="status in session.inventoryStatuses" :key="status.iri">
            <input v-model="session.selectedStatuses" type="checkbox" :value="status.iri">
            <span>{{ status.label }}</span>
            <span class="law-inventory-facet-count">{{ count(status.count) }}</span>
          </label>
        </InventoryFacetGroup>
        <InventoryFacetGroup v-if="session.validation" :label="t('validation.title')">
          <label>
            <input :checked="session.findingsOnly" type="checkbox"
              @change="session.setInventoryFindings(($event.target as HTMLInputElement).checked)">
            {{ t('inventory.withFindings') }}
          </label>
          <template v-if="session.findingsOnly">
            <label v-for="{ severity, count: found } in session.inventoryFindingSeverities" :key="severity">
              <input v-model="session.selectedFindingSeverities" type="checkbox" :value="severity">
              <span>{{ severity }}</span>
              <span class="law-inventory-facet-count">{{ count(found) }}</span>
            </label>
          </template>
        </InventoryFacetGroup>
        <InventoryFacetGroup v-if="session.relationTypes.length" :label="t('inventory.relation')">
          <button type="button" aria-haspopup="dialog"
            :aria-expanded="panel === 'filters' && filterRequest.kind === 'relationships'"
            @click="openFilter({ kind: 'relationships' }, $event.currentTarget as HTMLElement)">
            {{ t('inventory.addRelationFilter') }}
          </button>
        </InventoryFacetGroup>
        <InventoryFacetGroup v-if="session.inventorySources.length" :label="t('inventory.source')">
          <label v-for="source in session.inventorySources" :key="source.iri">
            <input v-model="session.selectedOrigins" type="checkbox" :value="source.iri">
            <span>{{ source.label }}</span>
            <span class="law-inventory-facet-count">{{ count(source.count) }}</span>
          </label>
        </InventoryFacetGroup>
      </aside>
      <div class="law-inventory-results">
        <div v-if="selectable" class="law-inventory-selection-bar">
          <span role="status">{{ t('inventory.selectedRows', { count: selection.size }) }}</span>
          <button ref="bulkButton" type="button" aria-haspopup="dialog" :disabled="selection.size < 2 || session.busy"
            @click="openBulkEdit">{{ t('inventory.bulkEditAction') }}</button>
          <button v-if="config.features.diagrams" ref="viewButton" type="button" aria-haspopup="dialog"
            :disabled="!selection.size || session.busy" @click="openViewDialog">{{ t('diagrams.createAction') }}</button>
        </div>
        <InventoryGrid :rows="rows" :columns="columns" :widths="session.inventoryView.widths" :sort="visibleSort"
          :frozen="session.inventoryView.frozen" :cell-value="cellValue" :reset-key="resetKey"
          :type-glyphs="typeGlyphs"
          :edit-field="session.inventoryEditField" :model="session.openModel" :editable="editable"
          :selectable="selectable" :selection="selection" @toggle-row="toggleRow" @toggle-all="toggleAll" />
        <InventoryBulkEdit v-if="bulkRows" :rows="bulkRows" @close="closeBulkEdit" />
        <InventorySpreadsheetImport v-if="showSpreadsheetImport" @close="closeSpreadsheetImport" />
        <CreateViewDialog v-if="draftView" :draft="draftView" @close="closeViewDialog" />
      </div>
    </div>
  </section>
</template>
