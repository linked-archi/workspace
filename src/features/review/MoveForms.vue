<script setup lang="ts">
import { useWorkspace } from '../../app/context';
import type { FormChange } from '../../model/revision-forms';

// What a move to another revision of a set changes in the forms of the model's types (Req 14.6, PD-16). The
// names are the revisions' own labels: text, never markup. Where the forms could not be read, nothing is said.
defineProps<{
  readonly forms: { readonly status: 'loading' | 'ready' | 'unavailable'; readonly changes: readonly FormChange[] };
  readonly heading: 'h2' | 'h3';
}>();
const { t } = useWorkspace();

function text(change: FormChange): string {
  return t(`review.move.form.${change.change}`, { type: change.typeLabel, field: change.label, before: change.before ?? '' });
}
</script>
<template>
  <section v-if="forms.status !== 'unavailable'" class="law-stack">
    <component :is="heading">{{ t('review.move.forms') }}</component>
    <p v-if="forms.status === 'loading'" role="status">{{ t('review.move.formsLoading') }}</p>
    <p v-else-if="!forms.changes.length" class="law-muted">{{ t('review.move.formsSame') }}</p>
    <ul v-else>
      <li v-for="change in forms.changes" :key="`${change.type} ${change.path} ${change.change}`">{{ text(change) }}</li>
    </ul>
  </section>
</template>
