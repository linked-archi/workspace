<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';

const { t } = useWorkspace();
const session = useSessionStore();
const arrow = useId();
const depth = ref(1);
const page = ref(0);
const pageSize = 40;
const columnWidth = 172;
const rowHeight = 52;
const graph = computed(() => session.elementGraph(depth.value));
const labels = computed(() => new Map(graph.value?.nodes.map(node => [node.iri, node.label])));
const edges = computed(() => graph.value?.edges ?? []);
const rows = computed(() => edges.value.slice(page.value * pageSize, (page.value + 1) * pageSize));
const diagram = computed(() => {
  const result = graph.value;
  if (!result || result.nodes.length > 120 || result.edges.length > 220) return;
  const counts = new Map<number, number>();
  for (const node of result.nodes) counts.set(node.depth, (counts.get(node.depth) ?? 0) + 1);
  const columns = new Map<number, number>();
  const height = Math.max(1, ...counts.values()) * rowHeight + 16;
  const nodes = result.nodes.map(node => {
    const row = columns.get(node.depth) ?? 0;
    columns.set(node.depth, row + 1);
    return { ...node, x: node.depth * columnWidth + 8,
      y: (height - counts.get(node.depth)! * rowHeight) / 2 + row * rowHeight };
  });
  const byIri = new Map(nodes.map(node => [node.iri, node]));
  const links = result.edges.flatMap(edge => {
    const from = byIri.get(edge.source);
    const to = byIri.get(edge.target);
    if (!from || !to) return [];
    const title = edge.label ?? edge.typeLabel ?? edge.iri;
    if (from === to) {
      const x = from.x + 125;
      const y = from.y + 16;
      return [{ iri: edge.iri, title, path: `M ${x - 2} ${y - 8} C ${x + 24} ${y - 29}, ${x + 32} ${y + 22}, ${x + 3} ${y + 7}` }];
    }
    if (from.x === to.x) {
      const x = from.x + 124;
      const y = from.y + 16;
      const end = to.y + 16;
      return [{ iri: edge.iri, title, path: `M ${x} ${y} C ${x + 40} ${y}, ${x + 40} ${end}, ${x + 5} ${end}` }];
    }
    const rightward = from.x < to.x;
    return [{ iri: edge.iri, title,
      path: `M ${from.x + (rightward ? 124 : 0)} ${from.y + 16} L ${to.x + (rightward ? -5 : 129)} ${to.y + 16}` }];
  });
  return { width: (Math.max(0, ...counts.keys()) + 1) * columnWidth + 8, height, nodes, links };
});

watch([() => session.selected, depth, () => session.revision], () => { page.value = 0; });
</script>

<template>
  <section class="law-panel">
    <h2 tabindex="-1" data-law-route-heading>{{ t('element.graph') }}</h2>
    <label class="law-graph-depth">{{ t('element.graphDepth') }}
      <select v-model.number="depth" :aria-label="t('element.graphDepth')">
        <option v-for="count in 5" :key="count" :value="count">{{ count }}</option>
      </select>
    </label>
    <p v-if="!edges.length" class="law-muted">{{ t('element.graphEmpty') }}</p>
    <template v-else>
      <div v-if="diagram" class="law-graph-canvas" aria-hidden="true">
        <svg :width="diagram.width" :height="diagram.height" :viewBox="`0 0 ${diagram.width} ${diagram.height}`" focusable="false">
          <defs>
            <marker :id="arrow" markerWidth="7" markerHeight="7" refX="7" refY="3.5" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M 0 0 L 7 3.5 L 0 7 z" />
            </marker>
          </defs>
          <path v-for="link in diagram.links" :key="link.iri" class="law-graph-edge" :d="link.path" :marker-end="`url(#${arrow})`">
            <title>{{ link.title }}</title>
          </path>
          <g v-for="node in diagram.nodes" :key="node.iri" :class="{ 'law-graph-root': node.depth === 0 }">
            <title>{{ node.label }} · {{ node.typeLabel }}</title>
            <rect :x="node.x" :y="node.y" width="124" height="32" rx="4" />
            <text :x="node.x + 8" :y="node.y + 20">{{ node.label.length > 17 ? node.label.slice(0, 16) + '…' : node.label }}</text>
          </g>
        </svg>
      </div>
      <p v-else class="law-muted">{{ t('element.graphLarge') }}</p>
      <div class="law-table-wrap">
        <table class="law-table" :aria-label="t('element.graphTable')">
          <thead><tr>
            <th scope="col">{{ t('element.graphSource') }}</th>
            <th scope="col">{{ t('element.relationType') }}</th>
            <th scope="col">{{ t('element.target') }}</th>
          </tr></thead>
          <tbody><tr v-for="row in rows" :key="row.iri" :data-relationship="row.iri">
            <td><RouterLink :to="{ name: 'element', query: { iri: row.source, tab: 'graph' } }">{{ labels.get(row.source) }}</RouterLink></td>
            <td>{{ row.typeLabel }} <small v-if="row.label">{{ row.label }}</small></td>
            <td><RouterLink :to="{ name: 'element', query: { iri: row.target, tab: 'graph' } }">{{ labels.get(row.target) }}</RouterLink></td>
          </tr></tbody>
        </table>
      </div>
      <div v-if="edges.length > pageSize" class="law-actions">
        <button :disabled="!page" type="button" @click="page--">{{ t('inventory.bulkPrevious') }}</button>
        <span>{{ t('element.graphRange', { first: page * pageSize + 1, last: Math.min(edges.length, (page + 1) * pageSize), count: edges.length }) }}</span>
        <button :disabled="(page + 1) * pageSize >= edges.length" type="button" @click="page++">{{ t('inventory.bulkNext') }}</button>
      </div>
    </template>
  </section>
</template>
