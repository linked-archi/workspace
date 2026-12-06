<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import type { ReportDefinition, SavedReport } from '../../stores/saved-reports';
import { DuplicateSavedViewNameError } from '../../stores/saved-view-list';
import { useSessionStore } from '../../stores/session';

const props = defineProps<{
  definition?: ReportDefinition;
  restore: (definition: ReportDefinition) => boolean;
}>();
const session = useSessionStore();
const { t } = useWorkspace();
const reports = shallowRef<readonly SavedReport[]>();
const scope = computed(() => session.savedReportScope);
const pending = ref(false);
const busy = computed(() => pending.value || session.busy);
const name = ref('');
const selectedId = ref('');
const selected = computed(() => reports.value?.find(report => report.id === selectedId.value));
const select = ref<HTMLSelectElement>();
const nameField = ref<HTMLInputElement>();
const heading = ref<HTMLElement>();
const status = ref('');
const error = ref('');

watch(scope, async source => {
  reports.value = undefined;
  pending.value = !!source;
  name.value = '';
  selectedId.value = '';
  status.value = '';
  error.value = '';
  if (!source) return;
  try {
    const list = await source.reports.list();
    if (scope.value === source) reports.value = list;
  } catch {
    if (scope.value === source) error.value = t('reports.savedStorageError');
  } finally {
    if (scope.value === source) pending.value = false;
  }
}, { immediate: true });

async function update(action: (source: NonNullable<typeof scope.value>) => Promise<SavedReport[]>) {
  const source = scope.value;
  if (!source || !reports.value || busy.value) return false;
  pending.value = true;
  status.value = '';
  error.value = '';
  try {
    const list = await action(source);
    if (scope.value !== source) return false;
    reports.value = list;
    return true;
  } catch (reason) {
    if (scope.value === source) {
      error.value = t(reason instanceof DuplicateSavedViewNameError ? 'reports.savedDuplicate' : 'reports.savedStorageError');
    }
    return false;
  } finally {
    if (scope.value === source) pending.value = false;
  }
}

async function save() {
  const title = name.value.trim();
  const definition = props.definition;
  if (!title || !definition) return;
  const id = crypto.randomUUID();
  if (!await update(source => source.reports.save({ id, name: title, assets: source.assets, definition }))) return;
  name.value = '';
  selectedId.value = id;
  status.value = t('reports.savedCreated', { name: title });
  await nextTick();
  select.value?.focus();
}

function open() {
  const report = selected.value;
  if (!report || busy.value) return;
  status.value = '';
  error.value = '';
  if (report.assets !== scope.value?.assets) error.value = t('reports.savedAssetsChanged');
  else if (!props.restore(report.definition)) error.value = t('reports.savedUnavailable');
  else status.value = t(report.definition.kind === 'question' ? 'reports.savedQuestionOpened' : 'reports.savedOpened', { name: report.name });
}

async function remove() {
  const report = selected.value;
  if (!report || !await update(source => source.reports.remove(report.id))) return;
  selectedId.value = '';
  status.value = t('reports.savedRemoved', { name: report.name });
  await nextTick();
  (select.value ?? nameField.value ?? heading.value)?.focus();
}
</script>

<template>
  <section v-if="scope" class="law-stack law-report-saved" :aria-label="t('reports.saved')" :aria-busy="busy">
    <h2 ref="heading" tabindex="-1">{{ t('reports.saved') }}</h2>
    <p v-if="pending && !reports" role="status">{{ t('reports.savedLoading') }}</p>
    <template v-if="reports">
      <template v-if="reports.length">
        <label class="law-stack">{{ t('reports.savedChoice') }}
          <select ref="select" v-model="selectedId" :disabled="busy" @change="status = ''; error = ''">
            <option value="" disabled></option>
            <option v-for="report in reports" :key="report.id" :value="report.id">{{ report.name }}</option>
          </select>
        </label>
        <div class="law-actions">
          <button type="button" :disabled="!selected || busy" @click="open">{{ t('reports.savedOpen') }}</button>
          <button type="button" :disabled="!selected || busy" @click="remove">{{ t('reports.savedRemove') }}</button>
        </div>
      </template>
      <p v-else class="law-muted">{{ t('reports.savedEmpty') }}</p>
      <p v-if="!scope.reports.durable" class="law-muted">{{ t('reports.savedPageOnly') }}</p>
      <form v-if="definition" class="law-stack" @submit.prevent="save">
        <label class="law-stack">{{ t('reports.savedName') }}
          <input ref="nameField" v-model="name" required autocomplete="off" :disabled="busy">
        </label>
        <button type="submit" :disabled="!name.trim() || busy">{{ t('reports.savedSave') }}</button>
      </form>
    </template>
    <p v-if="status" role="status">{{ status }}</p>
    <p v-if="error" role="alert" class="law-alert">{{ error }}</p>
  </section>
</template>
