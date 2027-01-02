<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import { useCount } from '../../app/formats';
import type { InventoryPropertyFilter, InventoryRelationFilter } from '../../sources/model-source';
import { useSessionStore } from '../../stores/session';
import { facetLabels, flattenInventoryTypes, matchesFilterText, type InventoryFacet, type InventoryFilterRequest } from './inventory-filter-choices';

const props = defineProps<{ panelId: string; request: InventoryFilterRequest }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useWorkspace();
const session = useSessionStore();
const count = useCount();

type Step =
  | { kind: 'browse' }
  | { kind: 'facet'; facet: InventoryFacet }
  | { kind: 'relation'; iri: string }
  | { kind: 'property'; path: string };
interface Choice {
  key: string;
  label: string;
  detail?: string;
  search?: string;
  count?: number;
  selected?: boolean;
  disabled?: boolean;
  choose(): void;
}

const step = shallowRef<Step>({ kind: 'browse' });
const query = ref('');
const propertyTest = ref<InventoryPropertyFilter['test']>('any');
const propertyText = ref('');
const targetKind = ref<InventoryRelationFilter['target']['kind']>('element');
const input = ref<HTMLInputElement>();
const condition = ref<HTMLSelectElement>();
const list = ref<HTMLUListElement>();
const tests = ['any', 'is', 'contains', 'none'] as const;
const limit = 50;

const editing = computed(() => props.request.kind === 'facet' || props.request.kind === 'property' || props.request.kind === 'relation');
const facets = computed(() => {
  const tags = new Map(session.tagGroups.flatMap(group => group.tags).map(tag => [tag.iri, tag]));
  return {
    type: flattenInventoryTypes(session.typeFacets.flatMap(group => group.types)),
    lifecycle: session.lifecycleStages,
    tag: [...tags.values()],
    status: session.inventoryStatuses,
    source: session.inventorySources,
    findings: session.validation
      ? [{ iri: '', label: t('inventory.withFindings') }, ...session.inventoryFindingSeverities.map(({ severity, count }) => ({
        iri: severity, label: severity, count,
      }))]
      : [],
  };
});
const facetValues = computed(() => ({
  type: session.selectedTypes,
  lifecycle: session.selectedLifecycleStages,
  tag: session.selectedTags,
  status: session.selectedStatuses,
  source: session.selectedOrigins,
}));
const title = computed(() => {
  const current = step.value;
  if (current.kind === 'facet') return t(facetLabels[current.facet]);
  if (current.kind === 'relation') return session.relationTypes.find(option => option.iri === current.iri)?.label ?? session.labelOf(current.iri);
  if (current.kind === 'property') return session.inventoryFilterFields.find(field => field.path === current.path)?.label ?? session.labelOf(current.path);
  return t(props.request.kind === 'relationships' ? 'inventory.chooseRelationship' : 'inventory.filterPicker');
});
const searchLabel = computed(() => {
  if (step.value.kind === 'browse') return t('inventory.findFilter');
  if (step.value.kind === 'relation') return t('inventory.findTarget');
  return t('inventory.searchFilterValues');
});
const showsSearch = computed(() => step.value.kind !== 'property' || propertyTest.value === 'is');

function go(next: Step, search = '') {
  step.value = next;
  query.value = search;
  void nextTick(() => (input.value ?? condition.value)?.focus());
}

watch(() => props.request, request => {
  propertyTest.value = request.kind === 'property' ? request.filter.test : 'any';
  propertyText.value = request.kind === 'property' && request.filter.test === 'contains' ? request.filter.value : '';
  targetKind.value = request.kind === 'relation' ? request.filter.target.kind : 'element';
  if (request.kind === 'facet') go({ kind: 'facet', facet: request.facet });
  else if (request.kind === 'relation') go({ kind: 'relation', iri: request.filter.typeIri });
  else if (request.kind === 'property') go({ kind: 'property', path: request.filter.path });
  else go({ kind: 'browse' });
}, { immediate: true });

function applyFacet(facet: InventoryFacet, value: string) {
  const previous = props.request.kind === 'facet' ? props.request.value : undefined;
  if (facet === 'findings') {
    const severity = session.inventoryFindingSeverities.find(option => option.severity === value)?.severity;
    const selected = session.selectedFindingSeverities.filter(option => option !== previous);
    session.setInventoryFindings(true, severity ? [...new Set([...selected, severity])] : []);
  } else {
    const values = facetValues.value[facet];
    const index = previous === undefined ? -1 : values.indexOf(previous);
    if (index >= 0) values.splice(index, 1, value);
    else if (!values.includes(value)) values.push(value);
  }
  emit('close');
}

