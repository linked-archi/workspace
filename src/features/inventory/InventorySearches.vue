<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useId, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useWorkspace } from '../../app/context';
import { SEARCH_DESCRIPTION_LENGTH, SEARCH_NAME_LENGTH, type SearchMark } from '../../sources/model-searches';
import type { InventorySearch, InventorySearchOutcome } from '../../stores/inventory-searches';
import { useSessionStore } from '../../stores/session';
import { authorWord } from '../review/review-words';

// The searches of Inventory for the open model (Req 6.7, WD-97). The session keeps the list and the open search.
// This component keeps the form that is open and what the last action said.
defineProps<{ panelId: string }>();
const emit = defineEmits<{ close: [] }>();
const { config, t } = useWorkspace();
const session = useSessionStore();
const router = useRouter();
const panel = ref<HTMLElement>();
const addressField = ref<HTMLInputElement>();
const groupId = useId();
const actionsId = useId();
const find = ref('');
const status = ref('');
const problem = ref('');
const name = ref('');
const description = ref('');
/** The form that is open: for a new search, or for one change to the search with the identifier. */
const form = shallowRef<{ kind: 'new' } | { kind: 'rename' | 'copy' | 'remove'; id: string }>();
/** The identifier of the search whose actions are shown. */
const actionsFor = ref('');
/** An address that the browser did not let the page copy. It is shown, selected, for the person to copy. */
const address = shallowRef<{ name: string; href: string }>();

const ready = computed(() => session.inventorySearchesStatus === 'ready');
const busy = computed(() => session.inventorySearchesBusy || session.busy);
const atSource = computed(() => session.inventorySearchesKept === 'source');
const active = computed(() => session.activeInventorySearch);
const canAdd = computed(() => session.inventorySearchRights({ shared: false, own: true }).add);
const canSave = computed(() => !!active.value && session.inventorySearchRights(active.value).change);
// A search has an address only where the page's address names the screen (Req 4.3).
const linkable = computed(() => atSource.value && config.routing.mode !== 'memory');

const groups = computed(() => {
  const wanted = find.value.trim().toLocaleLowerCase();
  const shown = session.inventorySearches.filter(search => !wanted
    || [search.name, search.description ?? ''].some(text => text.toLocaleLowerCase().includes(wanted)));
  return ([
    ['favourites', shown.filter(search => search.favourite)],
    ['mine', shown.filter(search => !search.favourite && search.own)],
    ['shared', shown.filter(search => !search.favourite && !search.own)],
  ] as const).filter(([, searches]) => searches.length).map(([key, searches]) => ({ key, searches }));
});

onMounted(() => {
  panel.value?.focus();
  // Somebody may have shared, changed or removed a search since the list was read.
  void session.loadInventorySearches();
});

// With another model, or another place where its searches are kept, nothing of the earlier list applies.
watch([() => session.openModel, () => session.inventorySearchesKept], () => {
  clear();
  form.value = undefined;
  actionsFor.value = '';
  find.value = '';
});
// A search that somebody removed has no form and no actions any more. The same holds for a search on which the
// account can take no action any more, for example after its role was lowered.
watch(() => session.inventorySearches.filter(hasActions).map(search => search.id), ids => {
  const open = form.value;
  if (open && open.kind !== 'new' && !ids.includes(open.id)) form.value = undefined;
  if (actionsFor.value && !ids.includes(actionsFor.value)) actionsFor.value = '';
});

function clear() {
  status.value = '';
  problem.value = '';
  address.value = undefined;
}

function rights(search: InventorySearch) {
  return session.inventorySearchRights(search);
}

/**
 * The actions that the panel offers on a search, besides opening it and marking it as a favourite. A search that
 * this version of the workspace cannot read has no address and no copy, and Inventory does not open with it.
 */
function offered(search: InventorySearch) {
  const { add, change, share, unshare, mark } = rights(search);
  const readable = !!search.settings;
  return {
    change, share, unshare, address: linkable.value && readable, opensFirst: mark && readable,
    copy: add && !change && readable,
  };
}

function hasActions(search: InventorySearch): boolean {
  return Object.values(offered(search)).some(Boolean);
}

