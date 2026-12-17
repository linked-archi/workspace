<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import type { ValidationSeverity } from '@linked.archi/kernel/rdf-engine/interfaces.js';
import { CapabilityMap } from '@linked.archi/capability-map';
import {useSessionStore} from '../../stores/session';
import type { ReportDefinition } from '../../stores/saved-reports';
import {useWorkspace} from '../../app/context';
import type { ViewDraft } from '../../model/view-draft';
import CreateViewDialog from '../diagrams/CreateViewDialog.vue';
import DataQualityReport from './DataQualityReport.vue';
import DependencyMatrixView from './DependencyMatrixView.vue';
import InterfaceFlowView from './InterfaceFlowView.vue';
import LifecycleRoadmap from './LifecycleRoadmap.vue';
import PortfolioReport from './PortfolioReport.vue';
import ReportImageActions from './ReportImageActions.vue';
import SavedReports from './SavedReports.vue';
import SharedReports from './SharedReports.vue';

const session=useSessionStore(),{config,t}=useWorkspace(),chosen=ref(''),bindings=ref<Record<string,string>>({});
type SupplementalReport = 'quality' | 'roadmap' | 'portfolio';
const supplemental = ref<SupplementalReport>();
const qualitySeverity = ref<ValidationSeverity | ''>('');
const roadmapTable = ref(false);
const selectedX = ref('');
const selectedY = ref('');
const horizontalPath = computed({
  get: () => (session.portfolioAxes.find(axis => axis.path === selectedX.value) ?? session.portfolioAxes[0])?.path ?? '',
  set: path => { selectedX.value = path; },
});
const verticalAxes = computed(() => horizontalPath.value ? session.verticalPortfolioAxes(horizontalPath.value) : []);
const verticalPath = computed({
  get: () => (verticalAxes.value.find(axis => axis.path === selectedY.value) ?? verticalAxes.value[0])?.path ?? '',
  set: path => { selectedY.value = path; },
});
const questions=computed(()=>session.questions()),question=computed(()=>questions.value.find(q=>q.iri===chosen.value));
const questionOptions = computed(() => {
  const counts = new Map<string, number>();
  const entries = questions.value.map(item => {
    const label = session.labelOf(item.iri);
    counts.set(label, (counts.get(label) ?? 0) + 1);
    return { item, label };
  });
  const qualified = entries.map(({ item, label }) => {
    if (counts.get(label) === 1) return { iri: item.iri, label };
    const context = item.metamodels.map(iri => session.labelOf(iri)).join(', ') || item.iri;
    return { iri: item.iri, label: t('reports.qualifiedQuestion', { label, context }) };
  });
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { label } of qualified) {
    if (seen.has(label)) duplicates.add(label);
    seen.add(label);
  }
  return qualified.map(({ iri, label }) => ({
    iri, label: duplicates.has(label) ? t('reports.qualifiedQuestion', { label, context: iri }) : label,
  }));
});
const result=shallowRef<ReturnType<typeof session.runQuestion>>();
const answeredBindings = shallowRef<Record<string, string>>();
const visual = shallowRef<ReturnType<typeof session.visualReport>>();
const showTable = ref(false);
const displayAction = computed(() => {
  if (!showTable.value) return 'reports.showTable';
  if (visual.value?.kind === 'dependency-matrix') return 'reports.showMatrix';
  if (visual.value?.kind === 'interface-flow') return 'reports.showFlows';
  return 'reports.showMap';
});
const reportView = shallowRef<ViewDraft>();
const draftView = shallowRef<ViewDraft>();
const viewButton = ref<HTMLButtonElement>();
const resultImage = ref<HTMLElement>();
const rows=computed(()=>result.value?.type==='bindings'?result.value.results:[]);
const columns=computed(()=>[...new Set(rows.value.flatMap(r=>Object.keys(r)))]);
const elementIris = computed(() => new Set([
  ...(session.contents?.elements ?? []),
  ...(session.contents?.unclassified ?? []),
].map(element => element.iri)));
const viewIris = computed(() => new Set(session.views.map(view => view.iri)));
const table = computed(() => rows.value.map(row => columns.value.map(column => {
  const term = row[column];
  const value = term?.value ?? '';
  let target: RouteLocationRaw | undefined;
  if (term && 'termType' in term && term.termType === 'NamedNode') {
    if (config.features.diagrams && viewIris.value.has(value)) target = { name: 'diagrams', query: { view: value } };
    else if (elementIris.value.has(value)) target = { name: 'element', query: { iri: value } };
  }
  return { value, target };
})));
const canDownload = computed(() => config.features.export && table.value.length > 0);
const showImageActions = computed(() => {
  if (!canDownload.value || showTable.value) return canDownload.value;
  switch (visual.value?.kind) {
    case 'capability-map': return visual.value.data.capabilities.length > 0;
    case 'dependency-matrix': return visual.value.rows.length > 0;
    case 'interface-flow': return visual.value.flows.length > 0;
    default: return true;
  }
});
const choices=computed(()=>[
  ...(session.openModel?[{iri:session.openModel.ref.iri,label:session.openModel.label}]:[]),
  ...(session.contents?.elements??[]),...(session.contents?.unclassified??[]),...session.views,...session.types,
]);
const definition = computed<ReportDefinition | undefined>(() => {
  switch (supplemental.value) {
    case 'quality':
      if (session.editor?.writable) return { kind: 'quality', severity: qualitySeverity.value };
      return;
    case 'roadmap':
      if (session.lifecycleRoadmapAvailable) return { kind: 'roadmap', tableOnly: roadmapTable.value };
      return;
    case 'portfolio':
      if (horizontalPath.value && verticalPath.value) return {
        kind: 'portfolio', horizontal: horizontalPath.value, vertical: verticalPath.value,
      };
      return;
    default:
      if (question.value && answeredBindings.value) return {
        kind: 'question', iri: question.value.iri, bindings: answeredBindings.value, tableOnly: showTable.value,
      };
  }
});
function clearResult() {
  result.value = undefined;
  answeredBindings.value = undefined;
  visual.value = undefined;
  reportView.value = undefined;
}
watch(chosen, value => {
  if (value) supplemental.value = undefined;
  bindings.value = {};
  showTable.value = false;
  clearResult();
}, { flush: 'sync' });
watch(bindings, clearResult, { deep: true, flush: 'sync' });
watch(() => session.revision, clearResult);
watch(() => session.openModel, () => { if (draftView.value) closeViewDialog(); });
watch(() => session.lifecycleRoadmapAvailable, available => {
  if (!available && supplemental.value === 'roadmap') supplemental.value = undefined;
});
watch(() => session.portfolioAxes.length, count => {
  if (!count && supplemental.value === 'portfolio') supplemental.value = undefined;
});

