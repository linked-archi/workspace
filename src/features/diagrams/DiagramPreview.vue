<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import mountDiagramViewport, { type DiagramViewport } from '@linked.archi/diagram-viewport';
import { assetUrl } from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import type { EditableModel } from '../../model/editor-session';
import type { DiagramFrame } from '../../model/review-diagram';

const props = defineProps<{ viewIri: string; label: string; model?: EditableModel; frame?: string }>();
const emit = defineEmits<{ bounds: [frame: DiagramFrame] }>();
const { t } = useWorkspace();
const session = useSessionStore();
const host = ref<HTMLElement | null>(null);
const loading = ref(false);
const error = ref(false);
const viewport = shallowRef<DiagramViewport>();
const zoom = ref(100);
const drawing = shallowRef<SVGSVGElement>();
const source = computed(() => props.model ?? session.editor);

watch([
  host,
  source,
  () => {
    if (props.model) return props.model.dataRevision;
    session.revision;
    return session.editor?.dataRevision;
  },
  () => props.viewIri,
  () => props.label,
], async ([container, model, , viewIri, label], _, onCleanup) => {
  if (!container || !model) return;
  let stale = false;
  onCleanup(() => {
    stale = true;
  });
  drawing.value = undefined;
  container.replaceChildren();
  loading.value = true;
  error.value = false;
  try {
    const { renderDiagramPreview } = await import('@linked.archi/la-gram-canvas');
    if (stale) return;
    const svg = renderDiagramPreview(container, {
      store: model.store,
      modelIri: model.iri,
      viewIri,
      palette: model.palette,
      label,
      language: model.locale,
      resolveAsset: path => assetUrl(path, { baseUrl: model.options.assetBase }),
    });
    const { x, y, width, height } = svg.viewBox.baseVal;
    emit('bounds', { x, y, width, height });
    drawing.value = svg;
  } catch {
    if (!stale) error.value = true;
  } finally {
    if (!stale) loading.value = false;
  }
}, { flush: 'post' });

watch([host, drawing, () => props.frame], ([container, svg, frame], _, onCleanup) => {
  if (!container || !svg) return;
  const original = svg.getAttribute('viewBox')!;
  try {
    if (frame) svg.setAttribute('viewBox', frame);
    viewport.value = mountDiagramViewport(container, [svg], { onZoom: percent => { zoom.value = percent; } });
  } catch {
    error.value = true;
  }
  onCleanup(() => {
    viewport.value?.destroy();
    viewport.value = undefined;
    svg.setAttribute('viewBox', original);
  });
}, { flush: 'post' });
</script>

<template>
  <div class="law-diagram-preview">
    <p v-if="loading" role="status">{{ t('diagrams.previewLoading') }}</p>
    <p v-if="error" role="status">{{ t('diagrams.previewUnavailable') }}</p>
    <div v-if="viewport" class="law-actions law-diagram-controls" role="group" :aria-label="t('diagrams.viewportControls')">
      <button type="button" :aria-label="t('diagrams.zoomOut')" @click="viewport.zoomOut()">−</button>
      <button type="button" @click="viewport.fit()">{{ t('diagrams.fit') }}</button>
      <button type="button" :aria-label="t('diagrams.actualSize')" @click="viewport.actualSize()">1:1</button>
      <button type="button" :aria-label="t('diagrams.zoomIn')" @click="viewport.zoomIn()">+</button>
      <span class="law-muted">{{ t('diagrams.zoomLevel', { percent: zoom }) }}</span>
    </div>
    <div ref="host" :hidden="error || loading" class="law-diagram-viewport" tabindex="0" role="region" :aria-label="label"></div>
  </div>
</template>
