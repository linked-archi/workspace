<script setup lang="ts">
import { computed } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import { useWorkspace } from './context';
import { useSessionStore } from '../stores/session';
import JumpTo from './JumpTo.vue';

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
  return t('model.indicator', { model: model.label, version: model.base.label ?? model.base.id });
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

const identity = computed(() => session.capabilities?.identity);
const initials = computed(() => (identity.value?.name ?? '')
  .split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join(''));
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
      <span class="law-chip law-chip--model" :title="t('model.title')">{{ modelText }}</span>
      <span v-if="session.capabilities && !session.canWrite" class="law-chip law-chip--quiet">{{ t('source.readOnly') }}</span>
      <span class="law-chip" :class="{ 'law-chip--draft': session.draftChanges > 0 }" aria-live="polite">{{ draftText }}</span>
      <span v-if="identity" class="law-avatar" role="img" :aria-label="identity.name" :title="identity.name">{{ initials }}</span>
    </div>
  </header>
</template>