async function run() {
  const selected = question.value;
  if (!selected || session.busy) return;
  clearResult();
  await session.act(() => {
    const parameters = session.reportBindings(selected, bindings.value);
    const answer = session.runQuestion(selected.iri, parameters);
    result.value = answer;
    visual.value = session.visualReport(selected, answer);
    answeredBindings.value = parameters;
    if (config.features.diagrams) reportView.value = session.prepareReportView(answer, selected, bindings.value);
  });
}

function downloadCsv() {
  return session.exportCsv('report.csv', [columns.value, ...table.value.map(row => row.map(cell => cell.value))]);
}

function showSupplemental(report?: SupplementalReport) {
  chosen.value = '';
  supplemental.value = report;
  qualitySeverity.value = '';
  roadmapTable.value = false;
  selectedX.value = '';
  selectedY.value = '';
}

function toggleSupplemental(report: SupplementalReport) {
  showSupplemental(supplemental.value === report ? undefined : report);
}

function restore(definition: ReportDefinition): boolean {
  switch (definition.kind) {
    case 'question': {
      const restored = questions.value.find(item => item.iri === definition.iri);
      if (!restored || !definition.bindings || typeof definition.tableOnly !== 'boolean') return false;
      const available = new Set(choices.value.map(choice => choice.iri));
      const parameters = restored.parameters.filter(param => param.name !== 'model');
      if (parameters.some(param => {
        const value = definition.bindings[param.name];
        return typeof value !== 'string' || (value ? !available.has(value) : !param.optional);
      })) return false;
      supplemental.value = undefined;
      chosen.value = restored.iri;
      bindings.value = Object.fromEntries(parameters.map(param => [param.name, definition.bindings[param.name]!]));
      showTable.value = definition.tableOnly;
      return true;
    }
    case 'quality':
      if (!session.editor?.writable || !['', 'Violation', 'Warning', 'Info'].includes(definition.severity)) return false;
      showSupplemental('quality');
      qualitySeverity.value = definition.severity;
      return true;
    case 'roadmap':
      if (!session.lifecycleRoadmapAvailable || typeof definition.tableOnly !== 'boolean') return false;
      showSupplemental('roadmap');
      roadmapTable.value = definition.tableOnly;
      return true;
    case 'portfolio':
      if (!session.portfolioAxes.some(axis => axis.path === definition.horizontal)
        || !session.verticalPortfolioAxes(definition.horizontal).some(axis => axis.path === definition.vertical)) return false;
      showSupplemental('portfolio');
      selectedX.value = definition.horizontal;
      selectedY.value = definition.vertical;
      return true;
  }
}

