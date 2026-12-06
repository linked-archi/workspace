<script setup lang="ts">
import type { DerivationDetails } from '@linked.archi/kernel/model-manager/derivations.js';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';

defineProps<{ derivation: DerivationDetails }>();
const { t } = useWorkspace();
const session = useSessionStore();
</script>

<template>
  <details class="law-derived">
    <summary>{{ t('element.derived') }}</summary>
    <p v-if="derivation.rule">{{ t('element.derivationRule', { name: session.labelOf(derivation.rule) }) }}</p>
    <ul v-if="derivation.premises.length" :aria-label="t('element.derivationPremises')">
      <li v-for="premise in derivation.premises" :key="premise"><code>{{ premise }}</code></li>
    </ul>
  </details>
</template>