/** Who shared a search. Another member is named as Review names an author (Req 9.7). */
function sharedBy(search: InventorySearch): string {
  if (!search.shared) return '';
  if (search.own) return t('inventory.searchSharedOwn');
  const author = search.authorId === undefined ? undefined
    : authorWord(t, { authorId: search.authorId, authorName: search.authorName }, session.capabilities?.identity,
      config.privacy.showContactDetails);
  return author ? t('inventory.searchSharedBy', { name: author }) : t('inventory.searchSharedOther');
}

/** Whose searches a change is made among, which decides what a refusal for a name or a limit says. */
type Among = 'own' | 'shared' | 'author';

function refusal(outcome: Exclude<InventorySearchOutcome, 'done'>, among: Among = 'own', saving = false): string {
  if (outcome === 'exists') return t(among === 'shared' ? 'inventory.searchRefused.existsShared'
    : among === 'author' ? 'inventory.searchRefused.existsAuthor' : 'inventory.searchRefused.exists');
  if (outcome === 'limit') return t(among === 'shared' ? 'inventory.searchRefused.limitShared'
    : among === 'author' ? 'inventory.searchRefused.limitAuthor' : 'inventory.searchRefused.limit');
  if (outcome === 'changed' && saving) return t('inventory.searchRefused.changedSave');
  return t(`inventory.searchRefused.${outcome}`);
}

/**
 * Runs one action and says how it ended. Returns `true` if it was done. Says nothing if another model was opened
 * in the meantime.
 *
 * `among` says whose searches the action changes, for a refusal about a name or a limit. `saving` says that the
 * action saves to the open search, which can be saved again over the version of somebody else.
 */
async function run(action: () => Promise<InventorySearchOutcome>, done: string,
  { among, saving }: { among?: Among; saving?: boolean } = {}): Promise<boolean> {
  if (busy.value) return false;
  clear();
  const model = session.openModel;
  const outcome = await action();
  if (session.openModel !== model) return false;
  if (outcome === 'done') status.value = done;
  else problem.value = refusal(outcome, among, saving);
  return outcome === 'done';
}

/** Moves the focus to a control of a search's entry, or to the panel if the search is no longer listed. */
async function focusEntry(id: string, part: 'name' | 'favourite' | 'actions' = 'name') {
  await nextTick();
  const entry = [...panel.value?.querySelectorAll<HTMLElement>('[data-search]') ?? []].find(item => item.dataset.search === id);
  (entry?.querySelector<HTMLElement>(`[data-part="${part}"]`) ?? entry?.querySelector<HTMLElement>('[data-part="name"]') ?? panel.value)?.focus();
}

/**
 * Moves the focus to the first field of the open form and selects its text. The function focuses the field before
 * it selects the text, because selecting the text does not focus the field in every browser.
 */
async function focusForm() {
  await nextTick();
  const field = panel.value?.querySelector<HTMLInputElement>('[data-search-form] input');
  field?.focus();
  field?.select();
}

async function open(search: InventorySearch) {
  if (busy.value) return;
  clear();
  const model = session.openModel;
  const outcome = await session.openInventorySearch(search.id);
  if (session.openModel !== model) return;
  if (outcome === 'done') emit('close');
  else problem.value = refusal(outcome);
}

async function save() {
  const open = active.value;
  if (!open) return;
  // A save changes neither the name nor the sharing of the search, so it is not refused for a name or a limit.
  await run(() => session.saveInventorySearch(), t('inventory.searchDone.saved', { name: open.name }), { saving: true });
  await focusEntry(open.id);
}

/** Closes the open search. Inventory goes back to no filters and to its own columns. */
function close() {
  const open = active.value;
  if (!open || busy.value) return;
  clear();
  session.closeInventorySearch(true);
  status.value = t('inventory.searchDone.closed', { name: open.name });
  panel.value?.focus();
}

function startNew() {
  clear();
  form.value = { kind: 'new' };
  name.value = '';
  description.value = '';
  void focusForm();
}

async function saveNew() {
  const title = name.value.trim();
  if (!title || !ready.value || !canAdd.value) return;
  if (!await run(() => session.saveInventorySearchAs(title, description.value), t('inventory.searchDone.saved', { name: title }))) return;
  form.value = undefined;
  await focusEntry(session.activeInventorySearch?.id ?? '');
}

