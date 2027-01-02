<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue';
import { useRouter } from 'vue-router';
import { memberMark } from '../sources/account';
import { useSessionStore } from '../stores/session';
import { useWorkspace } from './context';

// The account's mark in the top bar (Req 4.7, WD-96). With a source that keeps the account's settings, the mark is a
// button that shows the name, the address and a link to Settings. With any other source it is the mark alone, as
// before. Sign out is a button of its own beside it (WD-86).
const { t } = useWorkspace();
const session = useSessionStore();
const router = useRouter();
const identity = computed(() => session.capabilities?.identity);
// The account has the name as it is now. The identity has the name as it was when the page loaded, which is out of
// date after the person changes the name in Settings.
const name = computed(() => session.account ? session.account.name : identity.value?.name);
const address = computed(() => identity.value?.address);
const shown = computed(() => name.value ?? address.value);
const initials = computed(() => (shown.value ?? '')
  .split(/\s+/).filter(Boolean).slice(0, 2).map(part => [...part][0]?.toUpperCase() ?? '').join(''));
// How the other members see an account without a name.
const unnamed = computed(() => {
  const mark = identity.value?.actorId === undefined ? undefined : memberMark(identity.value.actorId);
  return mark ? t('review.authorMember', { mark }) : t('account.noName');
});

const open = ref(false);
const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const panel = useId();

/** Closes the panel when the person presses outside it. A press inside the workspace's shadow root is in the event's path. */
function pressedOutside(event: Event): void {
  if (root.value && !event.composedPath().includes(root.value)) close();
}
function listen(on: boolean): void {
  const page = root.value?.ownerDocument;
  if (on) page?.addEventListener('pointerdown', pressedOutside, true);
  else page?.removeEventListener('pointerdown', pressedOutside, true);
}
function show(): void {
  open.value = true;
  listen(true);
}
/** Closes the panel. With `refocus`, the focus goes back to the button, as after the Escape key. */
async function close(refocus = false): Promise<void> {
  if (!open.value) return;
  open.value = false;
  listen(false);
  if (!refocus) return;
  await nextTick();
  trigger.value?.focus();
}
/** Closes the panel when the focus leaves it for another part of the page, as with the Tab key. */
function focusLeft(event: FocusEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && !root.value?.contains(next)) void close();
}
// Another screen closes the panel, also when the person went there with Back or Forward.
const stopWatchingRoutes = router.afterEach(() => { void close(); });
onBeforeUnmount(() => {
  listen(false);
  stopWatchingRoutes();
});
</script>

<template>
  <div v-if="session.offersAccount" ref="root" class="law-account" @keydown.esc="close(true)" @focusout="focusLeft">
    <button ref="trigger" type="button" class="law-avatar law-account-trigger" :class="{ 'law-avatar--blank': !initials }"
      :aria-expanded="open" :aria-controls="open ? panel : undefined" :title="shown ?? t('account.menu')"
      :aria-label="shown ? t('account.menuOf', { name: shown }) : t('account.menu')"
      @click="open ? close() : show()">{{ initials }}</button>
    <div v-if="open" :id="panel" class="law-account-panel">
      <p class="law-account-name">{{ name ?? unnamed }}</p>
      <p v-if="address" class="law-account-address">{{ address }}</p>
      <RouterLink class="law-link" :to="{ name: 'settings' }" @click="close()">{{ t('account.settings') }}</RouterLink>
    </div>
  </div>
  <span v-else-if="shown" class="law-avatar" role="img" :aria-label="shown" :title="shown">{{ initials }}</span>
</template>
