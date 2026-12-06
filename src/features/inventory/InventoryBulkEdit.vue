<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useId } from 'vue';
import type { RdfValue } from '@linked.archi/kernel/property-shapes';
import { NAMESPACES } from '@linked.archi/kernel/rdf-engine/namespaces.js';
import { useWorkspace } from '../../app/context';
import type { InventoryBulkOperation, InventoryBulkPreview } from '../../model/inventory-bulk';
import type { ElementRow } from '../../sources/model-source';
import { useSessionStore } from '../../stores/session';
import PropertyEditor from '../element/PropertyEditor.vue';

const props = defineProps<{ rows: readonly ElementRow[] }>();
const emit = defineEmits<{ close: [] }>();
const session = useSessionStore();
const { t } = useWorkspace();
const dialog = ref<HTMLDialogElement>();
const property = ref<HTMLSelectElement>();
const review = ref<HTMLHeadingElement>();
const titleId = useId();
const operation = ref<InventoryBulkOperation>('replace');
const path = ref('');
const tag = ref('');
const error = ref('');
const preview = shallowRef<InventoryBulkPreview>();
const pageSize = 25;
const page = ref(0);
const tagFields = computed(() => session.inventoryBulkTagFields(props.rows));
const archiveFields = computed(() => session.inventoryBulkArchiveFields(props.rows));
const showOperations = computed(() => tagFields.value.length > 0 || archiveFields.value.length > 0 || operation.value !== 'replace');
const fields = computed(() => {
  if (operation.value === 'add-tag') return tagFields.value.map(option => option.field);
  if (operation.value === 'archive') return archiveFields.value;
  return session.inventoryBulkFields(props.rows);
});
const field = computed(() => fields.value.find(item => item.path === path.value));
const tags = computed(() => tagFields.value.find(option => option.field.path === path.value)?.tags ?? []);
const tagsByIri = computed(() => new Map(tags.value.map(item => [item.iri, item.label])));
const tagLabelCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const { label } of tags.value) counts.set(label, (counts.get(label) ?? 0) + 1);
  return counts;
});
const canPreview = computed(() => session.canWrite && !session.busy);
const canPreviewTag = computed(() => canPreview.value && tagsByIri.value.has(tag.value));
const changeCount = computed(() => preview.value?.changes.length ?? 0);
const firstChange = computed(() => page.value * pageSize);
const visibleChanges = computed(() => preview.value?.changes.slice(firstChange.value, firstChange.value + pageSize) ?? []);

onMounted(() => dialog.value?.showModal());

async function showPreview(prepare: () => InventoryBulkPreview) {
  error.value = '';
  try {
    preview.value = prepare();
    page.value = 0;
    await nextTick();
    review.value?.focus();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('inventory.bulkEditError');
  }
}

function showTagPreview() {
  if (canPreviewTag.value) {
    return showPreview(() => session.previewInventoryBulkEdit(
      props.rows, path.value, { kind: 'iri', value: tag.value }, 'add-tag',
    ));
  }
}

function showArchivePreview() {
  if (canPreview.value && field.value) return showPreview(() => session.previewInventoryArchive(props.rows, path.value));
}

function showPropertyPreview(value: RdfValue) {
  return showPreview(() => session.previewInventoryBulkEdit(props.rows, path.value, value));
}

function changeProperty() {
  tag.value = '';
  error.value = '';
}

function changeOperation() {
  path.value = '';
  changeProperty();
}

function editValue() {
  preview.value = undefined;
  error.value = '';
  void nextTick(() => property.value?.focus());
}

async function apply() {
  if (!preview.value || !changeCount.value || session.busy) return;
  error.value = '';
  if (await session.applyInventoryBulkEdit(preview.value)) dialog.value?.close();
  else error.value = session.actionError || t('inventory.bulkEditError');
}

function cancel(event: Event) {
  if (session.busy) event.preventDefault();
}

function displayValue(value: RdfValue) {
  if (value.kind === 'iri') {
    const label = (operation.value === 'add-tag' && tagsByIri.value.get(value.value)) || session.labelOf(value.value);
    return label === value.value ? label : `${label} (${value.value})`;
  }
  const text = value.value || '""';
  if (value.language) return `${text} (${value.language})`;
  if (value.datatype && value.datatype !== NAMESPACES.xsd + 'string') return `${text} (${session.labelOf(value.datatype)})`;
  return text;
}
</script>

