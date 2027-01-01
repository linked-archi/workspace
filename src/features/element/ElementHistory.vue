<script setup lang="ts">
import { computed, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import { useFormats } from '../../app/formats';
import { useSessionStore } from '../../stores/session';
import { historyItem, type HistoryContext } from './history-words';

/** The fact sheet's History: the versions that changed the element, newest first (Req 7.7, WD-88). */
const props = defineProps<{ element: string }>();
const session = useSessionStore();
const { t, config } = useWorkspace();
const formats = useFormats();

// The first page is read when the tab opens, and again for another element or another open version.
watch([() => session.openModel, () => props.element], () => { void session.loadElementHistory(); }, { immediate: true });
const history = computed(() => {
  const read = session.elementHistory;
  return read?.model === session.openModel && read.element === props.element ? read : undefined;
});
// *Open review* goes to Review, which opens a review that the open branch lists. So once an entry names a review,
// the tab reads the branch's list, as Home does.
watch(() => !!history.value?.versions.some(entry => entry.review !== undefined), namesReview => {
  if (namesReview && session.reviewListStatus === 'idle') void session.refreshPlatformReviews();
}, { immediate: true });
const fieldLabels = computed(() => new Map(session.fields.map(field => [field.path, field.label])));
const items = computed(() => {
  const context: HistoryContext = {
    t, formats: formats.value, identity: session.capabilities?.identity, showContactDetails: config.privacy.showContactDetails,
    fieldLabel: path => fieldLabels.value.get(path) ?? session.labelOf(path),
    isContactProperty: session.isContactProperty,
    conceptLabel: session.labelOf,
    relationshipType: session.relationshipTypeLabel,
    opensReview: id => session.reviewsOnBranch.some(review => review.id === id),
  };
  return history.value?.versions.map(entry => historyItem(entry, props.element, context)) ?? [];
});
</script>

<template>
  <section class="law-panel law-history">
    <h2 tabindex="-1" data-law-route-heading>{{ t('element.history') }}</h2>
    <p v-if="!history || (history.status === 'loading' && !items.length)" class="law-muted" role="status">
      {{ t('element.historyLoading') }}
    </p>
    <template v-else>
      <ol v-if="items.length" class="law-fact-list">
        <li v-for="item in items" :key="item.id">
          <h3>{{ item.title }}</h3>
          <p v-if="item.line" class="law-muted">{{ item.line }}</p>
          <p v-if="item.publisher" class="law-muted">{{ item.publisher }}</p>
          <ul v-if="item.changes.length">
            <li v-for="(change, index) in item.changes" :key="index">{{ change }}</li>
          </ul>
          <RouterLink v-if="item.review" class="law-link" :to="{ name: 'review', query: { review: item.review } }">
            {{ t('element.historyOpenReview') }}
          </RouterLink>
        </li>
      </ol>
      <p v-else-if="history.status === 'ready'" class="law-muted">{{ t('element.historyNone') }}</p>
      <p v-if="history.unrecorded" class="law-muted">{{ t('element.historyUnrecorded') }}</p>
      <p v-if="history.status === 'error'" role="alert">{{ history.error }}</p>
      <p v-else-if="history.status === 'loading'" class="law-muted" role="status">{{ t('element.historyLoading') }}</p>
      <button v-if="history.next" type="button" :disabled="history.status === 'loading'" @click="session.loadElementHistory(true)">
        {{ t('element.historyOlder') }}
      </button>
    </template>
  </section>
</template>
