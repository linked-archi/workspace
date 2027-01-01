<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import { useCount, useFormats } from '../../app/formats';
import type { AccountSubscription } from '../../sources/element-subscriptions';
import type { PlatformReviewSummary } from '../../sources/model-source';
import { useSessionStore } from '../../stores/session';
import { authorWord, reviewLine } from '../review/review-words';
import { homeReviews } from './home-reviews';
const {t,config}=useWorkspace(),session=useSessionStore(),formats=useFormats(),count=useCount();

// For a hosted model, Home shows the open branch's reviews and the draft (Req 5.2). It loads the list as Review does.
const showsReviews = computed(() => session.hosted && !session.scoped);
watch(() => session.openModel, () => { if (showsReviews.value) void session.refreshPlatformReviews(); }, { immediate: true });
const identity = computed(() => session.capabilities?.identity);
const branchName = computed(() => session.openModel?.platform?.branch.name);
const draftText = computed(() => {
  const count = session.draftChanges;
  if (count === 0) return t('draft.none');
  return count === 1 ? t('draft.one') : t('draft.many', { count });
});
// Waiting for review is shown to an account that may publish, and its own proposals once the source names the account.
const reviewGroups = computed(() => {
  const mayPublish = session.capabilities?.publish === true;
  const actorId = identity.value?.actorId;
  const sorted = homeReviews(session.reviewsOnBranch, actorId, mayPublish);
  return [
    ...(mayPublish ? [{ key: 'waiting', label: t('home.waiting'), empty: t('home.noneWaiting'), reviews: sorted.waiting, author: true }] : []),
    ...(actorId ? [{ key: 'mine', label: t('home.mine'), empty: t('home.noneMine'), reviews: sorted.mine, author: false }] : []),
    { key: 'published', label: t('home.published'), empty: t('home.nonePublished'), reviews: sorted.published, author: true },
  ];
});
// The fact sheets the signed-in account subscribes to, when the source says who the account is (Req 5.1, WD-89).
const subscriptions = computed(() => session.accountSubscriptions);
const subscriptionDetail = (item: AccountSubscription) => [item.typeLabel, ...item.details].filter(Boolean).join(' · ');

