<script setup lang="ts">
import { computed, ref } from 'vue';
import { ReportView } from '@linked.archi/report-view';
import type { ReportData } from '@linked.archi/view-contracts';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import { plotLifecycleRoadmap } from './lifecycle-roadmap-chart';
import ReportImageActions from './ReportImageActions.vue';

const { config, t } = useWorkspace();
const session = useSessionStore();
const tableOnly = defineModel<boolean>('tableOnly', { required: true });
const resultImage = ref<HTMLElement>();
const elementColumn = t('reports.roadmapElement');
const stageColumn = t('reports.roadmapStage');
const startColumn = t('reports.roadmapStart');
const endColumn = t('reports.roadmapEnd');
const elementIriColumn = t('reports.roadmapElementIri');
const phaseIriColumn = t('reports.roadmapPhaseIri');
const timelineColumn = t('reports.roadmapTimeline');
const dataColumns = [elementColumn, stageColumn, startColumn, endColumn, elementIriColumn, phaseIriColumn];
const timelineColumns = [elementColumn, stageColumn, timelineColumn, startColumn, endColumn];
const rows = computed(() => session.lifecycleRoadmap.map(({ element, stage, phaseIri, start, end }, index) => ({
  [elementColumn]: element.label,
  [stageColumn]: stage.current ? t('reports.roadmapCurrent', { stage: stage.label }) : stage.label,
  [startColumn]: start.values.join(' · '),
  [endColumn]: end.values.join(' · '),
  [elementIriColumn]: element.iri,
  [phaseIriColumn]: phaseIri,
  index,
})));

const chart = computed(() => plotLifecycleRoadmap(session.lifecycleRoadmap));
const showTimeline = computed(() => !!chart.value && !tableOnly.value);
const report = computed<ReportData>(() => ({
  title: t('reports.roadmap'),
  sections: [{
    id: 'lifecycle-phases',
    title: t('reports.roadmapPhases'),
    columns: showTimeline.value ? timelineColumns : dataColumns,
    rows: rows.value,
  }],
  evidence: {
    datasetId: session.openModel?.ref.iri ?? '',
    revision: String(session.revision),
    synthetic: false,
    truncated: false,
    warnings: [],
  },
}));

function downloadCsv() {
  return session.exportCsv('lifecycle-roadmap.csv', [dataColumns,
    ...rows.value.map(row => dataColumns.map(column => String(row[column] ?? '')))]);
}
</script>

<template>
  <section ref="resultImage" class="law-panel law-lifecycle-roadmap">
    <h2>{{ t('reports.roadmap') }}</h2>
    <p v-if="!rows.length" role="status">{{ t('reports.roadmapEmpty') }}</p>
    <template v-else>
      <div v-if="chart || config.features.export" class="law-actions">
        <button v-if="chart" type="button" @click="tableOnly = !tableOnly">
          {{ t(showTimeline ? 'reports.showTable' : 'reports.showRoadmap') }}
        </button>
        <button v-if="config.features.export" type="button" :disabled="session.busy" @click="downloadCsv">
          {{ t('reports.downloadCsv') }}
        </button>
        <ReportImageActions :result="resultImage" :title="t('reports.roadmap')" filename="lifecycle-roadmap" />
      </div>
      <p v-if="chart && showTimeline" class="law-muted" data-report-image-note>
        {{ chart.first === chart.last ? chart.first : t('reports.roadmapRange', { first: chart.first, last: chart.last }) }}
      </p>
      <p v-else-if="!chart" role="status">{{ t('reports.roadmapUnplottable') }}</p>
      <ReportView :data="report" :show-header="false">
        <template #cell="{ column, row }">
          <RouterLink v-if="column === elementColumn" class="law-link"
            :to="{ name: 'element', query: { iri: String(row[elementIriColumn]) } }">
            {{ row[column] }}
          </RouterLink>
          <svg v-else-if="column === timelineColumn && chart" class="law-roadmap-band" viewBox="0 0 100 14"
            preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M 2 7 H 98" class="law-roadmap-track" vector-effect="non-scaling-stroke" />
            <g v-if="chart.bands[Number(row.index)]" class="law-roadmap-marks">
              <rect v-if="chart.bands[Number(row.index)]?.range" y="3" height="8"
                :x="chart.bands[Number(row.index)]?.range?.left" :width="chart.bands[Number(row.index)]?.range?.width" />
              <line v-for="point in chart.bands[Number(row.index)]?.points" :key="point"
                :x1="point" :x2="point" y1="2" y2="12" vector-effect="non-scaling-stroke" />
            </g>
          </svg>
          <template v-else>{{ row[column] || '—' }}</template>
        </template>
      </ReportView>
    </template>
  </section>
</template>
