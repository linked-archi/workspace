<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';
import type { SessionOpen } from '@linked.archi/la-gram-session';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import DiagramPreview from './DiagramPreview.vue';
import EditingSessionDialog from './EditingSessionDialog.vue';

const session = useSessionStore();
const { t } = useWorkspace();
const route = useRoute();
const viewIri = ref('');
watch(() => route.query.view, iri => { viewIri.value = typeof iri === 'string' ? iri : ''; }, { immediate: true });
const view = computed(() => session.views.find(item => item.iri === viewIri.value)
  ?? session.views.find(item => item.type === 'Diagram') ?? session.views[0]);
const geometryVisible = computed(() => session.hasGraphRole('views'));
const nodes = computed(() => geometryVisible.value && view.value?.type === 'Diagram' ? session.placements(view.value.iri) : []);
const links = computed(() => geometryVisible.value && view.value?.type === 'Diagram' ? session.viewLinks(view.value.iri) : []);
const members = computed(() => view.value && view.value.type !== 'Diagram' ? session.viewMembers(view.value.iri) : []);
const staged = shallowRef<SessionOpen>();
const editButton = ref<HTMLButtonElement>();
const heading = ref<HTMLElement>();
onBeforeRouteLeave(() => !staged.value);

function editView() {
  if (view.value && !staged.value) staged.value = session.prepareStagedEdit(view.value.iri);
}

async function closeEditing() {
  staged.value = undefined;
  await nextTick();
  (editButton.value ?? heading.value)?.focus();
}
</script>
<template>
<section class="law-screen law-wide law-diagrams">
  <h1 ref="heading" tabindex="-1">{{t('diagrams.title')}}</h1><p class="law-lede">{{t('diagrams.shared')}}</p>
  <div v-if="view" class="law-diagrams-layout" :class="{ 'law-diagrams-layout-preview': view.type === 'Diagram' }">
    <div class="law-stack law-diagrams-picker">
      <label class="law-stack">{{ t('diagrams.choose') }}
        <select :value="view.iri" :aria-label="t('diagrams.choose')" @change="viewIri = ($event.target as HTMLSelectElement).value">
          <option v-for="item in session.views" :key="item.iri" :value="item.iri">{{ item.label }}</option>
        </select>
      </label>
      <button v-if="session.editor && session.canWrite" ref="editButton" type="button" :disabled="session.busy"
        aria-haspopup="dialog" @click="editView">{{ t('diagrams.editInLaGram') }}</button>
    </div>
    <div v-if="view.type === 'Diagram'" class="law-diagrams-canvas">
      <h2>{{ view.label }}</h2>
      <p v-if="!geometryVisible">{{ t('diagrams.scopedGeometry') }}</p>
      <DiagramPreview v-else-if="nodes.length || links.length" :view-iri="view.iri" :label="view.label" />
      <p v-else>{{ t('diagrams.previewEmpty') }}</p>
      <p v-if="!session.canWrite && !session.scoped">{{ t('diagrams.editElsewhere') }}</p>
    </div>
    <div v-if="view.type !== 'Diagram' || geometryVisible" class="law-diagrams-contents">
      <h2>{{ t('diagrams.placements') }}</h2>
      <table class="law-table">
        <thead><tr><th>{{ t('inventory.name') }}</th><th>{{ t('inventory.iri') }}</th></tr></thead>
        <tbody>
          <tr v-for="node in nodes" :key="node.nodeIri">
            <td>
              <RouterLink v-if="node.elementIri" :to="{ name: 'element', query: { iri: node.elementIri } }">{{ session.labelOf(node.elementIri) }}</RouterLink>
              <span v-else>{{ node.figure?.text ?? (node.figure?.view ? session.labelOf(node.figure.view) : '') }}</span>
            </td>
            <td><code>{{ node.nodeIri }}</code></td>
          </tr>
          <tr v-for="iri in members" :key="iri"><td>{{ session.labelOf(iri) }}</td><td><code>{{ iri }}</code></td></tr>
          <tr v-for="link in links" :key="link.linkIri">
            <td>{{ session.labelOf(link.relationshipIri) }}</td><td><code>{{ link.linkIri }}</code></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <p v-else>{{ t(session.scoped ? 'diagrams.noVisibleViews' : 'diagrams.noViews') }}</p>
  <EditingSessionDialog v-if="staged" :input="staged" @close="closeEditing" />
</section>
</template>
