<script setup lang="ts">
import { computed, ref } from 'vue';
import { ReportView } from '@linked.archi/report-view';
import type { ReportData } from '@linked.archi/view-contracts';
import { useWorkspace } from '../../app/context';
import type { PortfolioAxis } from '../../sources/portfolio-report';
import { useSessionStore } from '../../stores/session';
import { plotPortfolio } from './portfolio-chart';
import ReportImageActions from './ReportImageActions.vue';

const session = useSessionStore();
const { config, t } = useWorkspace();
const props = defineProps<{ verticalAxes: readonly PortfolioAxis[] }>();
const resultImage = ref<HTMLElement>();
const xPath = defineModel<string>('horizontal', { required: true });
const yPath = defineModel<string>('vertical', { required: true });
const horizontal = computed(() => session.portfolioAxes.find(axis => axis.path === xPath.value));
const vertical = computed(() => props.verticalAxes.find(axis => axis.path === yPath.value));
const result = computed(() => session.portfolio(xPath.value, yPath.value));
const plot = computed(() => plotPortfolio(result.value.rows));

const labels = computed(() => {
  const counts = new Map<string, number>();
  for (const { label } of session.portfolioAxes) counts.set(label, (counts.get(label) ?? 0) + 1);
  return counts;
});
function axisLabel(axis: PortfolioAxis): string {
  return labels.value.get(axis.label) === 1 ? axis.label : `${axis.label} (${axis.path})`;
}

const elementColumn = t('reports.portfolioElement');
const iriColumn = t('reports.portfolioElementIri');
const xLabel = computed(() => horizontal.value ? axisLabel(horizontal.value) : '');
const yLabel = computed(() => vertical.value ? axisLabel(vertical.value) : '');
const xColumn = computed(() => t('reports.portfolioXColumn', { label: xLabel.value }));
const yColumn = computed(() => t('reports.portfolioYColumn', { label: yLabel.value }));
const columns = computed(() => [elementColumn, xColumn.value, yColumn.value, iriColumn]);
const rows = computed(() => result.value.rows.map(row => ({
  [elementColumn]: row.label,
  [xColumn.value]: row.x.lexical,
  [yColumn.value]: row.y.lexical,
  [iriColumn]: row.iri,
})));
const report = computed<ReportData>(() => ({
  title: t('reports.portfolio'),
  sections: [{ id: 'portfolio-elements', title: t('reports.portfolioElements'), columns: columns.value, rows: rows.value }],
  evidence: {
    datasetId: session.openModel?.ref.iri ?? '',
    revision: String(session.revision),
    synthetic: false,
    truncated: false,
    warnings: [],
  },
}));

function downloadCsv() {
  return session.exportCsv('portfolio.csv', [columns.value,
    ...rows.value.map(row => columns.value.map(column => row[column] ?? ''))]);
}
</script>

<template>
  <section ref="resultImage" class="law-panel law-portfolio">
    <h2>{{ t('reports.portfolio') }}</h2>
    <div class="law-actions law-portfolio-axes">
      <label class="law-stack">{{ t('reports.portfolioHorizontal') }}
        <select v-model="xPath">
          <option v-for="axis in session.portfolioAxes" :key="axis.path" :value="axis.path">{{ axisLabel(axis) }}</option>
        </select>
      </label>
      <label class="law-stack">{{ t('reports.portfolioVertical') }}
        <select v-model="yPath">
          <option v-for="axis in verticalAxes" :key="axis.path" :value="axis.path">{{ axisLabel(axis) }}</option>
        </select>
      </label>
      <button v-if="plot && config.features.export" type="button" :disabled="session.busy" @click="downloadCsv">
        {{ t('reports.downloadCsv') }}
      </button>
      <ReportImageActions v-if="plot" :result="resultImage" :title="t('reports.portfolio')" filename="portfolio" />
    </div>
    <p v-if="!plot" role="status">{{ t('reports.portfolioEmpty') }}</p>
    <p v-else-if="result.omitted" role="status" class="law-muted" data-report-image-note>{{ t('reports.portfolioOmitted', { count: result.omitted }) }}</p>
    <template v-if="plot">
      <div class="law-portfolio-scroll" role="region" tabindex="0" :aria-label="t('reports.portfolioChart')">
        <svg class="law-portfolio-plot" :viewBox="`0 0 ${plot.width} ${plot.height}`" role="img" data-report-plot
          :aria-label="t('reports.portfolioPlot', { x: xLabel, y: yLabel })">
          <path :d="`M ${plot.left} ${plot.top} V ${plot.bottom} H ${plot.right}`" class="law-portfolio-axis" />
          <g v-for="tick in plot.xTicks" :key="tick.value" class="law-portfolio-tick">
            <line :x1="tick.at" :x2="tick.at" :y1="plot.top" :y2="plot.bottom" />
            <text :x="tick.at" :y="plot.bottom + 27" text-anchor="middle">{{ tick.label }}</text>
          </g>
          <g v-for="tick in plot.yTicks" :key="tick.value" class="law-portfolio-tick">
            <line :x1="plot.left" :x2="plot.right" :y1="tick.at" :y2="tick.at" />
            <text :x="plot.left - 11" :y="tick.at + 4" text-anchor="end">{{ tick.label }}</text>
          </g>
          <g v-for="mark in plot.marks" :key="mark.id" class="law-portfolio-point">
            <title>{{ mark.rows.length === 1
              ? mark.rows[0]?.label + ' · ' + mark.rows[0]?.x.lexical + ' · ' + mark.rows[0]?.y.lexical
              : t('reports.portfolioCoincident', { count: mark.rows.length }) }}</title>
            <circle :cx="mark.x" :cy="mark.y" :r="mark.rows.length > 1 ? 12 : 6" />
            <text v-if="mark.rows.length > 1" :x="mark.x" :y="mark.y" dy=".35em" text-anchor="middle">{{ mark.rows.length }}</text>
          </g>
        </svg>
      </div>
      <ReportView :data="report" :show-header="false">
        <template #cell="{ column, row }">
          <RouterLink v-if="column === elementColumn" class="law-link"
            :to="{ name: 'element', query: { iri: String(row[iriColumn]) } }">{{ row[column] }}</RouterLink>
          <template v-else>{{ row[column] }}</template>
        </template>
      </ReportView>
    </template>
  </section>
</template>