function duplicate<T>(values: readonly T[], next: T, original?: T): boolean {
  const key = JSON.stringify(next);
  return key !== JSON.stringify(original) && values.some(value => JSON.stringify(value) === key);
}

function applyClause<T>(values: T[], next: T, original?: T) {
  if (duplicate(values, next, original)) return;
  // An opened search and the quick facets can replace the arrays. Only edit a clause that is still applied.
  const index = original === undefined ? values.length
    : values.findIndex(value => JSON.stringify(value) === JSON.stringify(original));
  if (index >= 0) values.splice(index, 1, next);
  emit('close');
}

const propertyDraft = computed<InventoryPropertyFilter | undefined>(() => {
  if (step.value.kind !== 'property' || propertyTest.value === 'is') return;
  const path = step.value.path;
  if (propertyTest.value === 'contains') {
    const value = propertyText.value.trim();
    return value ? { path, test: 'contains', value } : undefined;
  }
  return { path, test: propertyTest.value };
});

function applyProperty(filter: InventoryPropertyFilter) {
  applyClause(session.propertyFilters, filter, props.request.kind === 'property' ? props.request.filter : undefined);
}

const search = computed(() => query.value.trim().toLocaleLowerCase());
const choices = computed<Choice[]>(() => {
  const current = step.value;
  const request = props.request;
  if (current.kind === 'browse') {
    const relations: Choice[] = session.relationTypes.map(({ iri, label }) => ({
      key: 'relation:' + iri, label, detail: t('inventory.relation'), search: iri,
      choose: () => { targetKind.value = 'element'; go({ kind: 'relation', iri }); },
    }));
    if (request.kind === 'relationships') return relations;
    const properties: Choice[] = session.inventoryFilterFields.map(({ path, label }) => ({
      key: 'property:' + path, label, detail: t('inventory.filterField'), search: path,
      choose: () => { propertyTest.value = 'any'; propertyText.value = ''; go({ kind: 'property', path }); },
    }));
    return [
      ...(Object.keys(facetLabels) as InventoryFacet[]).flatMap(facet => {
        const values = facets.value[facet];
        if (!values.length) return [];
        return [{
          key: 'facet:' + facet, label: t(facetLabels[facet]), detail: t('inventory.facetChoice'),
          search: values.map(option => option.label + ' ' + option.iri).join(' '),
          choose: () => go({ kind: 'facet', facet }, values.some(option =>
            matchesFilterText(search.value, option.label, option.iri)) ? query.value : ''),
        }];
      }),
      ...relations, ...properties,
    ];
  }
  if (current.kind === 'facet') {
    const facet = current.facet;
    const selected = facet === 'findings'
      ? session.findingsOnly ? session.selectedFindingSeverities.length ? session.selectedFindingSeverities : [''] : []
      : facetValues.value[facet];
    const previous = request.kind === 'facet' ? request.value : undefined;
    return facets.value[facet].map(option => ({
      key: option.iri, label: option.label, search: option.iri,
      count: 'count' in option ? option.count : undefined,
      selected: selected.includes(option.iri),
      disabled: selected.includes(option.iri) && option.iri !== previous,
      choose: () => applyFacet(facet, option.iri),
    }));
  }
  if (current.kind === 'relation') {
    const options = session.relationTypes.find(option => option.iri === current.iri)?.[targetKind.value] ?? [];
    const previous = request.kind === 'relation' ? request.filter : undefined;
    return options.map(option => {
      const filter: InventoryRelationFilter = { typeIri: current.iri, target: { kind: targetKind.value, iri: option.iri } };
      return {
        key: option.iri, label: option.label, search: option.iri,
        selected: JSON.stringify(previous) === JSON.stringify(filter),
        disabled: duplicate(session.relationFilters, filter, previous),
        choose: () => applyClause(session.relationFilters, filter, previous),
      };
    });
  }
  if (propertyTest.value !== 'is') return [];
  const original = request.kind === 'property' ? request.filter : undefined;
  return session.inventoryFilterValues(current.path).map(({ key, value, label }) => {
    const filter: InventoryPropertyFilter = { path: current.path, test: 'is', value };
    return {
      key, label, search: value.value,
      selected: JSON.stringify(original) === JSON.stringify(filter),
      disabled: duplicate(session.propertyFilters, filter, original),
      choose: () => applyProperty(filter),
    };
  });
});
const matches = computed(() => choices.value.filter(choice =>
  matchesFilterText(search.value, choice.label, choice.detail ?? '', choice.search ?? '')));
