<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useId } from 'vue';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import type { RdfValue } from '@linked.archi/kernel/property-shapes';
import type { SpreadsheetPreview } from '../../model/inventory-spreadsheet';

const emit = defineEmits<{ close: [] }>();
const { config, t } = useWorkspace();
const session = useSessionStore();
const titleId = useId();
const dialog = ref<HTMLDialogElement>();
const fileInput = ref<HTMLInputElement>();
const heading = ref<HTMLHeadingElement>();
const file = shallowRef<File>();
const preview = shallowRef<SpreadsheetPreview>();
const error = ref('');
const page = ref(0);
const pageSize = 25;
const first = computed(() => page.value * pageSize);
const displayed = computed(() => preview.value?.changes.slice(first.value, first.value + pageSize) ?? []);
const violations = computed(() => preview.value?.findings.some(finding => finding.severity === 'Violation') ?? false);

onMounted(() => dialog.value?.showModal());

function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  file.value = input.files?.[0];
  error.value = '';
}

async function inspectFile() {
  if (!file.value || session.busy) return;
  error.value = '';
  preview.value = await session.previewSpreadsheet(file.value, {
    identity: t('inventory.iri'), name: t('inventory.name'), type: t('inventory.type'),
  });
  if (!preview.value) {
    error.value = session.actionError || t('inventory.importError');
    return;
  }
  page.value = 0;
  await nextTick();
  heading.value?.focus();
}

function chooseAnotherFile() {
  preview.value = undefined;
  file.value = undefined;
  error.value = '';
  void nextTick(() => fileInput.value?.focus());
}

async function apply() {
  if (!preview.value || !preview.value.changes.length || violations.value || session.busy) return;
  if (await session.applySpreadsheet(preview.value)) dialog.value?.close();
  else error.value = session.actionError || t('inventory.importError');
}

function cancel(event: Event) {
  if (session.busy) event.preventDefault();
}

function displayValue(value?: RdfValue): string {
  if (!value) return t('inventory.bulkNoValue');
  if (value.language) return value.value + ' (' + value.language + ')';
  return value.value;
}
</script>

<template>
  <dialog ref="dialog" class="law-inventory-bulk-dialog" :aria-labelledby="titleId" @close="emit('close')" @cancel="cancel">
    <div class="law-inventory-bulk-heading">
      <h2 :id="titleId">{{ t('inventory.importTitle') }}</h2>
      <button type="button" :disabled="session.busy" @click="dialog?.close()">{{ t('action.cancel') }}</button>
    </div>
    <form v-if="!preview" class="law-stack" @submit.prevent="inspectFile">
      <p>{{ t('inventory.importHelp') }}</p>
      <label>{{ t('inventory.importFile') }}
        <input ref="fileInput" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          autofocus :disabled="session.busy" @change="chooseFile">
      </label>
      <div class="law-actions">
        <button type="submit" :disabled="!file || session.busy">
          {{ t(session.busy ? 'inventory.importChecking' : 'inventory.previewChanges') }}
        </button>
      </div>
    </form>
    <template v-else>
      <h3 ref="heading" tabindex="-1">{{ t('inventory.importPreview') }}</h3>
      <p>{{ preview.name }}</p>
      <p v-if="!preview.changes.length">{{ t('inventory.importNoChanges') }}</p>
      <template v-else>
        <p>{{ t('inventory.importChangeCount', { count: preview.changes.length }) }}</p>
        <div class="law-table-wrap law-inventory-bulk-review law-inventory-import-review" role="region" tabindex="0"
          :aria-label="t('inventory.importPreview')">
          <table class="law-table">
            <thead>
              <tr>
                <th scope="col">{{ t('inventory.name') }}</th>
                <th scope="col">{{ t('inventory.bulkProperty') }}</th>
                <th scope="col">{{ t('inventory.bulkBefore') }}</th>
                <th scope="col">{{ t('inventory.bulkAfter') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="change in displayed" :key="change.iri + ' ' + change.path">
                <td>{{ change.label }} <span class="law-muted">{{ t('inventory.importRow', { row: change.row }) }}</span>
                  <code>{{ change.iri }}</code>
                </td>
                <td>{{ change.field }}<code>{{ change.path }}</code></td>
                <td class="law-import-value">{{ displayValue(change.before) }}</td>
                <td class="law-import-value">{{ displayValue(change.after) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="preview.changes.length > pageSize" class="law-inventory-bulk-pages">
          <span role="status">{{ t('inventory.bulkReviewRange', { first: first + 1, last: first + displayed.length }) }}</span>
          <button type="button" :disabled="page === 0" @click="page--">{{ t('inventory.bulkPrevious') }}</button>
          <button type="button" :disabled="first + pageSize >= preview.changes.length" @click="page++">{{ t('inventory.bulkNext') }}</button>
        </div>
        <p v-if="violations" class="law-alert">{{ t('inventory.importViolations') }}</p>
        <details v-if="preview.findings.length" open>
          <summary>{{ t('inventory.importFindings', { count: preview.findings.length }) }}</summary>
          <ul>
            <li v-for="(finding, index) in preview.findings" :key="index">
              <strong>{{ finding.severity }}</strong> ·
              {{ session.privateFinding(finding, config.privacy.showContactDetails)
                ? t('validation.contactPrivate') : finding.message }}
              <code class="law-iri">{{ (finding.withinShape ?? finding.sourceShape).value }}</code>
            </li>
          </ul>
        </details>
        <p v-else>{{ t('inventory.importNoFindings') }}</p>
      </template>
      <div class="law-actions">
        <button type="button" :disabled="session.busy" @click="chooseAnotherFile">{{ t('inventory.importAnother') }}</button>
        <button type="button" class="law-primary" :disabled="session.busy || violations || !preview.changes.length" @click="apply">
          {{ t('inventory.bulkApplyChanges') }}
        </button>
      </div>
    </template>
    <p v-if="error" class="law-alert" role="alert">{{ error }}</p>
  </dialog>
</template>