async function saveCatalog() {
  const title = name.value.trim();
  if (!title || !session.canSaveInventoryCatalog || busy.value) return;
  clear();
  if (!await session.saveInventoryCatalog(title)) return;
  name.value = '';
  status.value = t('inventory.catalogSaved', { name: title });
  await focusForm();
}

function start(kind: 'rename' | 'copy' | 'remove', search: InventorySearch) {
  clear();
  form.value = { kind, id: search.id };
  name.value = search.name;
  description.value = search.description ?? '';
  if (kind !== 'remove') void focusForm();
}

async function cancel() {
  const open = form.value;
  form.value = undefined;
  if (open && open.kind !== 'new') await focusEntry(open.id, 'actions');
  else panel.value?.focus();
}

async function rename(search: InventorySearch) {
  const title = name.value.trim();
  if (!title) return;
  const change = atSource.value ? { name: title, description: description.value } : { name: title };
  if (!await run(() => session.changeInventorySearch(search.id, change), t('inventory.searchDone.renamed', { name: title }),
    { among: search.shared ? 'shared' : 'own' })) return;
  form.value = undefined;
  await focusEntry(search.id);
}

async function copy(search: InventorySearch) {
  const title = name.value.trim();
  if (!title) return;
  if (!await run(() => session.copyInventorySearch(search.id, title), t('inventory.searchDone.copied', { name: title }))) return;
  form.value = undefined;
  await focusEntry(search.id);
}

async function remove(search: InventorySearch) {
  if (!await run(() => session.removeInventorySearch(search.id), t('inventory.searchDone.removed', { name: search.name }))) return;
  form.value = undefined;
  await focusEntry(search.id);
}

async function share(search: InventorySearch, shared: boolean) {
  // A search whose sharing stops is its author's own again, among the author's other searches.
  const among = shared ? 'shared' : search.own ? 'own' : 'author';
  const done = shared ? 'shared' : search.own ? 'unshared' : 'unsharedOther';
  if (await run(() => session.changeInventorySearch(search.id, { shared }), t(`inventory.searchDone.${done}`, { name: search.name }), { among })) {
    await focusEntry(search.id, 'actions');
  }
}

async function mark(search: InventorySearch, which: SearchMark, set: boolean) {
  const done = which === 'favourite' ? (set ? 'favourite' : 'notFavourite') : (set ? 'opensFirst' : 'notOpensFirst');
  if (await run(() => session.markInventorySearch(search.id, which, set), t(`inventory.searchDone.${done}`, { name: search.name }))) {
    await focusEntry(search.id, which === 'favourite' ? 'favourite' : 'actions');
  }
}

/** Copies the address of a search where the host allows the clipboard. Otherwise selects it for the person to copy. */
async function copyAddress(search: InventorySearch) {
  clear();
  const page = (panel.value?.ownerDocument ?? document).location.href;
  const href = new URL(router.resolve({ name: 'inventory', query: { search: search.id } }).href, page).href;
  try {
    await navigator.clipboard.writeText(href);
    status.value = t('inventory.searchDone.address', { name: search.name });
  } catch {
    address.value = { name: search.name, href };
    status.value = t('inventory.searchAddressSelect');
    await nextTick();
    addressField.value?.focus();
    addressField.value?.select();
  }
}

function toggleActions(search: InventorySearch) {
  form.value = undefined;
  actionsFor.value = actionsFor.value === search.id ? '' : search.id;
}

function escape() {
  if (form.value) void cancel();
  else emit('close');
}
</script>

