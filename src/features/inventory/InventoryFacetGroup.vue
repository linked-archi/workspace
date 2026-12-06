<script setup lang="ts">
defineProps<{ label: string }>();
</script>

<template>
  <details open class="law-inventory-facet">
    <summary>{{ label }}</summary>
    <fieldset :aria-label="label">
      <slot />
    </fieldset>
  </details>
</template>
