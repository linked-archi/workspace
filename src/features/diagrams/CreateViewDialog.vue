<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { ViewKind } from '@linked.archi/kernel/model-manager/interfaces.js';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';
import type { ViewDraft } from '../../model/view-draft';

const props = defineProps<{ draft: ViewDraft; suggestedName?: string }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useWorkspace();
const session = useSessionStore();
const router = useRouter();
const title = useId();
const dialog = ref<HTMLDialogElement>();
const name = ref(props.suggestedName ?? '');
const kind = ref<ViewKind>('Diagram');
const viewpoint = ref('');
const error = ref('');
const viewpoints = computed(() => props.draft.viewpoints.filter(item => item.kinds.includes(kind.value)));

watch(viewpoints, options => {
  if (options.some(item => item.iri === viewpoint.value)) return;
  viewpoint.value = options.find(item => item.iri === props.draft.suggestedViewpoint)?.iri ?? '';
}, { immediate: true });

onMounted(() => dialog.value?.showModal());

async function create() {
  if (session.busy || !name.value.trim()) return;
  error.value = '';
  const iri = await session.createDraftView(props.draft, kind.value, name.value, viewpoint.value);
  if (!iri) {
    error.value = session.actionError || t('diagrams.createError');
    return;
  }
  close();
  await router.push({ name: 'diagrams', query: { view: iri } });
}

function close() {
  dialog.value?.close();
  emit('close');
}

function cancel(event: Event) {
  event.preventDefault();
  if (!session.busy) close();
}
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="title" class="law-inventory-bulk-dialog" @cancel="cancel">
    <div class="law-inventory-bulk-heading">
      <h2 :id="title">{{ t('diagrams.createTitle') }}</h2>
      <button type="button" :disabled="session.busy" @click="close">{{ t('action.cancel') }}</button>
    </div>
    <form class="law-stack" @submit.prevent="create">
      <p>{{ t('diagrams.memberCount', { elements: draft.members.elements.length, relationships: draft.members.relationships.length }) }}</p>
      <label>{{ t('inventory.viewName') }}<input v-model="name" required autofocus :disabled="session.busy"></label>
      <label>{{ t('diagrams.viewKind') }}
        <select v-model="kind" :disabled="session.busy">
          <option v-for="option in draft.kinds" :key="option.kind" :value="option.kind">{{ option.label }}</option>
        </select>
      </label>
      <label v-if="viewpoints.length">{{ t('diagrams.viewpoint') }}
        <select v-model="viewpoint" :disabled="session.busy">
          <option value="">{{ t('diagrams.noViewpoint') }}</option>
          <option v-for="option in viewpoints" :key="option.iri" :value="option.iri">{{ option.label }}</option>
        </select>
      </label>
      <div class="law-actions">
        <button type="submit" class="law-primary" :disabled="session.busy || !name.trim()">{{ t('action.create') }}</button>
      </div>
      <p v-if="error" class="law-alert" role="alert">{{ error }}</p>
    </form>
  </dialog>
</template>
