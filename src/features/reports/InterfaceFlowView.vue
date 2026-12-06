<script setup lang="ts">
import { computed } from 'vue';
import { ReportView } from '@linked.archi/report-view';
import type { ReportData } from '@linked.archi/view-contracts';
import { useWorkspace } from '../../app/context';
import type { InterfaceFlow } from '../../model/interface-flow';
import { useSessionStore } from '../../stores/session';

const props = defineProps<{ flow: InterfaceFlow; rowCount: number }>();
const { t } = useWorkspace();
const session = useSessionStore();
const sourceColumn = t('reports.flowSource');
const flowColumn = t('reports.flowRelationship');
const targetColumn = t('reports.flowTarget');
const report = computed<ReportData>(() => ({
  title: t('reports.interfaceFlow'),
  sections: [{
    id: 'interface-flow',
    title: t('reports.interfaceFlow'),
    columns: [sourceColumn, flowColumn, targetColumn],
    rows: props.flow.flows.map(({ iri, source, target, label }) => ({
      [sourceColumn]: source.label,
      [flowColumn]: label,
      [targetColumn]: target.label,
      relationshipIri: iri,
      sourceLink: source.local ? source.iri : '',
      targetLink: target.local ? target.iri : '',
    })),
  }],
  evidence: {
    datasetId: session.openModel?.ref.iri ?? '',
    revision: String(session.revision),
    synthetic: false,
    truncated: props.flow.truncated,
    warnings: [],
  },
}));
</script>

<template>
  <div class="law-interface-flow">
    <p v-if="flow.truncated" class="law-banner">{{ t('reports.flowPartial', { count: rowCount }) }}</p>
    <p v-if="!flow.flows.length" role="status">{{ t('reports.flowEmpty') }}</p>
    <ReportView v-else :data="report" :show-header="false">
      <template #cell="{ column, row }">
        <span v-if="column === flowColumn" class="law-flow-direction" :title="String(row.relationshipIri)">
          <span>{{ row[column] }}</span>
          <span aria-hidden="true">→</span>
        </span>
        <RouterLink v-else-if="column === sourceColumn ? row.sourceLink : row.targetLink" class="law-link"
          :to="{ name: 'element', query: { iri: String(column === sourceColumn ? row.sourceLink : row.targetLink) } }">
          {{ row[column] }}
        </RouterLink>
        <template v-else>{{ row[column] }}</template>
      </template>
    </ReportView>
  </div>
</template>
