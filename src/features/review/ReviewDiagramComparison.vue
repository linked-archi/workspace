<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { useWorkspace } from '../../app/context';
import type { EditableModel } from '../../model/editor-session';
import { comparisonFrame, type DiagramFrame } from '../../model/review-diagram';
import ReviewViewSide from './ReviewViewSide.vue';

defineProps<{
  viewIri: string;
  label: string;
  diagram: boolean;
  model: EditableModel;
  snapshots: { before: readonly string[]; after: readonly string[] };
}>();
const { t } = useWorkspace();
const open = ref(false);
const bounds = { before: shallowRef<DiagramFrame>(), after: shallowRef<DiagramFrame>() };
const frame = computed(() => comparisonFrame(bounds.before.value, bounds.after.value));
const sides = ['before', 'after'] as const;
</script>

<template>
  <details class="law-review-comparison" name="law-view-comparisons"
    @toggle="open = ($event.currentTarget as HTMLDetailsElement).open">
    <summary>{{ t(diagram ? 'review.compareDiagram' : 'review.compareView') }}</summary>
    <div v-if="open" class="law-review-panes">
      <ReviewViewSide v-for="side in sides" :key="side" :side="t(`review.${side}`)"
        :model="model" :view-iri="viewIri" :label="label" :snapshot="snapshots[side]" :frame="frame"
        @bounds="bounds[side].value = $event" />
    </div>
  </details>
</template>