function closeViewDialog() {
  draftView.value = undefined;
  void nextTick(() => viewButton.value?.focus());
}
</script>
<template>
<section class="law-screen law-wide law-reports">
  <h1 tabindex="-1">{{ t('reports.title') }}</h1>
  <p v-if="session.dirty" class="law-banner">{{t('reports.draft')}}</p>
  <div class="law-reports-layout">
    <div class="law-panel law-stack law-report-controls">
      <form class="law-stack" @submit.prevent="run">
        <label class="law-stack">{{ t('reports.question') }}
          <select v-model="chosen" :aria-label="t('reports.question')">
            <option value=""></option>
            <option v-for="item in questionOptions" :key="item.iri" :value="item.iri">{{ item.label }}</option>
          </select>
        </label>
        <label v-for="parameter in question?.parameters.filter(p => p.name !== 'model')" :key="parameter.name" class="law-stack">
          {{ parameter.description ?? parameter.name }}
          <select v-model="bindings[parameter.name]" :required="!parameter.optional">
            <option value=""></option>
            <option v-for="choice in choices" :key="choice.iri" :value="choice.iri">{{ choice.label }}</option>
          </select>
        </label>
        <button v-if="!supplemental" type="submit" :disabled="!question || session.busy">{{ t('reports.run') }}</button>
        <button type="button" :aria-pressed="supplemental === 'quality'" @click="toggleSupplemental('quality')">
          {{ t('reports.dataQuality') }}
        </button>
        <button v-if="session.lifecycleRoadmapAvailable" type="button" :aria-pressed="supplemental === 'roadmap'"
          @click="toggleSupplemental('roadmap')">{{ t('reports.roadmap') }}</button>
        <button v-if="session.portfolioAxes.length" type="button" :aria-pressed="supplemental === 'portfolio'"
          @click="toggleSupplemental('portfolio')">{{ t('reports.portfolio') }}</button>
      </form>
      <SavedReports :definition="definition" :restore="restore" />
      <SharedReports :restore="restore" />
    </div>
    <div v-if="supplemental === 'quality'" class="law-report-result">
      <DataQualityReport v-model:severity="qualitySeverity" />
    </div>
    <div v-else-if="supplemental === 'roadmap'" class="law-report-result">
      <LifecycleRoadmap v-model:table-only="roadmapTable" />
    </div>
    <div v-else-if="supplemental === 'portfolio'" class="law-report-result">
      <PortfolioReport v-model:horizontal="horizontalPath" v-model:vertical="verticalPath" :vertical-axes="verticalAxes" />
    </div>
    <div v-else class="law-report-result">
      <template v-if="question">
        <h2>{{ session.labelOf(question.iri) }}</h2>
        <p v-if="question.description">{{ question.description }}</p>
        <p v-if="question.answers">{{ question.answers }}</p>
        <p v-if="question.doesNotProve" class="law-muted">{{ question.doesNotProve }}</p>
      </template>
      <p v-else class="law-lede">{{ t('reports.none') }}</p>
      <div v-if="result" class="law-panel">
        <div v-if="visual || canDownload || (reportView && session.canWrite)" class="law-actions">
          <button v-if="visual" type="button" @click="showTable = !showTable">{{ t(displayAction) }}</button>
          <button v-if="canDownload" type="button" :disabled="session.busy" @click="downloadCsv">{{ t('reports.downloadCsv') }}</button>
          <ReportImageActions v-if="showImageActions && question" :result="resultImage" :title="session.labelOf(question.iri)"
            :filename="visual?.kind ?? 'report'" :question="question.iri" />
          <button v-if="reportView && session.canWrite" ref="viewButton" type="button" aria-haspopup="dialog"
            :disabled="session.busy" @click="draftView = reportView">{{ t('reports.createView') }}</button>
        </div>
        <div ref="resultImage">
          <p v-if="result.type === 'boolean'">{{ t('reports.answer') }}: {{ String(result.value) }}</p>
          <pre v-else-if="result.type === 'quads'">{{ result.quads.map(q => [q.subject.value, q.predicate.value, q.object.value].join(' ')).join('\n') }}</pre>
          <div v-else-if="visual?.kind === 'capability-map' && !showTable" class="law-capability-report">
            <p v-if="visual.data.evidence.truncated" class="law-banner">
              {{ t('reports.mapPartial', { count: rows.length }) }}
            </p>
            <p v-if="!visual.data.capabilities.length" role="status">{{ t('reports.mapEmpty') }}</p>
            <CapabilityMap v-else :data="visual.data" :definition="visual.definition">
              <template #card="{ capability }">
                <RouterLink class="law-capability-name" :to="{ name: 'element', query: { iri: capability.iri } }">
                  {{ capability.label }}
                </RouterLink>
                <template v-if="visual.supporters.get(capability.iri)?.length">
                  <p class="law-muted law-capability-supporters">{{ t('reports.supporters') }}</p>
                  <ul>
                    <li v-for="item in visual.supporters.get(capability.iri)" :key="item.iri">
                      <RouterLink :to="{ name: 'element', query: { iri: item.iri } }">{{ item.label }}</RouterLink>
                    </li>
                  </ul>
                </template>
              </template>
            </CapabilityMap>
          </div>
          <DependencyMatrixView v-else-if="visual?.kind === 'dependency-matrix' && !showTable"
            :matrix="visual" :row-count="rows.length" />
          <InterfaceFlowView v-else-if="visual?.kind === 'interface-flow' && !showTable"
            :flow="visual" :row-count="rows.length" />
          <template v-else>
            <p data-report-image-note>{{ t('reports.rows', { count: rows.length }) }}</p>
            <p v-if="!rows.length">{{ t('reports.empty') }}</p>
            <div v-else class="law-table-wrap">
              <table class="law-table">
                <thead><tr><th v-for="column in columns" :key="column" scope="col">{{ column }}</th></tr></thead>
                <tbody>
                  <tr v-for="(row, index) in table" :key="index">
                    <td v-for="(cell, column) in row" :key="column">
                      <RouterLink v-if="cell.target" :to="cell.target">{{ cell.value }}</RouterLink>
                      <template v-else>{{ cell.value }}</template>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
  <CreateViewDialog v-if="draftView" :draft="draftView" :suggested-name="question?.label" @close="closeViewDialog" />
</section>
</template>
