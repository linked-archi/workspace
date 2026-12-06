<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { PropertyShape } from '@linked.archi/kernel/property-shapes';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import PropertyEditor from '../element/PropertyEditor.vue';

const props = defineProps<{
  field: PropertyShape;
  iri: string;
  columnId: string;
}>();
const emit = defineEmits<{ complete: []; dismiss: [] }>();
const { t } = useWorkspace();
const session = useSessionStore();
const panel = ref<HTMLElement>();
let observer: IntersectionObserver | undefined;

onMounted(() => {
  const editor = panel.value;
  editor?.showPopover?.();
  editor?.querySelector<HTMLElement>('input:enabled, textarea:enabled, select:enabled, button:enabled')?.focus();
  const cell = editor?.parentElement;
  const viewport = cell?.closest('.law-inventory-viewport');
  if (cell && viewport && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting && !session.busy) emit('dismiss');
    }, { root: viewport });
    observer.observe(cell);
  }
});
onBeforeUnmount(() => observer?.disconnect());

function toggle(event: ToggleEvent) {
  if (event.newState === 'closed') emit('dismiss');
}

function cancel() {
  if (!session.busy) emit('complete');
}
</script>

<template>
  <section ref="panel" class="law-inventory-cell-editor" role="dialog" popover="auto"
    :aria-label="t('inventory.editField', { field: props.field.label })"
    @toggle="toggle" @dblclick.stop @keydown.stop @keydown.esc.prevent="cancel">
    <PropertyEditor :field="field" :inventory-cell="{ iri, columnId }" @applied="emit('complete')" @cancel="cancel" />
  </section>
</template>
