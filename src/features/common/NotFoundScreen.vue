<script setup lang="ts">
import { useWorkspace } from '../../app/context';

const { t } = useWorkspace();
</script>

<template>
  <section class="law-screen">
    <h1 tabindex="-1">{{ t('notFound.title') }}</h1>
    <p class="law-lede">{{ t('notFound.body') }}</p>
    <RouterLink :to="{ name: 'home' }" class="law-link">{{ t('notFound.home') }}</RouterLink>
  </section>
</template>
