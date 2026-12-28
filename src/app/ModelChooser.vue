<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { useSessionStore } from '../stores/session';
import { useWorkspace } from './context';

/** The text of the button that opens the list: the name and the version of the open model. */
defineProps<{ readonly text: string }>();

const { t, config } = useWorkspace();
const session = useSessionStore();
const trigger = ref<HTMLButtonElement>();
const dialog = ref<HTMLDialogElement>();
const closeButton = ref<HTMLButtonElement>();
const titleId = useId();
const query = ref('');

// A list with more models than this has a search field.
const MOST_WITHOUT_SEARCH = 10;

/**
 * Returns the address that the host gives for a model. Returns `undefined` if the host's function throws, or if the
 * address is not an http or https address, because the workspace links to no other kind of page.
 */
function addressOf(id: string, workspaceId: string): string | undefined {
  try {
    const address: unknown = config.modelAddress?.({ id, workspaceId });
    if (typeof address !== 'string' || address.trim() === '') return undefined;
    const url = new URL(address, document.baseURI);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const byName = (a: { name: string; id: string }, b: { name: string; id: string }) =>
  a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

const workspaces = computed(() => session.modelChoices.map(workspace => ({
  id: workspace.id,
  name: workspace.name,
  models: workspace.models.map(model => {
    const open = model.current === true && session.openModel !== null;
    // The open model is listed under the name that the top bar shows. That name comes from the model itself, so it is
    // known also when the source has none.
    const name = (open && session.openModel?.label) || model.label || model.id;
    return { id: model.id, name, open, address: addressOf(model.id, workspace.id) };
  }).sort(byName),
})).sort(byName));

const total = computed(() => workspaces.value.reduce((count, workspace) => count + workspace.models.length, 0));
const searchable = computed(() => total.value > MOST_WITHOUT_SEARCH);
const wanted = computed(() => searchable.value ? query.value.trim().toLowerCase() : '');
const found = computed(() => workspaces.value.map(workspace => ({
  ...workspace,
  models: workspace.models.filter(model => [model.name, model.id].some(text => text.toLowerCase().includes(wanted.value))),
})).filter(workspace => workspace.models.length > 0));

const message = computed(() => {
  if (session.modelChoicesStatus === 'loading') return t('models.loading');
  if (session.modelChoicesStatus !== 'ready') return '';
  if (total.value === 0) return t('models.none');
  if (wanted.value === '') return '';
  const count = found.value.reduce((sum, workspace) => sum + workspace.models.length, 0);
  return count === 0 ? t('models.noMatch') : t('models.showing', { count, total: total.value });
});

function show(): void {
  if (!dialog.value || dialog.value.open) return;
  query.value = '';
  dialog.value.showModal();
  void session.loadModelChoices();
}

function readAgain(): void {
  // This button disappears while the list is read, so the focus moves to a button that stays.
  closeButton.value?.focus();
  void session.loadModelChoices();
}

/**
 * Closes the list when the person chooses the model that is open already. With a key held down the browser opens the
 * link in a new tab or window, and the list stays.
 */
function choose(event: MouseEvent, open: boolean): void {
  if (!open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  dialog.value?.close();
}
</script>

<template>
  <button ref="trigger" type="button" class="law-models-trigger" aria-haspopup="dialog" :title="t('models.open')" @click="show">
    <span class="law-models-trigger-text">{{ text }}</span><span aria-hidden="true">▾</span>
  </button>
  <dialog ref="dialog" class="law-models-dialog" :aria-labelledby="titleId" @close="trigger?.focus()">
    <div class="law-models-header">
      <h2 :id="titleId">{{ t('models.title') }}</h2>
      <button ref="closeButton" type="button" @click="dialog?.close()">{{ t('action.close') }}</button>
    </div>
    <input v-if="searchable" v-model="query" type="search" :aria-label="t('models.search')"
      :placeholder="t('models.searchPlaceholder')" autocomplete="off">
    <p class="law-models-message" role="status" aria-atomic="true">{{ message }}</p>
    <div v-if="session.modelChoicesStatus === 'error'" class="law-alert" role="alert">
      <p>{{ t('models.failed') }} {{ session.modelChoicesError }}</p>
      <button type="button" @click="readAgain">{{ t('models.tryAgain') }}</button>
    </div>
    <template v-for="workspace in found" :key="workspace.id">
      <h3 :id="`${titleId}-${workspace.id}`">{{ workspace.name }}</h3>
      <ul class="law-models-list" :aria-labelledby="`${titleId}-${workspace.id}`">
        <li v-for="model in workspace.models" :key="model.id">
          <a class="law-models-choice" :href="model.address" :aria-current="model.open ? 'page' : undefined"
            @click="choose($event, model.open)">
            <span class="law-models-name">{{ model.name }}</span>
            <span v-if="model.open" class="law-models-now">{{ t('models.openNow') }}</span>
            <small v-if="model.name !== model.id">{{ model.id }}</small>
          </a>
        </li>
      </ul>
    </template>
  </dialog>
</template>
