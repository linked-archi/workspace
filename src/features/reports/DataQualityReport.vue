<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { ReportView } from '@linked.archi/report-view';
import type { ReportData } from '@linked.archi/view-contracts';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import ReportImageActions from './ReportImageActions.vue';

const session = useSessionStore();
const { config, t } = useWorkspace();
const severities = ['Violation', 'Warning', 'Info'] as const;
const severity = defineModel<ValidationSeverity | ''>('severity', { required: true });
const resultImage = ref<HTMLElement>();
const severityColumn = t('reports.qualitySeverity');
const resourceColumn = t('reports.qualityResource');
const findingColumn = t('reports.qualityFinding');
const shapeColumn = t('reports.qualityShape');
const iriColumn = t('reports.qualityIri');
const columns = [severityColumn, resourceColumn, findingColumn, shapeColumn, iriColumn];
const counts = computed(() => {
  const totals: Record<ValidationSeverity, number> = { Violation: 0, Warning: 0, Info: 0 };
  for (const finding of session.validation?.results ?? []) totals[finding.severity]++;
  return totals;
});
const elementIris = computed(() => new Set([
  ...(session.contents?.elements ?? []),
  ...(session.contents?.unclassified ?? []),
].map(element => element.iri)));
const rows = computed(() => {
  return (session.validation?.results ?? [])
    .filter(result => !severity.value || result.severity === severity.value)
    .map(result => {
      const redacted = session.privateFinding(result, config.privacy.showContactDetails);
      // The report gives a string found where a resource belongs as a named node too: only a resource of the model
      // has a name and an IRI, and a string is shown as it is (Req 10.3).
      const focus = result.focusNode.value;
      const name = session.findingName(result);
      return {
        [severityColumn]: result.severity,
        [resourceColumn]: redacted ? '—' : name ?? focus,
        [findingColumn]: redacted ? t('validation.contactPrivate') : result.message,
        [shapeColumn]: redacted ? '—' : (result.withinShape ?? result.sourceShape).value || '—',
        [iriColumn]: !redacted && name !== undefined ? focus : '—',
      };
    });
});
const report = computed<ReportData>(() => ({
  title: t('reports.dataQuality'),
  sections: [{ id: 'validation', title: t('validation.title'), columns, rows: rows.value }],
  evidence: {
    datasetId: session.openModel?.ref.iri ?? '',
    revision: String(session.revision),
    synthetic: false,
    truncated: false,
    warnings: [],
  },
}));

watch(() => session.validation, value => { if (!value) severity.value = ''; });
watch(() => session.editor, () => {
  if (!session.validation) void session.validate(true);
}, { immediate: true });

function downloadCsv() {
  return session.exportCsv('data-quality.csv', [columns, ...rows.value.map(row => columns.map(column => row[column] ?? ''))]);
}
</script>

<template>
  <section ref="resultImage" class="law-panel law-quality-report">
    <h2>{{ t('reports.dataQuality') }}</h2>
    <p v-if="!session.editor?.writable" role="status">{{ t(session.scoped ? 'model.scopedValidation' : 'reports.qualityUnavailable') }}</p>
    <template v-else>
      <div class="law-actions">
        <button type="button" :disabled="session.validating || session.busy" @click="session.validate()">
          {{ t('reports.runValidation') }}
        </button>
        <button v-if="config.features.export && rows.length" type="button" :disabled="session.busy" @click="downloadCsv">
          {{ t('reports.downloadCsv') }}
        </button>
        <ReportImageActions v-if="rows.length && !session.validating" :result="resultImage"
          :title="t('reports.dataQuality')" filename="data-quality" />
      </div>
      <p v-if="session.validating" role="status">{{ t('reports.qualityRunning') }}</p>
      <p v-else-if="!session.validation" role="status">{{ t('reports.qualityPending') }}</p>
      <template v-if="session.validation">
        <ul class="law-quality-counts" :aria-label="t('reports.qualityCounts')">
          <li v-for="level in severities" :key="level">{{ level }} <strong>{{ counts[level] }}</strong></li>
        </ul>
        <p v-if="!session.validation.results.length" role="status">{{ t('validation.clean') }}</p>
        <template v-else>
          <label class="law-quality-filter">{{ t('reports.qualitySeverity') }}
            <select v-model="severity">
              <option value="">{{ t('reports.qualityAll') }}</option>
              <option v-for="level in severities" :key="level" :value="level">{{ level }}</option>
            </select>
          </label>
          <p v-if="!rows.length" role="status">{{ t('reports.qualityFilterEmpty') }}</p>
          <ReportView v-else :data="report" :show-header="false">
            <template #cell="{ column, row }">
              <RouterLink v-if="column === resourceColumn && elementIris.has(String(row[iriColumn]))"
                class="law-link" :to="{ name: 'element', query: { iri: String(row[iriColumn]), tab: 'validation' } }">
                {{ row[column] }}
              </RouterLink>
              <template v-else>{{ row[column] }}</template>
            </template>
          </ReportView>
        </template>
      </template>
    </template>
  </section>
</template>
