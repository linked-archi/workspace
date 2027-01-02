<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import { useFormats } from '../../app/formats';
import { canRemoveSharedReport } from '../../sources/shared-reports';
import type { ReportDefinition } from '../../stores/saved-reports';
import { useSessionStore } from '../../stores/session';
import { authorWord } from '../review/review-words';

// The definitions the members of a hosted workspace share for the open model (Req 12.15). The list is the
// platform's: this component keeps the selection and what it last said, nothing of the list.
const props = defineProps<{ restore: (definition: ReportDefinition) => boolean }>();
const session = useSessionStore();
const { config, t } = useWorkspace();
const formats = useFormats();
const access = computed(() => session.sharedReportAccess);
const list = computed(() => session.sharedReports);
const busy = computed(() => session.sharedReportBusy || session.sharedReportStatus === 'loading' || session.busy);
const selectedId = ref('');
const selected = computed(() => list.value?.reports.find(report => report.id === selectedId.value));
const removable = computed(() => !!selected.value && canRemoveSharedReport(access.value, selected.value));
const confirming = ref(false);
const select = ref<HTMLSelectElement>();
const heading = ref<HTMLElement>();
const status = ref('');
const error = ref('');

function clear() {
  status.value = '';
  error.value = '';
  confirming.value = false;
}

// Another model, another version of it, or an account that has just been given the list: read it again.
// Reading the list reads the account's access too, so the watch is on whether there is access, not on its value.
watch([() => session.openModel, () => !!access.value] as const, ([, offered]) => {
  selectedId.value = '';
  clear();
  if (offered) void session.loadSharedReports();
}, { immediate: true });
// A definition someone removed is no longer a choice.
watch(list, () => {
  if (selectedId.value && !selected.value) selectedId.value = '';
  if (!removable.value) confirming.value = false;
});

function date(value: string): string {
  return new Date(value).toLocaleDateString(formats.value);
}

// Who shared the selected definition and when. Another member is named as Review names an author (Req 9.7, 12.15).
const sharedBy = computed(() => {
  const report = selected.value;
  if (!report) return '';
  const on = { date: date(report.createdAt) };
  if (report.own) return t('reports.sharedOwn', on);
  const name = authorWord(t, report, session.capabilities?.identity, config.privacy.showContactDetails);
  return name ? t('reports.sharedBy', { name, ...on }) : t('reports.sharedOther', on);
});

function open() {
  const report = selected.value;
  if (!report || busy.value) return;
  clear();
  // The same rule as for a private definition (Req 12.13): settings that still apply, also on other assets than
  // those it was made with, which is then said.
  const changed = report.assets !== session.savedReportScope?.assets;
  if (!report.definition) error.value = t('reports.sharedUnreadable');
  else if (!props.restore(report.definition)) error.value = t(changed ? 'reports.savedAssetsChanged' : 'reports.savedUnavailable');
  else status.value = t(report.definition.kind === 'question' ? 'reports.savedQuestionOpened' : 'reports.savedOpened', { name: report.name })
    + (changed ? ` ${t('reports.savedMetamodelChanged')}` : '');
}

async function remove() {
  const report = selected.value;
  const model = session.openModel;
  if (!report || busy.value) return;
  clear();
  const outcome = await session.removeSharedReport(report.id);
  if (session.openModel !== model) return;
  if (outcome !== 'done') {
    error.value = t(`reports.sharedRefused.${outcome}`);
    return;
  }
  selectedId.value = '';
  status.value = t('reports.sharedRemoved', { name: report.name });
  await nextTick();
  (select.value ?? heading.value)?.focus();
}

async function reload() {
  clear();
  await session.loadSharedReports();
}
</script>

<template>
  <section v-if="access" class="law-stack law-report-saved" :aria-label="t('reports.shared')" :aria-busy="busy">
    <h2 ref="heading" tabindex="-1">{{ t('reports.shared') }}</h2>
    <p class="law-muted">{{ t('reports.sharedLede') }}</p>
    <p v-if="session.sharedReportStatus === 'loading' && !list" role="status">{{ t('reports.sharedLoading') }}</p>
    <p v-if="session.sharedReportStatus === 'error'" role="alert" class="law-alert">{{ t('reports.sharedLoadError') }}</p>
    <template v-if="list">
      <template v-if="list.reports.length">
        <label class="law-stack">{{ t('reports.sharedChoice') }}
          <select ref="select" v-model="selectedId" :disabled="busy" @change="clear">
            <option value="" disabled></option>
            <option v-for="report in list.reports" :key="report.id" :value="report.id">{{ report.name }}</option>
          </select>
        </label>
        <p v-if="selected" class="law-muted">{{ sharedBy }}</p>
        <div v-if="confirming && removable" class="law-actions">
          <button type="button" class="law-danger" :disabled="busy" @click="remove">{{ t('reports.sharedConfirmRemove') }}</button>
          <button type="button" :disabled="busy" @click="confirming = false">{{ t('action.cancel') }}</button>
        </div>
        <div v-else class="law-actions">
          <button type="button" :disabled="!selected || busy" @click="open">{{ t('reports.sharedOpen') }}</button>
          <button v-if="removable" type="button" :disabled="busy" @click="clear(); confirming = true">
            {{ t('reports.sharedRemove') }}
          </button>
        </div>
      </template>
      <p v-else class="law-muted">{{ t('reports.sharedEmpty') }}</p>
    </template>
    <div class="law-actions">
      <button type="button" :disabled="busy" @click="reload">{{ t('reports.sharedReload') }}</button>
    </div>
    <p v-if="status" role="status">{{ status }}</p>
    <p v-if="error" role="alert" class="law-alert">{{ error }}</p>
  </section>
</template>