<template>
  <section :id="panelId" ref="panel" class="law-panel law-inventory-searches" tabindex="-1"
    :aria-label="t('inventory.searches')" :aria-busy="busy || session.inventorySearchesStatus === 'loading'"
    @keydown.esc.stop.prevent="escape">
    <p v-if="session.inventorySearchesStatus === 'loading'" role="status">{{ t('inventory.searchesLoading') }}</p>
    <template v-if="session.inventorySearchesStatus === 'error'">
      <p class="law-alert" role="alert">{{ t('inventory.searchesLoadError') }}</p>
      <div class="law-actions">
        <button type="button" :disabled="busy" @click="session.loadInventorySearches()">{{ t('inventory.searchesRetry') }}</button>
      </div>
    </template>
    <template v-if="ready">
      <p class="law-muted">{{ t(`inventory.searchesKept.${session.inventorySearchesKept}`) }}</p>
      <p v-if="active">{{ t(active.modified ? 'inventory.searchIsModified' : 'inventory.searchIsOpen', { name: active.name }) }}</p>
      <p v-if="active?.outdated" role="status">{{ t('inventory.searchIsOutdated', { name: active.name }) }}</p>
    </template>
    <form v-if="form?.kind === 'new'" class="law-inventory-search-form" data-search-form @submit.prevent="saveNew">
      <label>
        {{ t('inventory.searchName') }}
        <input v-model="name" autocomplete="off" required :maxlength="SEARCH_NAME_LENGTH" :disabled="busy" @input="clear">
      </label>
      <label v-if="ready && canAdd && atSource">
        {{ t('inventory.searchDescription') }}
        <input v-model="description" autocomplete="off" :maxlength="SEARCH_DESCRIPTION_LENGTH" :disabled="busy">
      </label>
      <div class="law-actions">
        <button v-if="ready && canAdd" type="submit" :disabled="!name.trim() || busy">{{ t('inventory.searchSaveNew') }}</button>
        <button v-if="session.canSaveInventoryCatalog" type="button" :disabled="!name.trim() || busy" @click="saveCatalog">
          {{ t('inventory.saveCatalog') }}
        </button>
        <button type="button" :disabled="busy" @click="cancel">{{ t('action.cancel') }}</button>
      </div>
      <p v-if="session.canSaveInventoryCatalog" class="law-muted">{{ t('inventory.catalogScope') }}</p>
    </form>
    <div v-else-if="(ready && (active || canAdd)) || session.canSaveInventoryCatalog" class="law-actions">
      <button v-if="ready && canSave" type="button" :disabled="busy || !active?.modified" @click="save">{{ t('inventory.searchSave') }}</button>
      <button v-if="(ready && canAdd) || session.canSaveInventoryCatalog" type="button" :disabled="busy" @click="startNew">
        {{ t('inventory.searchSaveAs') }}
      </button>
      <button v-if="ready && active" type="button" :disabled="busy" @click="close">{{ t('inventory.searchClose') }}</button>
    </div>
    <template v-if="ready">
      <input v-if="session.inventorySearches.length > 10" v-model="find" type="search" autocomplete="off"
        :aria-label="t('inventory.searchesFind')" :placeholder="t('inventory.searchesFind')">
      <div v-for="group in groups" :key="group.key" class="law-inventory-search-group">
        <h2 v-if="atSource" :id="`${groupId}-${group.key}`">{{ t(`inventory.searchGroup.${group.key}`) }}</h2>
        <ul :aria-labelledby="atSource ? `${groupId}-${group.key}` : undefined" :aria-label="atSource ? undefined : t('inventory.searches')">
          <li v-for="search in group.searches" :key="search.id" class="law-inventory-search" :data-search="search.id">
            <div class="law-inventory-search-line">
              <button v-if="rights(search).mark" type="button" class="law-inventory-search-favourite" data-part="favourite"
                :aria-pressed="search.favourite" :aria-label="t('inventory.searchFavourite', { name: search.name })"
                :disabled="busy" @click="mark(search, 'favourite', !search.favourite)">{{ search.favourite ? '★' : '☆' }}</button>
              <button type="button" class="law-inventory-search-name" data-part="name"
                :aria-current="active?.id === search.id ? 'true' : undefined" :disabled="busy" @click="open(search)">
                {{ search.name }}
              </button>
              <button v-if="hasActions(search)" type="button" data-part="actions" :aria-expanded="actionsFor === search.id"
                :aria-controls="actionsFor === search.id ? `${actionsId}-${search.id}` : undefined"
                :aria-label="t('inventory.searchActions', { name: search.name })" @click="toggleActions(search)">⋯</button>
            </div>
            <p v-if="search.description" class="law-muted">{{ search.description }}</p>
            <p v-if="search.shared || search.opensFirst" class="law-muted">
              {{ [sharedBy(search), search.opensFirst ? t('inventory.searchOpensFirstMark') : ''].filter(Boolean).join(' · ') }}
            </p>
            <div v-if="actionsFor === search.id" :id="`${actionsId}-${search.id}`" class="law-inventory-search-actions">
              <form v-if="form?.kind === 'rename' && form.id === search.id" class="law-inventory-search-form" data-search-form
                @submit.prevent="rename(search)">
                <label>
                  {{ t('inventory.searchName') }}
                  <input v-model="name" autocomplete="off" required :maxlength="SEARCH_NAME_LENGTH" :disabled="busy">
                </label>
                <label v-if="atSource">
                  {{ t('inventory.searchDescription') }}
                  <input v-model="description" autocomplete="off" :maxlength="SEARCH_DESCRIPTION_LENGTH" :disabled="busy">
                </label>
                <div class="law-actions">
                  <button type="submit" :disabled="!name.trim() || busy">{{ t('inventory.searchSaveChange') }}</button>
                  <button type="button" :disabled="busy" @click="cancel">{{ t('action.cancel') }}</button>
                </div>
              </form>
              <form v-else-if="form?.kind === 'copy' && form.id === search.id" class="law-inventory-search-form" data-search-form
                @submit.prevent="copy(search)">
                <label>
                  {{ t('inventory.searchName') }}
                  <input v-model="name" autocomplete="off" required :maxlength="SEARCH_NAME_LENGTH" :disabled="busy">
                </label>
                <div class="law-actions">
                  <button type="submit" :disabled="!name.trim() || busy">{{ t('inventory.searchSaveCopy') }}</button>
                  <button type="button" :disabled="busy" @click="cancel">{{ t('action.cancel') }}</button>
                </div>
              </form>
              <template v-else-if="form?.kind === 'remove' && form.id === search.id">
                <p>{{ t(search.shared ? 'inventory.searchRemoveSharedQuestion' : 'inventory.searchRemoveQuestion', { name: search.name }) }}</p>
                <div class="law-actions">
                  <button type="button" class="law-danger" :disabled="busy" @click="remove(search)">{{ t('inventory.searchRemove') }}</button>
                  <button type="button" :disabled="busy" @click="cancel">{{ t('action.cancel') }}</button>
                </div>
              </template>
              <div v-else class="law-actions">
                <button v-if="offered(search).change" type="button" :disabled="busy" @click="start('rename', search)">
                  {{ t('inventory.searchRename') }}
                </button>
                <button v-if="offered(search).share" type="button" :disabled="busy" @click="share(search, true)">
                  {{ t('inventory.searchShare') }}
                </button>
                <button v-if="offered(search).unshare" type="button" :disabled="busy" @click="share(search, false)">
                  {{ t('inventory.searchStopSharing') }}
                </button>
                <button v-if="offered(search).address" type="button" :disabled="busy" @click="copyAddress(search)">
                  {{ t('inventory.searchCopyAddress') }}
                </button>
                <button v-if="offered(search).opensFirst" type="button" :aria-pressed="search.opensFirst" :disabled="busy"
                  @click="mark(search, 'opensFirst', !search.opensFirst)">{{ t('inventory.searchOpensFirst') }}</button>
                <button v-if="offered(search).copy" type="button" :disabled="busy" @click="start('copy', search)">
                  {{ t('inventory.searchCopy') }}
                </button>
                <button v-if="offered(search).change" type="button" class="law-danger" :disabled="busy" @click="start('remove', search)">
                  {{ t('inventory.searchRemove') }}
                </button>
              </div>
            </div>
          </li>
        </ul>
      </div>
      <p v-if="!session.inventorySearches.length" class="law-muted">{{ t('inventory.searchesEmpty') }}</p>
      <p v-else-if="!groups.length" class="law-muted" role="status">{{ t('inventory.searchesNoMatch') }}</p>
    </template>
    <label v-if="address">
      {{ t('inventory.searchAddress', { name: address.name }) }}
      <input ref="addressField" readonly :value="address.href">
    </label>
    <p v-if="status" role="status">{{ status }}</p>
    <p v-if="problem" class="law-alert" role="alert">{{ problem }}</p>
  </section>
</template>
