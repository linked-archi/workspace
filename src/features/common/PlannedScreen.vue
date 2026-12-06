<script setup lang="ts">
import { useWorkspace } from '../../app/context';

// A screen whose content arrives with a later ticket: it says what it will show, and when.
defineProps<{
  title: string;
  lede: string;
  items: readonly string[];
  ticket: string;
}>();

const { t } = useWorkspace();
</script>

<template>
  <section class="law-screen">
    <h1 tabindex="-1">{{ title }}</h1>
    <p class="law-lede">{{ lede }}</p>
    <slot />
    <ul class="law-planned">
      <li v-for="item in items" :key="item">{{ item }}</li>
    </ul>
    <p class="law-ticket">{{ t('planned.ticket', { ticket }) }}</p>
  </section>
</template>
