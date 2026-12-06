<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';

defineProps<{ panelId: string }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useWorkspace();
const session = useSessionStore();
const panel = ref<HTMLElement>();
const viewSelect = ref<HTMLSelectElement>();
const nameInput = ref<HTMLInputElement>();
const name = ref('');
const selectedId = ref(session.activeInventoryView?.id ?? '');
const status = ref('');
const ready = computed(() => session.savedInventoryViewsStatus === 'ready');
const selected = computed(() => session.savedInventoryViews.find(view => view.id === selectedId.value));
const busy = computed(() => session.savedInventoryViewsBusy || session.busy);
const error = computed(() => {
  switch (session.savedInventoryViewsError) {
    case 'duplicate': return t('inventory.savedViewError.duplicate');
    case 'findings': return t('inventory.savedViewError.findings');
    case 'name': return t('inventory.savedViewError.name');
    case 'storage': return t('inventory.savedViewError.storage');
  }
  return session.savedInventoryViewsStatus === 'error' ? t('inventory.savedViewError.storage') : '';
});

onMounted(() => (busy.value ? panel.value : viewSelect.value ?? nameInput.value ?? panel.value)?.focus());

async function saveView() {
  const title = name.value.trim();
  if (!title || !ready.value || busy.value) return;
  status.value = '';
  if (!await session.saveInventoryView(title)) return;
  name.value = '';
  selectedId.value = session.savedInventoryViews.find(view => view.name === title)?.id ?? '';
  status.value = t('inventory.viewSaved', { name: title });
  await nextTick();
  viewSelect.value?.focus();
}

async function applyView() {
  const view = selected.value;
  if (!view || busy.value) return;
  status.value = '';
  if (await session.applyInventoryView(view.id)) status.value = t('inventory.viewApplied', { name: view.name });
  await nextTick();
  viewSelect.value?.focus();
}

async function removeView() {
  const view = selected.value;
  if (!view || busy.value) return;
  status.value = '';
  if (!await session.removeInventoryView(view.id)) return;
  selectedId.value = '';
  status.value = t('inventory.viewRemoved', { name: view.name });
  await nextTick();
  (viewSelect.value ?? nameInput.value)?.focus();
}

async function saveCatalog() {
  const title = name.value.trim();
  if (!title || !session.canSaveInventoryCatalog || busy.value) return;
  status.value = '';
  if (!await session.saveInventoryCatalog(title)) return;
  name.value = '';
  status.value = t('inventory.catalogSaved', { name: title });
  await nextTick();
  nameInput.value?.focus();
}
</script>

<template>
  <section :id="panelId" ref="panel" class="law-panel law-inventory-saved-views" tabindex="-1"
    :aria-label="t('inventory.savedViews')" :aria-busy="busy || session.savedInventoryViewsStatus === 'loading'"
    @keydown.esc.stop.prevent="emit('close')">
    <p v-if="session.savedInventoryViewsStatus === 'loading'" role="status">{{ t('inventory.savedViewsLoading') }}</p>
    <p v-if="ready" class="law-muted">
      {{ t(session.savedInventoryViewsDurable ? 'inventory.savedViewsBrowser' : 'inventory.savedViewsSession') }}
    </p>
    <div v-if="ready && session.savedInventoryViews.length" class="law-inventory-saved-controls">
      <label>
        {{ t('inventory.savedView') }}
        <select ref="viewSelect" v-model="selectedId" :disabled="busy" @change="status = ''">
          <option value="" disabled>{{ t('inventory.chooseSavedView') }}</option>
          <option v-for="view in session.savedInventoryViews" :key="view.id" :value="view.id">{{ view.name }}</option>
        </select>
      </label>
      <div class="law-actions">
        <button type="button" :disabled="!selected || busy" @click="applyView">{{ t('inventory.applyView') }}</button>
        <button type="button" :disabled="!selected || busy" @click="removeView">{{ t('inventory.removeView') }}</button>
      </div>
    </div>
    <p v-else-if="ready" class="law-muted">{{ t('inventory.noSavedViews') }}</p>
    <form v-if="ready || session.canSaveInventoryCatalog" class="law-inventory-saved-controls" @submit.prevent="saveView">
      <label>
        {{ t('inventory.viewName') }}
        <input ref="nameInput" v-model="name" autocomplete="off" required :disabled="busy" @input="status = ''">
      </label>
      <div class="law-actions">
        <button v-if="ready" type="submit" :disabled="!name.trim() || busy">{{ t('inventory.saveView') }}</button>
        <button v-if="session.canSaveInventoryCatalog" type="button" :disabled="!name.trim() || busy" @click="saveCatalog">
          {{ t('inventory.saveCatalog') }}
        </button>
      </div>
    </form>
    <p v-if="session.canSaveInventoryCatalog" class="law-muted">{{ t('inventory.catalogScope') }}</p>
    <p v-if="status" role="status">{{ status }}</p>
    <p v-if="error" class="law-alert" role="alert">{{ error }}</p>
  </section>
</template>
