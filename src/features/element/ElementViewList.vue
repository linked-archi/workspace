<script setup lang="ts">
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';

const session = useSessionStore();
const { config, t } = useWorkspace();
</script>

<template>
  <ul v-if="session.elementViews.length" class="law-fact-list">
    <li v-for="view in session.elementViews" :key="view.iri">
      <RouterLink v-if="config.features.diagrams" :to="{ name: 'diagrams', query: { view: view.iri } }" class="law-link">
        {{ view.label }}
      </RouterLink>
      <span v-else>{{ view.label }}</span>
    </li>
  </ul>
  <p v-else class="law-muted">{{ t(session.scoped ? 'element.noVisibleViews' : 'element.noViews') }}</p>
</template>
