<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import { useWorkspace } from './context';
import { useSessionStore } from '../stores/session';
import JumpTo from './JumpTo.vue';
import ModelChooser from './ModelChooser.vue';

const { t, config } = useWorkspace();
const session = useSessionStore();

interface NavLink {
  readonly to: RouteLocationRaw;
  readonly label: string;
}

const links = computed<NavLink[]>(() => {
  const list: NavLink[] = [
    { to: { name: 'home' }, label: t('nav.home') },
    { to: { name: 'inventory' }, label: t('nav.inventory') },
  ];
  if (config.features.reports) list.push({ to: { name: 'reports' }, label: t('nav.reports') });
  if (config.features.diagrams) list.push({ to: { name: 'diagrams' }, label: t('nav.diagrams') });
  // The host's own screens after the workspace's; Administration, for few, stays last (Req 4.5, WD-85).
  for (const screen of config.screens) {
    list.push({ to: { name: 'host-screen', params: { id: screen.id } }, label: screen.label });
  }
  // Administration only for those the source allows (Req 4.1).
  if (config.features.admin && session.capabilities?.administer === true) {
    list.push({ to: { name: 'admin' }, label: t('nav.admin') });
  }
  return list;
});

const modelText = computed(() => {
  if (session.status === 'opening') return t('model.opening');
  const model = session.openModel;
  if (!model) return t('model.none');
  return t('model.indicator', { model: session.modelLabel, version: model.base.label ?? model.base.id });
});

const draftText = computed(() => {
  const count = session.draftChanges;
  if (count === 0) return t('draft.none');
  return count === 1 ? t('draft.one') : t('draft.many', { count });
});

// The host's name and mark in place of Linked.Archi's (Req 1.10, WD-85). A host that names itself and
// gives no product name gets none, so its name reads as given.
const brandName = config.branding.name ?? 'Linked.Archi';
const brandProduct = config.branding.product
  ?? (config.branding.name === undefined ? t('brand.product') : undefined);

// The account's name, for a hosted platform its verified address. An account without one shows no avatar.
const accountName = computed(() => session.capabilities?.identity?.name);
const initials = computed(() => (accountName.value ?? '')
  .split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join(''));

// The Sign out button is shown only when the host supplied a sign-out function (Req 1.11, WD-86).
// If there is unsaved work, the top bar asks for confirmation before it calls that function. The browser's
// own question about leaving the page would come too late, after the host had ended the session.
// Signing out also deletes the drafts that the browser keeps for the account, on this and on other models. The
// question says how many there are, because the page does not show the others (WD-95).
const confirming = ref(false);
const draftsToDelete = ref(0);
const confirmText = computed(() => {
  const count = draftsToDelete.value;
  if (count === 0) return t('account.signOutUnsaved');
  return count === 1 ? t('account.signOutDraft') : t('account.signOutDrafts', { count });
});
const question = useId();
const signOutButton = ref<HTMLButtonElement | null>(null);
const confirmButton = ref<HTMLButtonElement | null>(null);
watch(() => session.unsavedWork, unsaved => { if (!unsaved) confirming.value = false; });

async function askSignOut(): Promise<void> {
  draftsToDelete.value = await session.countAccountDrafts();
  if (!session.unsavedWork && draftsToDelete.value === 0) return signOut();
  confirming.value = true;
  await nextTick();
  confirmButton.value?.focus();
}
async function cancelSignOut(): Promise<void> {
  confirming.value = false;
  await nextTick();
  signOutButton.value?.focus();
}
async function signOut(): Promise<void> {
  const hostSignOut = config.signOut;
  if (!hostSignOut || await session.signOut(hostSignOut, t('account.signOutFailed'))) return;
  // Sign-out failed. Hide the confirmation and return focus to the Sign out button, so it can be tried again.
  confirming.value = false;
  await nextTick();
  signOutButton.value?.focus();
}
</script>

<template>
  <header class="law-topbar">
    <span class="law-brand">
      <img v-if="config.branding.mark" class="law-brand-logo" :src="config.branding.mark" alt="">
      <span v-else class="law-brand-mark" aria-hidden="true"></span>{{ brandName }}
      <span v-if="brandProduct" class="law-brand-product">{{ brandProduct }}</span></span>
    <nav class="law-nav" :aria-label="t('nav.label')">
      <RouterLink
        v-for="link in links"
        :key="link.label"
        :to="link.to"
        class="law-nav-link"
        exact-active-class="is-active"
      >{{ link.label }}</RouterLink>
    </nav>
    <JumpTo />
    <div class="law-status">
      <!-- The name opens the list of models when the source has one and the host can open what it lists (Req 4.6, WD-92). -->
      <ModelChooser v-if="config.modelAddress && session.offersModelChoices" :text="modelText" />
      <span v-else class="law-chip law-chip--model" :title="t('model.title')">{{ modelText }}</span>
      <span v-if="session.capabilities && !session.canWrite" class="law-chip law-chip--quiet">{{ t('source.readOnly') }}</span>
      <span class="law-chip" :class="{ 'law-chip--draft': session.draftChanges > 0 }" aria-live="polite">{{ draftText }}</span>
      <span v-if="accountName" class="law-avatar" role="img" :aria-label="accountName" :title="accountName">{{ initials }}</span>
      <button v-if="config.signOut" ref="signOutButton" type="button" class="law-signout"
        :disabled="session.busy || session.signingOut" @click="askSignOut">{{ t('account.signOut') }}</button>
    </div>
  </header>
  <div v-if="confirming" class="law-banner" role="group" :aria-labelledby="question">
    <span :id="question">{{ confirmText }}</span>
    <button ref="confirmButton" type="button" :disabled="session.signingOut" @click="signOut">{{ t('account.signOut') }}</button>
    <button type="button" :disabled="session.signingOut" @click="cancelSignOut">{{ t('action.cancel') }}</button>
  </div>
</template>