const repeatedLabels = computed(() => {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const choice of choices.value) {
    if (seen.has(choice.label)) repeated.add(choice.label);
    seen.add(choice.label);
  }
  return repeated;
});
const visible = computed(() => matches.value.slice(0, limit));
const propertyCanApply = computed(() => !!propertyDraft.value
  && !duplicate(session.propertyFilters, propertyDraft.value, props.request.kind === 'property' ? props.request.filter : undefined));

function moveChoice(event: KeyboardEvent, direction: -1 | 1) {
  const buttons = Array.from(list.value?.querySelectorAll('button:not(:disabled)') ?? []);
  if (!buttons.length) return;
  event.preventDefault();
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  const next = index < 0 ? 0 : (index + direction + buttons.length) % buttons.length;
  (buttons[next] as HTMLButtonElement).focus();
}
</script>

<template>
  <section :id="panelId" class="law-panel law-inventory-popover law-inventory-filter-picker" role="dialog"
    :aria-label="t('inventory.filterPicker')" @keydown.esc.stop.prevent="emit('close')">
    <header class="law-inventory-picker-header">
      <button v-if="step.kind !== 'browse' && !editing" type="button" class="law-quiet" @click="go({ kind: 'browse' })">
        {{ t('inventory.filterBack') }}
      </button>
      <h2>{{ title }}</h2>
      <button type="button" class="law-quiet" :aria-label="t('inventory.closeFilterPicker')" @click="emit('close')">×</button>
    </header>
    <label v-if="step.kind === 'relation'" class="law-inventory-target-kind">
      {{ t('inventory.relationTargetKind') }}
      <select v-model="targetKind" @change="query = ''">
        <option value="element">{{ t('inventory.relationTargetElement') }}</option>
        <option value="type">{{ t('inventory.relationTargetType') }}</option>
      </select>
    </label>
    <form v-if="step.kind === 'property'" class="law-inventory-condition"
      @submit.prevent="propertyCanApply && propertyDraft && applyProperty(propertyDraft)">
      <label>{{ t('inventory.filterTest') }}
        <select ref="condition" v-model="propertyTest" @change="query = ''">
          <option v-for="test in tests" :key="test" :value="test">{{ t(`inventory.filterTest.${test}`) }}</option>
        </select>
      </label>
      <label v-if="propertyTest === 'contains'">{{ t('inventory.filterValue') }}
        <input v-model="propertyText" required autocomplete="off">
      </label>
      <button v-if="propertyTest !== 'is'" type="submit" :disabled="!propertyCanApply">{{ t('inventory.applyFilter') }}</button>
    </form>
    <template v-if="showsSearch">
      <input ref="input" v-model="query" type="search" autocomplete="off" :aria-label="searchLabel"
        :placeholder="searchLabel" @keydown.down="moveChoice($event, 1)">
      <p v-if="!visible.length" class="law-muted" role="status">{{ t('inventory.noFilterValues') }}</p>
      <p v-else-if="matches.length > limit" class="law-muted" role="status">
        {{ t('inventory.filterValueCount', { shown: limit, total: matches.length }) }}
      </p>
      <ul v-if="visible.length" ref="list" class="law-inventory-picker-options" :aria-label="t('inventory.filterOptions')"
        @keydown.down="moveChoice($event, 1)" @keydown.up="moveChoice($event, -1)">
        <li v-for="choice in visible" :key="choice.key">
          <button type="button" :disabled="choice.disabled" :aria-pressed="choice.selected"
            :title="choice.key.startsWith('facet:') ? undefined : choice.search" @click="choice.choose()">
            <span>{{ choice.label }}
              <small v-if="repeatedLabels.has(choice.label) && !choice.key.startsWith('facet:')"
                class="law-inventory-option-identifier">{{ choice.search }}</small>
            </span>
            <small v-if="choice.detail" class="law-muted">{{ choice.detail }}</small>
            <small v-else-if="choice.count !== undefined" class="law-inventory-facet-count">{{ count(choice.count) }}</small>
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>
