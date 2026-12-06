<script setup lang="ts">
import { useWorkspace } from '../../app/context';
import type { DependencyMatrix } from '../../model/dependency-matrix';

defineProps<{ matrix: DependencyMatrix; rowCount: number }>();
const { t } = useWorkspace();
</script>

<template>
  <p v-if="matrix.truncated" class="law-banner law-matrix-limit">
    {{ t('reports.matrixPartial', { count: rowCount }) }}
  </p>
  <p v-if="!matrix.rows.length" role="status">{{ t('reports.matrixEmpty') }}</p>
  <div v-else class="law-table-wrap law-dependency-matrix" role="region" tabindex="0"
    :aria-label="t('reports.dependencyMatrix')">
    <table class="law-table" :aria-label="t('reports.dependencyMatrix')">
      <thead>
        <tr>
          <th scope="col">{{ t('reports.matrixAxes') }}</th>
          <th v-for="consumer in matrix.columns" :key="consumer.iri" scope="col">
            <RouterLink :to="{ name: 'element', query: { iri: consumer.iri } }">{{ consumer.label }}</RouterLink>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ provider, cells } in matrix.rows" :key="provider.iri">
          <th scope="row">
            <RouterLink :to="{ name: 'element', query: { iri: provider.iri } }">{{ provider.label }}</RouterLink>
          </th>
          <td v-for="(cell, index) in cells" :key="index" :colspan="cell.span"
            :aria-label="cell.paths ? undefined : t('reports.noDependency')">
            <ul v-if="cell.paths">
              <li v-for="(path, pathIndex) in cell.paths" :key="pathIndex">
                {{ path.label }}
                <span v-if="path.via" class="law-muted">
                  {{ t('reports.via') }}
                  <RouterLink v-if="path.via.link" :to="{ name: 'element', query: { iri: path.via.link } }">
                    {{ path.via.label }}
                  </RouterLink>
                  <template v-else>{{ path.via.label }}</template>
                </span>
              </li>
            </ul>
            <span v-else aria-hidden="true" class="law-muted">—</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
