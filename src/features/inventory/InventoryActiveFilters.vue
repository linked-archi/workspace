<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import type { InventoryFilterRequest, InventoryFacet } from './inventory-filter-choices';

const emit = defineEmits<{
  cleared: [];
  search: [];
  edit: [request: InventoryFilterRequest, opener: HTMLElement];
}>();
const { t } = useWorkspace();
const session = useSessionStore();
const list = ref<HTMLUListElement>();

interface FilterChip {
  key: string;
  label: string;
  /** No element of the open model can meet the filter (Req 6.7). */
  empty: boolean;
  request?: InventoryFilterRequest;
  removeLabel?: string;
  remove(): void;
}

const chips = computed(() => {
  const active: FilterChip[] = [];
  const empty = session.emptyInventoryFilters;
  // `condition` is the name that the session has for the filter, where it checks whether the model can meet it.
  function add(key: string, label: string, remove: () => void, request?: InventoryFilterRequest, removeLabel?: string,
    condition = key) {
    active.push({ key, label, empty: empty.has(condition), remove, request, removeLabel });
  }
  if (session.search.trim()) {
    add('search', t('inventory.facetChip', { facet: t('inventory.search'), value: session.search.trim() }),
      () => { session.search = ''; });
  }
  const groups = [
    { key: 'type', facet: t('inventory.type'), values: session.selectedTypes, labels: session.typeLabels },
    { key: 'lifecycle', facet: t('inventory.lifecycleStage'), values: session.selectedLifecycleStages },
    { key: 'tag', facet: t('inventory.tags'), values: session.selectedTags },
    { key: 'status', facet: t('inventory.status'), values: session.selectedStatuses },
    { key: 'source', facet: t('inventory.source'), values: session.selectedOrigins },
  ] satisfies { key: InventoryFacet; facet: string; values: string[]; labels?: ReadonlyMap<string, string> }[];
  for (const { key, facet, values, labels } of groups) {
    for (const [index, iri] of values.entries()) {
      const value = labels?.get(iri) ?? session.labelOf(iri);
      add(`${key}:${iri}`, t('inventory.facetChip', { facet, value }), () => { values.splice(index, 1); },
        { kind: 'facet', facet: key, value: iri });
    }
  }
  if (session.findingsOnly) {
    if (session.selectedFindingSeverities.length) {
      for (const [index, severity] of session.selectedFindingSeverities.entries()) {
        add(`finding:${severity}`, t('inventory.facetChip', { facet: t('validation.title'), value: severity }),
          () => { session.selectedFindingSeverities.splice(index, 1); }, { kind: 'facet', facet: 'findings', value: severity });
      }
    } else {
      add('findings', t('inventory.withFindings'), () => session.setInventoryFindings(false),
        { kind: 'facet', facet: 'findings', value: '' });
    }
  }
  for (const [index, filter] of session.relationFilters.entries()) {
    const type = session.relationTypes.find(option => option.iri === filter.typeIri);
    const relation = type?.label ?? session.labelOf(filter.typeIri);
    const target = type?.[filter.target.kind].find(option => option.iri === filter.target.iri)?.label
      ?? session.labelOf(filter.target.iri);
    add(`relation:${JSON.stringify(filter)}`, `${relation} → ${target}`,
      () => { session.relationFilters.splice(index, 1); }, { kind: 'relation', filter },
      t('inventory.removeRelationFilter', { relation, target }), `relation:${index}`);
  }
  for (const [index, filter] of session.propertyFilters.entries()) {
    const field = session.inventoryFilterFields.find(option => option.path === filter.path)?.label ?? session.labelOf(filter.path);
    const test = t(`inventory.filterTest.${filter.test}`);
    const label = 'value' in filter
      ? t('inventory.propertyValueChip', {
        field, test, value: filter.test === 'is' ? session.inventoryFilterValueLabel(filter.value) : filter.value,
      })
      : t('inventory.propertyChip', { field, test });
    add(`property:${JSON.stringify(filter)}`, label, () => { session.propertyFilters.splice(index, 1); },
      { kind: 'property', filter }, undefined, `property:${index}`);
  }
  return active;
});
// A filter that the model cannot meet gives an empty list, or adds nothing to it. The line says which ones do.
const emptyFilters = computed(() => chips.value.filter(chip => chip.empty).map(chip => chip.label).join('; '));

async function remove(chip: FilterChip, index: number) {
  chip.remove();
  await nextTick();
  const buttons = list.value?.querySelectorAll<HTMLButtonElement>('[data-remove-filter]');
  if (buttons?.length) buttons[Math.min(index, buttons.length - 1)].focus();
  else emit('cleared');
}

function edit(chip: FilterChip, event: MouseEvent) {
  if (chip.request) emit('edit', chip.request, event.currentTarget as HTMLElement);
  else emit('search');
}

function clear() {
  session.clearInventoryFilters();
  emit('cleared');
}
</script>

<template>
  <div v-if="chips.length" class="law-inventory-active-filters">
    <ul ref="list" :aria-label="t('inventory.activeFilters')">
      <li v-for="(chip, index) in chips" :key="chip.key" class="law-inventory-filter-chip"
        :class="{ 'law-inventory-filter-chip-empty': chip.empty }">
        <button type="button" :aria-label="t('inventory.editFilter', { filter: chip.label })"
          :title="chip.label" @click="edit(chip, $event)">{{ chip.label }}</button>
        <button type="button" data-remove-filter
          :aria-label="chip.removeLabel ?? t('inventory.removeFilter', { filter: chip.label })"
          @click="remove(chip, index)">×</button>
      </li>
    </ul>
    <button type="button" class="law-inventory-clear-filters" @click="clear">{{ t('inventory.clearFilters') }}</button>
    <p v-if="emptyFilters" class="law-inventory-empty-filters" role="status">{{ t('inventory.emptyFilters', { filters: emptyFilters }) }}</p>
  </div>
</template>
