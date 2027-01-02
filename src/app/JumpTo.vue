<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import { useRouter } from 'vue-router';
import { useSessionStore } from '../stores/session';
import { useWorkspace } from './context';
import { imageUrl } from './image-url';

const { t } = useWorkspace();
const session = useSessionStore();
const router = useRouter();
const trigger = ref<HTMLButtonElement>();
const dialog = ref<HTMLDialogElement>();
const search = ref<HTMLInputElement>();
const lists = ref<HTMLElement>();
const titleId = useId();
const statusId = useId();
const searchesId = useId();
const query = ref('');
const text = computed(() => query.value.trim());
const available = computed(() => session.status === 'open' && !!session.openModel);
const results = computed(() => text.value ? session.jumpResults(text.value).map(result => ({
  ...result,
  image: imageUrl(result.glyph, dialog.value?.ownerDocument.baseURI),
})) : []);
// The account's favourite searches of Inventory, under the elements (Req 4.2, 6.7).
const searches = computed(() => session.jumpSearches(text.value));

let workspace: HTMLElement | null = null;
let opener: HTMLElement | undefined;
let restoreFocus = true;

function show(fromButton: boolean) {
  const panel = dialog.value;
  if (!available.value || !panel || panel.open) return;

  const root = panel.getRootNode() as Document | ShadowRoot;
  const active = root.activeElement;
  opener = !fromButton && active instanceof HTMLElement && workspace?.contains(active) ? active : trigger.value;
  restoreFocus = true;
  query.value = '';
  panel.showModal();
  search.value?.focus();
}

function onClose() {
  if (dialog.value?.open) return;
  query.value = '';
  if (restoreFocus && opener?.isConnected) opener.focus();
  opener = undefined;
}

function shortcut(event: KeyboardEvent) {
  if (!available.value || event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey
    || (!event.ctrlKey && !event.metaKey) || event.key.toLowerCase() !== 'k') return;

  // Only the closest workspace in the event path owns its keyboard shortcut (Req 4.2, WD-3).
  const owner = event.composedPath().find(node => node instanceof HTMLElement && node.classList.contains('law-root'));
  if (owner !== workspace) return;
  event.preventDefault();
  show(false);
}

onMounted(() => {
  workspace = trigger.value?.closest('.law-root') ?? null;
  workspace?.addEventListener('keydown', shortcut);
});
onBeforeUnmount(() => workspace?.removeEventListener('keydown', shortcut));

function select(iri: string) {
  restoreFocus = false;
  dialog.value?.close();
  void router.push({ name: 'element', query: { iri } });
}

function openSearch(id: string) {
  restoreFocus = false;
  dialog.value?.close();
  void router.push({ name: 'inventory', query: { search: id } });
}

function navigate(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    dialog.value?.close();
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const input = search.value;
  if (event.target === input && event.key === 'Enter') {
    const first = results.value[0];
    const search = searches.value[0];
    if (first || search) event.preventDefault();
    if (first) select(first.iri);
    else if (search) openSearch(search.id);
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

  const buttons = Array.from(lists.value?.querySelectorAll('button') ?? []);
  const from = buttons.indexOf(event.target as HTMLButtonElement);
  if (from < 0 && event.target !== input) return;
  const next = event.key === 'ArrowDown' ? buttons[from + 1] : buttons[from - 1] ?? input;
  if (next) {
    event.preventDefault();
    next.focus();
  }
}
</script>

<template>
  <div class="law-jump">
    <button ref="trigger" type="button" class="law-jump-trigger" aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K" :disabled="!available" @click="show(true)">
      {{ t('jump.title') }} <kbd aria-hidden="true">Ctrl/⌘+K</kbd>
    </button>
    <dialog ref="dialog" class="law-jump-dialog" :aria-labelledby="titleId" @keydown="navigate" @close="onClose">
      <div class="law-jump-header">
        <h2 :id="titleId">{{ t('jump.title') }}</h2>
        <button type="button" @click="dialog?.close()">{{ t('action.close') }}</button>
      </div>
      <input ref="search" v-model="query" type="search" :aria-label="t('jump.search')" :placeholder="t('jump.placeholder')"
        :aria-controls="statusId" autocomplete="off" autofocus>
      <p :id="statusId" class="law-jump-message" role="status" aria-atomic="true">
        {{ !text ? '' : results.length ? t('jump.showing', { count: results.length })
          : searches.length ? t('jump.onlySearches', { count: searches.length }) : t('jump.empty') }}
      </p>
      <div ref="lists">
        <ul v-if="results.length" class="law-jump-results" :aria-label="t('jump.results')">
          <li v-for="result in results" :key="result.iri">
            <button type="button" class="law-jump-result" @click="select(result.iri)">
              <img v-if="result.image" :src="result.image" alt="" width="20" height="20" decoding="async" referrerpolicy="no-referrer">
              <span>{{ result.label }}</span>
              <small>{{ result.typeLabel }}</small>
            </button>
          </li>
        </ul>
        <template v-if="searches.length">
          <h3 :id="searchesId">{{ t('jump.searches') }}</h3>
          <ul class="law-jump-results" :aria-labelledby="searchesId">
            <li v-for="search in searches" :key="search.id">
              <button type="button" class="law-jump-result" @click="openSearch(search.id)">{{ search.name }}</button>
            </li>
          </ul>
        </template>
      </div>
    </dialog>
  </div>
</template>
