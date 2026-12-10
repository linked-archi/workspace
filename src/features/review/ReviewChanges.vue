<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ModelDiff } from '@linked.archi/kernel/model-manager/model-diff.js';
import { useWorkspace } from '../../app/context';
import type { EditableModel } from '../../model/editor-session';
import { isReviewDiagram } from '../../model/review-diagram';
import { reviewPresenter } from '../../model/review-presentation';
import ReviewDiagramComparison from './ReviewDiagramComparison.vue';

const props = defineProps<{
  comparison?: { before: readonly string[]; after: readonly string[]; diff: ModelDiff };
  statements: { added: readonly string[]; removed: readonly string[] };
  model: EditableModel;
}>();
const { t, config } = useWorkspace();
const pageSize = 40;
const limit = ref(pageSize);
const showRdf = ref(false);
const diff = computed(() => props.comparison?.diff);
const present = computed(() => diff.value && reviewPresenter(props.model, diff.value));
const cards = computed(() => diff.value && present.value ? diff.value.changes.slice(0, limit.value).map(present.value) : []);
const sides = ['removed', 'added'] as const;
watch(diff, () => { limit.value = pageSize; showRdf.value = false; });
</script>

<template>
  <div class="law-review-changes">
    <template v-if="comparison && diff">
      <h3>{{ t('review.byElement') }}</h3>
      <p v-if="diff.changes.length" class="law-muted">{{ t('review.counts', diff.counts) }}</p>
      <p v-else>{{ t('review.noVisibleChanges') }}</p>
      <article v-for="card in cards" :key="card.change.subject" class="law-review-change">
        <header class="law-actions">
          <h4>{{ card.title }}</h4>
          <span>{{ t(`review.change.${card.change.status}`) }}</span>
          <span v-if="card.typeLabel && card.typeLabel !== card.title" class="law-muted">{{ card.typeLabel }}</span>
        </header>
        <p v-if="card.ends">{{ card.ends }}</p>
        <p v-if="card.change.edit" class="law-muted">
          {{ [card.change.edit.tool, config.privacy.showContactDetails && card.change.edit.by, card.change.edit.at].filter(Boolean).join(' · ') }}
        </p>
        <table v-if="card.fields.length" class="law-table law-review-values">
          <thead><tr>
            <th scope="col">{{ t('review.field') }}</th><th scope="col">{{ t('review.before') }}</th><th scope="col">{{ t('review.after') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="field in card.fields" :key="field.predicate + '/' + (field.language ?? '')">
              <th scope="row">{{ field.label }}<template v-if="field.language"> ({{ field.language }})</template></th>
              <td>{{ field.before.join(', ') || '—' }}</td><td>{{ field.after.join(', ') || '—' }}</td>
            </tr>
          </tbody>
        </table>
        <template v-for="side in sides" :key="side">
          <ul v-if="card[side].length || card.shows[side].length">
            <li v-for="(field, index) in card[side]" :key="index">
              {{ t(`review.change.${side}`) }} · {{ field.label }} · {{ field.value }}
            </li>
            <li v-for="(member, index) in card.shows[side]" :key="'member' + index">{{ t(`review.member.${side}`, { member }) }}</li>
          </ul>
        </template>
        <ul v-if="card.shapes.length">
          <li v-for="shape in card.shapes" :key="shape.shape">
            {{ shape.description }}
            <template v-if="shape.bounds?.from && shape.bounds.to">
              <span v-if="shape.moved" class="law-muted"> · {{ t('review.position', { x: shape.bounds.from.x, y: shape.bounds.from.y, newX: shape.bounds.to.x, newY: shape.bounds.to.y }) }}</span>
              <span v-if="shape.resized" class="law-muted"> · {{ t('review.size', { w: shape.bounds.from.w, h: shape.bounds.from.h, newW: shape.bounds.to.w, newH: shape.bounds.to.h }) }}</span>
            </template>
          </li>
        </ul>
        <ReviewDiagramComparison v-if="card.change.kind === 'view'" :view-iri="card.change.subject"
          :label="card.title" :diagram="isReviewDiagram(card.change, diff.about)" :snapshots="comparison" :model="model" />
      </article>
      <button v-if="limit < diff.changes.length" type="button" @click="limit += pageSize">
        {{ t('review.moreChanges', { remaining: diff.changes.length - limit }) }}
      </button>
    </template>
    <details :open="showRdf" class="law-review-rdf" @toggle="showRdf = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>{{ t('review.statements') }}</summary>
      <div v-if="showRdf" class="law-review-panes">
        <div v-for="side in sides" :key="side">
          <h4>{{ t(`review.${side}`) }} · {{ statements[side].length }}</h4>
          <pre v-if="statements[side].length" :class="`law-diff-${side}`">{{ statements[side].join('\n') }}</pre>
        </div>
      </div>
    </details>
  </div>
</template>
