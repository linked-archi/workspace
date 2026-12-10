<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import type { EditableModel } from '../../model/editor-session';
import { openReviewView, type DiagramFrame } from '../../model/review-diagram';
import DiagramPreview from '../diagrams/DiagramPreview.vue';

const props = defineProps<{
  side: string;
  label: string;
  model: EditableModel;
  snapshot: readonly string[];
  viewIri: string;
  frame?: string;
}>();
const emit = defineEmits<{ bounds: [frame?: DiagramFrame] }>();
const { t } = useWorkspace();
const current = shallowRef<Awaited<ReturnType<typeof openReviewView>>>();
const unavailable = ref(false);

watch([() => props.model, () => props.snapshot, () => props.viewIri], async ([model, snapshot, iri], _, onCleanup) => {
  const controller = new AbortController();
  let result: typeof current.value;
  onCleanup(() => {
    controller.abort();
    result?.model.dispose();
    emit('bounds');
  });
  current.value = undefined;
  unavailable.value = false;
  try {
    result = await openReviewView(model, snapshot, iri, controller.signal);
    if (controller.signal.aborted) result.model.dispose();
    else current.value = result;
  } catch {
    if (!controller.signal.aborted) unavailable.value = true;
  }
}, { immediate: true });
</script>

<template>
  <figure>
    <figcaption><strong>{{ side }}</strong><template v-if="current?.label"> · {{ current.label }}</template></figcaption>
    <p v-if="unavailable" role="status">{{ t('diagrams.previewUnavailable') }}</p>
    <p v-else-if="!current" role="status">{{ t('diagrams.previewLoading') }}</p>
    <p v-else-if="!current.view">{{ t('review.viewAbsent') }}</p>
    <DiagramPreview v-else-if="current.drawn" :view-iri="viewIri" :model="current.model"
      :label="`${side} · ${current.label ?? label}`" :frame="frame" @bounds="emit('bounds', $event)" />
    <p v-else-if="current.view.type === 'Diagram'">{{ t('diagrams.previewEmpty') }}</p>
    <ul v-else-if="current.members.length">
      <li v-for="member in current.members" :key="member.iri">{{ member.label }}</li>
    </ul>
    <p v-else>{{ t('review.noMembers') }}</p>
  </figure>
</template>
