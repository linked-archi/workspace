<script setup lang="ts">
import { ref } from 'vue';
import type { HierarchyBranch } from '../../sources/element-relations';
import { useWorkspace } from '../../app/context';

defineProps<{ branches: readonly HierarchyBranch[] }>();
const { t } = useWorkspace();
const expanded = ref(new Set<string>());

function toggle(iri: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) expanded.value.add(iri);
  else expanded.value.delete(iri);
}
</script>

<template>
  <ul v-if="branches.length" class="law-hierarchy-tree">
    <li v-for="branch in branches" :key="branch.iri">
      <RouterLink class="law-link" :to="{ name: 'element', query: { iri: branch.iri } }">{{ branch.label }}</RouterLink>
      <small>{{ branch.typeLabel }}</small>
      <details v-if="branch.children.length" @toggle="toggle(branch.iri, $event)">
        <summary>{{ t('element.children') }} ({{ branch.children.length }})</summary>
        <ElementHierarchyBranch v-if="expanded.has(branch.iri)" :branches="branch.children" />
      </details>
    </li>
  </ul>
</template>