// The model's name can be changed here, where everybody who can edit the model sees it (Req 14.11).
const newName = ref<string>();
const nameField = ref<HTMLInputElement>();
const renameButton = ref<HTMLButtonElement>();
const nameHelp = useId();
watch(() => [session.openModel, session.canRenameModel], () => { newName.value = undefined; });
async function startRename() {
  newName.value = session.modelLabel;
  await nextTick();
  nameField.value?.focus();
  nameField.value?.select();
}
async function endRename() {
  newName.value = undefined;
  await nextTick();
  renameButton.value?.focus();
}
async function rename() {
  if (newName.value?.trim() && await session.renameModel(newName.value)) await endRename();
}
function reviewText(item: PlatformReviewSummary, withAuthor: boolean) {
  const author = withAuthor ? authorWord(t, item, identity.value, config.privacy.showContactDetails) : undefined;
  return reviewLine(t, item, author, formats.value);
}
</script>
<template>
  <section class="law-screen">
    <p class="law-eyebrow">{{config.branding.name??'Linked.Archi'}}</p><h1 tabindex="-1">{{t('home.title')}}</h1>
    <p class="law-lede">{{session.status==='opening'?t('action.loading'):t('home.local')}}</p>
    <dl v-if="session.openModel" class="law-facts">
      <dt>{{t('home.model')}}</dt><dd>
        <form v-if="newName !== undefined" class="law-home-rename" @submit.prevent="rename">
          <input ref="nameField" v-model="newName" type="text" required maxlength="200" autocomplete="off"
            :aria-label="t('home.newName')" :aria-describedby="nameHelp">
          <button type="submit" class="law-primary" :disabled="!newName.trim() || session.busy">{{ t('home.rename') }}</button>
          <button type="button" :disabled="session.busy" @click="endRename">{{ t('action.cancel') }}</button>
          <span :id="nameHelp" class="law-muted">{{ t(session.hosted ? 'home.renameHelpHosted' : 'home.renameHelp') }}</span>
        </form>
        <span v-else class="law-actions">
          {{ session.modelLabel }}
          <button v-if="session.canRenameModel" ref="renameButton" type="button" :aria-label="t('home.renameModel')"
            :disabled="session.busy" @click="startRename">{{ t('home.rename') }}</button>
        </span>
      </dd>
      <dt>{{t('home.version')}}</dt><dd>{{session.openModel.base.label??session.openModel.base.id}}</dd>
      <dt>{{session.elementLabel ?? t('inventory.title')}}</dt><dd class="law-number">{{session.elementCount===null?'—':count(session.elementCount)}}</dd>
      <dt>{{t('home.metamodels')}}</dt><dd><code v-for="iri in session.metamodels" :key="iri" class="law-iri">{{iri}}</code></dd>
    </dl>
    <div v-if="session.editor" class="law-cards">
      <RouterLink :to="{name:'inventory'}" class="law-card"><strong>{{session.elementCount===null?'':count(session.elementCount)}}</strong><span>{{session.elementLabel}}</span></RouterLink>
      <RouterLink :to="{name:'inventory'}" class="law-card"><strong>{{session.contents?count(session.contents.relationships.length):''}}</strong><span>{{t('home.relationships')}}</span></RouterLink>
      <RouterLink :to="{name:'diagrams'}" class="law-card"><strong>{{count(session.views.length)}}</strong><span>{{t('home.views')}}</span></RouterLink>
    </div>
    <section v-if="subscriptions" class="law-panel law-home-subscriptions">
      <h2>{{ t('home.subscriptions') }}</h2>
      <p v-if="subscriptions.ambiguous" class="law-muted">{{ t('home.subscriberAmbiguous') }}</p>
      <ul v-else-if="subscriptions.subscriptions.length">
        <li v-for="item in subscriptions.subscriptions" :key="item.iri">
          <RouterLink class="law-link" :to="{ name: 'element', query: { iri: item.iri } }">{{ item.label }}</RouterLink>
          <span class="law-muted">{{ subscriptionDetail(item) }}</span>
        </li>
      </ul>
      <p v-else class="law-muted">
        {{ subscriptions.found === 'address' ? t('home.noSubscriptionsByAddress') : t('home.noSubscriptions') }}
      </p>
    </section>
    <section v-if="showsReviews" class="law-panel law-home-reviews">
      <h2>{{ t('home.changes') }}</h2>
      <p v-if="branchName" class="law-muted">{{ t('home.onBranch', { branch: branchName }) }}</p>
      <h3>{{ t('home.draft') }}</h3>
      <p><RouterLink class="law-link" :to="{ name: 'review' }">{{ draftText }}</RouterLink></p>
      <p v-if="session.reviewListStatus === 'loading'" class="law-muted" role="status">{{ t('review.loadingList') }}</p>
      <p v-else-if="session.reviewListStatus === 'error'" role="alert">{{ session.reviewListError }}</p>
      <template v-else-if="session.reviewListStatus === 'available'">
        <section v-for="group in reviewGroups" :key="group.key">
          <h3>{{ group.label }}</h3>
          <ul v-if="group.reviews.length">
            <li v-for="item in group.reviews" :key="item.id">
              <RouterLink class="law-link" :to="{ name: 'review', query: { review: item.id } }">{{ reviewText(item, group.author) }}</RouterLink>
            </li>
          </ul>
          <p v-else class="law-muted">{{ group.empty }}</p>
        </section>
        <RouterLink class="law-link" :to="{ name: 'review' }">{{ t('home.allReviews') }}</RouterLink>
      </template>
    </section>
    <section v-if="session.modelTypeGroups.length" class="law-panel">
      <h2>{{ t('home.summary') }}</h2>
      <div class="law-home-type-summary">
        <section v-for="group in session.modelTypeGroups" :key="group.types[0].iri">
          <h3><RouterLink class="law-link" :to="{ name: 'inventory', query: { type: group.types.map(type => type.iri) } }">
            {{ group.label || t('inventory.otherTypes') }} · {{ count(group.count) }}
          </RouterLink></h3>
          <ul>
            <li v-for="type in group.types" :key="type.iri">
              <RouterLink class="law-link" :to="{ name: 'inventory', query: { type: type.iri } }">{{ type.label }} · {{ count(type.count) }}</RouterLink>
            </li>
          </ul>
        </section>
      </div>
      <RouterLink v-if="session.validation" class="law-link" :to="{ name: 'inventory', query: { findings: '1' } }">
        {{ t('validation.title') }} · {{ count(session.validation.results.length) }}
      </RouterLink>
    </section>
    <details v-if="session.editor&&(session.editor.normalization.added.length||session.editor.normalization.removed.length)" class="law-panel"><summary>{{t('home.normalized')}}</summary><pre>{{session.editor.normalization}}</pre></details>
    <section v-if="session.validation" class="law-panel"><h2>{{t('validation.title')}}</h2><p v-if="!session.validation.results.length">{{t('validation.clean')}}</p><ul><li v-for="(finding,i) in session.validation.results" :key="i"><strong>{{finding.severity}}</strong> {{finding.message}}</li></ul></section>
  </section>
</template>