<template>
  <dialog ref="dialog" class="law-inventory-bulk-dialog" :aria-labelledby="titleId" @close="emit('close')" @cancel="cancel">
    <div class="law-inventory-bulk-heading">
      <h2 :id="titleId">{{ t('inventory.bulkEditTitle') }}</h2>
      <button type="button" :disabled="session.busy" @click="dialog?.close()">{{ t('action.cancel') }}</button>
    </div>
    <p class="law-muted">{{ t('inventory.selectedRows', { count: rows.length }) }}</p>
    <div v-show="!preview">
      <label v-if="showOperations">
        {{ t('inventory.bulkOperation') }}
        <select v-model="operation" autofocus :disabled="session.busy" @change="changeOperation">
          <option value="replace">{{ t('inventory.bulkSetProperty') }}</option>
          <option v-if="tagFields.length || operation === 'add-tag'" value="add-tag" :disabled="!tagFields.length">
            {{ t('inventory.bulkAddTag') }}
          </option>
          <option v-if="archiveFields.length" value="archive">{{ t('inventory.bulkArchive') }}</option>
        </select>
      </label>
      <label v-if="fields.length">
        {{ t('inventory.bulkProperty') }}
        <select ref="property" v-model="path" :autofocus="!showOperations" @change="changeProperty">
          <option value="" disabled>{{ t('inventory.chooseBulkProperty') }}</option>
          <option v-for="option in fields" :key="option.path" :value="option.path">{{ option.label }}</option>
        </select>
      </label>
      <p v-else>{{ t('inventory.noCommonProperties') }}</p>
      <form v-if="field && operation === 'add-tag'" class="law-field" @submit.prevent="showTagPreview">
        <label>
          {{ t('inventory.bulkTag') }}
          <select v-model="tag" required :disabled="session.busy" @change="error = ''">
            <option value="" disabled>{{ t('inventory.chooseBulkTag') }}</option>
            <option v-for="item in tags" :key="item.iri" :value="item.iri">
              {{ (tagLabelCounts.get(item.label) ?? 0) > 1 ? `${item.label} (${item.iri})` : item.label }}
            </option>
          </select>
        </label>
        <button type="submit" :disabled="!canPreviewTag">{{ t('inventory.previewChanges') }}</button>
      </form>
      <form v-else-if="field && operation === 'archive'" class="law-field" @submit.prevent="showArchivePreview">
        <p class="law-muted">{{ t('inventory.bulkArchiveHelp') }}</p>
        <button type="submit" :disabled="!canPreview">{{ t('inventory.previewChanges') }}</button>
      </form>
      <PropertyEditor v-else-if="field" :field="field" single-value @preview="showPropertyPreview" />
    </div>
    <template v-if="preview">
      <h3 ref="review" tabindex="-1">{{ preview.field.label }}</h3>
      <p>{{ changeCount ? t('inventory.bulkChangeCount', { count: changeCount }) : t('inventory.bulkNoChanges') }}</p>
      <div v-if="changeCount" class="law-table-wrap law-inventory-bulk-review" role="region" tabindex="0"
        :aria-label="t('inventory.previewChanges')">
        <table class="law-table">
          <thead>
            <tr>
              <th scope="col">{{ t('inventory.name') }}</th>
              <th scope="col">{{ t('inventory.bulkBefore') }}</th>
              <th scope="col">{{ t('inventory.bulkAfter') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="change in visibleChanges" :key="change.iri">
              <td><strong>{{ change.label }}</strong><code>{{ change.iri }}</code></td>
              <td v-for="side in ['before', 'after'] as const" :key="side">
                <ul v-if="change[side].length">
                  <li v-for="(value, index) in change[side]" :key="index">{{ displayValue(value) }}</li>
                </ul>
                <span v-else class="law-muted">{{ t('inventory.bulkNoValue') }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="changeCount > pageSize" class="law-inventory-bulk-pages">
        <span role="status">{{ t('inventory.bulkReviewRange', { first: firstChange + 1, last: firstChange + visibleChanges.length }) }}</span>
        <button type="button" :disabled="page === 0" @click="page--">{{ t('inventory.bulkPrevious') }}</button>
        <button type="button" :disabled="firstChange + pageSize >= changeCount" @click="page++">{{ t('inventory.bulkNext') }}</button>
      </div>
      <div class="law-actions">
        <button type="button" :disabled="session.busy" @click="editValue">{{ t('inventory.bulkEditValue') }}</button>
        <button class="law-primary" type="button" :disabled="!changeCount || session.busy" @click="apply">
          {{ t('inventory.bulkApplyChanges') }}
        </button>
      </div>
    </template>
    <p v-if="error" role="alert" class="law-alert">{{ error }}</p>
  </dialog>
</template>
