<script setup lang="ts">
import { useId } from 'vue';
import { useWorkspace } from '../../app/context';
import { useCount } from '../../app/formats';
import type { InventoryTypeFacet } from '../../sources/inventory-types';

defineProps<{ options: readonly InventoryTypeFacet[] }>();
const selected = defineModel<string[]>({ required: true });
const { t } = useWorkspace();
const count = useCount();
const descriptionId = useId();
</script>

<template>
  <ul class="law-inventory-type-options" role="list">
    <li v-for="(option, index) in options" :key="option.iri">
      <label>
        <input v-model="selected" type="checkbox" :value="option.iri"
          :aria-describedby="option.otherParents.length ? `${descriptionId}-${index}` : undefined">
        <span class="law-inventory-type-name">{{ option.label }}</span>
        <span class="law-inventory-facet-count">{{ count(option.count) }}</span>
      </label>
      <p v-if="option.otherParents.length" :id="`${descriptionId}-${index}`" class="law-inventory-type-parents">
        {{ t('inventory.subtypeOf', { parents: option.otherParents.join(', ') }) }}
      </p>
      <InventoryTypeOptions v-if="option.children.length" v-model="selected" :options="option.children" />
    </li>
  </ul>
</template>
