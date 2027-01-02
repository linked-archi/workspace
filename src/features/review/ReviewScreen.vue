<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import { useFormats } from '../../app/formats';
import type { PlatformMergeSide, PlatformReviewSummary } from '../../sources/model-source';
import ReviewChanges from './ReviewChanges.vue';
import GitPanel from './GitPanel.vue';
import MoveForms from './MoveForms.vue';
import { authorWord, originWord, reviewLine } from './review-words';

const session = useSessionStore();
const { config, t } = useWorkspace();
const formats = useFormats();
const local = computed(() => session.reviewComparison('local', config.privacy.showContactDetails));
const hosted = computed(() => session.reviewComparison('platform', config.privacy.showContactDetails));
// The local findings, each named by what it is about where that is a resource of the model (Req 10.3).
const findings = computed(() => session.validation?.results.map(result => ({
  result, name: session.findingName(result),
  contact: session.privateFinding(result, config.privacy.showContactDetails),
})) ?? []);
// The platform's findings by what they say; only one that would reveal a contact detail is held back (WD-42, WD-54).
const hostedFindings = computed(() => session.platformFindings(config.privacy.showContactDetails));
const reviewId = ref('');
const proposalTitle = ref('');
const openReviews = computed(() => session.reviewsOnBranch.filter(review => review.state !== 'published' && review.state !== 'stale'));
const previousReviews = computed(() => session.reviewsOnBranch.filter(review => review.state === 'published' || review.state === 'stale'));
const reviewGroups = computed(() => [
  { label: t('review.openReviews'), reviews: openReviews.value },
  { label: t('review.previousReviews'), reviews: previousReviews.value },
]);
const displayedState = computed(() => session.listedReview?.state ?? session.platformReview?.state);

// The list names each review's author where one is shown, so that an editor finds their own (Req 9.4).
function reviewLabel(item: PlatformReviewSummary) {
  return reviewLine(t, item, authorWord(t, item, session.capabilities?.identity, config.privacy.showContactDetails), formats.value);
}
const reviewAuthor = computed(() => session.platformReview &&
  authorWord(t, session.platformReview, session.capabilities?.identity, config.privacy.showContactDetails));

async function submit(direct = false) {
  await session.submitHosted(proposalTitle.value, direct);
  if (!session.dirty) proposalTitle.value = '';
}
const showModelRdf = ref(false);
const mergeSource = ref('');
const resolutionChoices = ref<Partial<Record<string, PlatformMergeSide>>>({});
const resolutionSides = ['target', 'source'] as const;
const hostedLocked = computed(() => session.busy || session.stagedEditOpen);
const mergeSources = computed(() => session.branches.filter(branch => branch.id !== session.activeBranchId));
const canPreviewMerge = computed(() => !hostedLocked.value && !session.dirty && !session.adoption
  && mergeSources.value.some(branch => branch.id === mergeSource.value));
const candidateBranch = computed(() => {
  const branchId = session.platformReview?.branchId;
  return session.branches.find(branch => branch.id === branchId)?.name ?? branchId ?? '';
});
const canPublish = computed(() => session.canPublishHosted && !hostedLocked.value && !session.dirty
  && displayedState.value === 'ready' && session.platformReview?.branchId === session.activeBranchId
  && !!session.platformReview.candidateSha256
  && !!session.platformReviewDiff);
const resolutionOptions = computed(() => session.platformResolutionOptions(config.privacy.showContactDetails));
const resolutionSourceBranch = computed(() => {
  const id = session.platformReview?.resolution?.sourceBranchId;
  return session.branches.find(branch => branch.id === id)?.name ?? id ?? '';
});
const canStageResolution = computed(() => session.canResolveHostedMerge && !!resolutionOptions.value?.length
  && resolutionOptions.value.every(group => resolutionChoices.value[group.id] !== undefined));
// A change that puts the model on a metamodel set names it (Req 14.6). The workspace's list gives its address.
const listedSet = (id?: string) => session.metamodelSets?.sets.find(set => set.id === id);
const setAddress = (id?: string) => listedSet(id)?.namespace;
const reviewedSet = computed(() => session.platformReview?.assetBundle?.id);
// A draft or a review that moves the model to another revision of its set names both revisions (PD-16).
const draftMove = computed(() => {
  const to = listedSet(session.adoption?.id);
  const from = listedSet(session.adoption?.from?.id);
  return session.moving && to && from ? { from, to } : undefined;
});
const reviewedMove = computed(() => {
  const to = listedSet(reviewedSet.value);
  const from = session.pinnedSet;
  return to && from && to.namespace === from.namespace && to.id !== from.id ? { from, to } : undefined;
});
// What the move on the screen changes in the forms, once read for it.
const moveForms = computed(() => {
  const shown = draftMove.value?.to ?? reviewedMove.value?.to;
  const forms = session.revisionFormChanges;
  return shown && forms?.set === shown.id ? forms : undefined;
});

watch(() => session.openModel, () => {
  reviewId.value = '';
  proposalTitle.value = '';
  if (session.hosted && !session.scoped) void session.refreshPlatformReviews();
}, { immediate: true });
watch(() => session.activeBranchId, () => { mergeSource.value = ''; });
watch(() => [session.openModel, reviewedSet.value ?? session.adoption?.id] as const, ([, set]) => {
  if (set && session.listsMetamodelSets && session.metamodelSetStatus === 'idle') void session.loadMetamodelSets();
}, { immediate: true });
watch(() => session.platformReview, () => { resolutionChoices.value = {}; });
watch(() => reviewedMove.value?.to, set => { if (set && !session.moving) void session.readMoveForms(set); }, { immediate: true });

function loadReview() {
  if (reviewId.value && !hostedLocked.value) void session.loadPlatformReview(reviewId.value);
}

// Home links to a review by its id in the address's query. Review opens it once the branch's list has it, and
// then drops the query, so that a later refresh of the list does not open it again (Req 5.2).
const route = useRoute();
const router = useRouter();
watch(() => [route.query.review, session.reviewsOnBranch] as const, ([id, reviews]) => {
  if (typeof id !== 'string' || !reviews.some(item => item.id === id)) return;
  const { review: _opened, ...query } = route.query;
  void router.replace({ query });
  if (id === reviewId.value) return;
  reviewId.value = id;
  loadReview();
}, { immediate: true });

function previewMerge() {
  if (session.canWrite && canPreviewMerge.value) void session.previewPlatformMerge(mergeSource.value);
}

function stageResolution() {
  if (!canStageResolution.value || !resolutionOptions.value) return;
  const choices = resolutionOptions.value.flatMap(({ id }) => {
    const side = resolutionChoices.value[id];
    return side ? [{ id, side }] : [];
  });
  void session.resolveHostedMerge(choices);
}
</script>
<template>
  <section class="law-screen law-wide">
    <h1 tabindex="-1">{{t('review.title')}}</h1>
    <p class="law-lede">{{t('review.lede')}}</p>
    <p v-if="session.scoped" role="status">{{t('review.scoped')}}</p>
    <p v-if="session.moving" class="law-review-adoption">
      {{ draftMove ? t('review.move.draft', { from: draftMove.from.revision, to: draftMove.to.revision, namespace: draftMove.to.namespace })
        : t('review.move.draftUnnamed') }}
    </p>
    <p v-else-if="session.adoption && session.dirty" class="law-review-adoption">
      {{ setAddress(session.adoption.id) ? t('review.adoption.draft', { namespace: setAddress(session.adoption.id)! }) : t('review.adoption.draftUnnamed') }}
    </p>
    <MoveForms v-if="session.moving && moveForms" :forms="moveForms" heading="h2" />
    <div v-if="!session.scoped" class="law-actions">
      <label v-if="session.hosted && session.canWrite && session.submittable" class="law-stack">
        {{ t('review.proposalTitle') }}
        <input v-model.trim="proposalTitle" :aria-label="t('review.proposalTitle')" :placeholder="t('review.optionalTitle')" maxlength="200" :disabled="hostedLocked">
      </label>
      <button v-if="session.canSaveDirect" type="button" class="law-primary"
        :disabled="!session.submittable || hostedLocked" @click="submit(true)">{{ t('review.saveDirect') }}</button>
      <button v-if="session.hosted && session.canWrite" type="button" :class="{ 'law-primary': !session.canSaveDirect }"
        :disabled="!session.submittable || hostedLocked" @click="submit()">{{t('review.submitHosted')}}</button>
      <button @click="session.downloadChanges" :disabled="!session.dirty">{{t('review.download')}}</button>
      <button @click="session.discard" :disabled="!session.submittable || session.busy || (session.hosted && session.stagedEditOpen)">{{t('file.discard')}}</button>
    </div>
    <section v-if="session.hosted && !session.scoped" class="law-panel law-stack">
      <h2>{{t('review.branchList')}}</h2>
      <p v-if="session.reviewSettings" class="law-muted">{{ t(`review.policy.${session.reviewSettings.policy}`) }}</p>
      <div v-if="session.reviewListStatus !== 'unavailable'" class="law-actions">
        <label v-if="session.reviewsOnBranch.length" class="law-stack">
          {{ t('review.select') }}
          <select :value="session.listedReview?.id ?? ''" :aria-label="t('review.select')"
            :disabled="hostedLocked || session.reviewListStatus === 'loading'"
            @change="session.loadPlatformReview(($event.target as HTMLSelectElement).value)">
            <option value="" disabled>{{ t('review.choose') }}</option>
            <optgroup v-for="group in reviewGroups.filter(item => item.reviews.length)" :key="group.label" :label="group.label">
              <option v-for="item in group.reviews" :key="item.id" :value="item.id">{{ reviewLabel(item) }}</option>
            </optgroup>
          </select>
        </label>
        <span v-else-if="session.reviewListStatus === 'available'">{{ t('review.noReviews') }}</span>
        <span v-if="session.reviewListStatus === 'loading'" role="status">{{ t('review.loadingList') }}</span>
        <button type="button" :disabled="hostedLocked || session.reviewListStatus === 'loading'"
          @click="session.refreshPlatformReviews">{{ t('review.refreshList') }}</button>
      </div>
      <p v-if="session.reviewListError" role="alert">{{ session.reviewListError }}</p>
      <form v-if="session.reviewListStatus === 'unavailable'" class="law-actions" @submit.prevent="loadReview">
        <label class="law-actions">
          {{t('review.id')}}
          <input v-model.trim="reviewId" :aria-label="t('review.id')" autocomplete="off" spellcheck="false"
            required :disabled="hostedLocked">
        </label>
        <button type="submit" :disabled="!reviewId || hostedLocked">{{t('review.load')}}</button>
      </form>
      <form v-if="session.canWrite && mergeSources.length" class="law-actions" @submit.prevent="previewMerge">
        <label class="law-actions">
          {{t('review.mergeSource')}}
          <select v-model="mergeSource" :aria-label="t('review.mergeSource')" required :disabled="hostedLocked || session.dirty || !!session.adoption">
            <option value="" disabled></option>
            <option v-for="branch in mergeSources" :key="branch.id" :value="branch.id">{{branch.name}}</option>
          </select>
        </label>
        <button type="submit" :disabled="!canPreviewMerge">{{t('review.previewMerge')}}</button>
      </form>
    </section>
    <GitPanel v-if="session.hosted && !session.scoped" />
    <section v-if="session.hosted && !session.scoped && session.platformReview" class="law-panel">
      <h2 v-if="displayedState">{{t(`review.platformState.${displayedState}`)}}</h2>
      <p v-if="session.platformReview.message"><strong>{{ session.platformReview.message }}</strong></p>
      <p class="law-muted">{{t('review.target', { branch: candidateBranch, version: session.platformReview.targetVersion })}}</p>
      <p v-if="session.platformReview.resolution && session.platformReview.sourceVersion" class="law-muted">
        {{t('review.resolutionSource', { branch: resolutionSourceBranch, version: session.platformReview.sourceVersion })}}
      </p>
      <div class="law-actions">
        <span>{{t('review.id')}} <code>{{session.platformReview.id}}</code></span>
        <span>{{t('review.origin')}} {{originWord(t, session.platformReview.origin)}}</span>
        <span v-if="reviewAuthor">{{t('review.author')}} {{reviewAuthor}}</span>
      </div>
      <p v-if="session.platformReview.resolvedFrom">
        {{t('review.resolvedFrom', { id: session.platformReview.resolvedFrom })}}
      </p>
      <p v-if="reviewedMove" class="law-review-adoption">
        {{ t('review.move.named', { from: reviewedMove.from.revision, to: reviewedMove.to.revision, namespace: reviewedMove.to.namespace }) }}
        {{ t('review.move.effect') }}
      </p>
      <p v-else-if="reviewedSet" class="law-review-adoption">
        {{ setAddress(reviewedSet) ? t('review.adoption.named', { namespace: setAddress(reviewedSet)! }) : t('review.adoption.unnamed') }}
        {{ t('review.adoption.effect') }}
      </p>
      <MoveForms v-if="reviewedMove && moveForms" :forms="moveForms" heading="h3" />
      <p v-if="session.platformReview.candidateSha256">
        {{t('review.candidate')}} <code class="law-iri">{{session.platformReview.candidateSha256}}</code>
      </p>
      <template v-if="session.platformReview.conflicts?.length">
        <h3>{{t('review.conflicts')}}</h3>
        <form v-if="resolutionOptions?.length" class="law-stack" @submit.prevent="stageResolution">
          <p>{{t('review.resolutionInstructions')}}</p>
          <fieldset v-for="(group, index) in resolutionOptions" :key="group.id" class="law-review-resolution"
            :disabled="!session.canResolveHostedMerge">
            <legend>{{t('review.resolutionGroup', { number: index + 1 })}}</legend>
            <ul>
              <li v-for="conflictIndex in group.conflictIndexes" :key="conflictIndex">
                <strong>{{session.platformReview.conflicts[conflictIndex]?.kind}}</strong>
                <template v-if="config.privacy.showContactDetails">
                  <code class="law-iri">{{t('review.conflictSubject', { value: session.platformReview.conflicts[conflictIndex]?.subject ?? '' })}}</code>
                  <code class="law-iri">{{t('review.conflictGraph', { value: session.platformReview.conflicts[conflictIndex]?.graph ?? '' })}}</code>
                </template>
              </li>
            </ul>
            <div class="law-review-resolution-options">
              <div v-for="side in resolutionSides" :key="side">
                <label class="law-review-resolution-option">
                  <input v-model="resolutionChoices[group.id]" type="radio" :name="group.id" :value="side" required>
                  {{t(`review.resolutionSide.${side}`)}}
                </label>
                <pre v-if="group[side].statements.length" class="law-review-resolution-rdf">{{group[side].statements.join('\n')}}</pre>
                <p v-else-if="!group[side].hasHiddenContactDetails" class="law-muted">{{t('review.resolutionEmpty')}}</p>
                <p v-if="group[side].hasHiddenContactDetails" class="law-muted">{{t('review.resolutionContactHidden')}}</p>
              </div>
            </div>
          </fieldset>
          <p v-if="!session.canResolveHostedMerge && !hostedLocked" class="law-muted">{{t('review.resolutionNeedsTarget')}}</p>
          <div class="law-actions">
            <button type="submit" class="law-primary" :disabled="!canStageResolution">{{t('review.stageResolution')}}</button>
          </div>
        </form>
        <p v-if="session.platformReview.state === 'conflicted' && !resolutionOptions?.length" role="status">
          {{t('review.resolutionUnavailable')}}
        </p>
        <ul v-if="!resolutionOptions?.length">
          <li v-for="(conflict, index) in session.platformReview.conflicts" :key="index">
            <strong>{{conflict.kind}}</strong>
            <template v-if="config.privacy.showContactDetails">
              <code class="law-iri">{{t('review.conflictSubject', { value: conflict.subject })}}</code>
              <code class="law-iri">{{t('review.conflictGraph', { value: conflict.graph })}}</code>
              <code v-if="conflict.predicate" class="law-iri">{{t('review.conflictPath', { value: conflict.predicate })}}</code>
            </template>
          </li>
        </ul>
      </template>
      <template v-if="hostedFindings.length">
        <h3>{{t('validation.title')}}</h3>
        <ul class="law-review-findings">
          <li v-for="(finding, index) in hostedFindings" :key="index">
            <strong>{{finding.severity || t('review.finding')}}</strong>
            <template v-if="finding.contact"> · {{t('validation.contactPrivate')}}</template>
            <template v-else>
              <template v-if="finding.concept"> · {{finding.concept}}</template>
              <template v-if="finding.message"> · {{finding.message}}</template>
            </template>
          </li>
        </ul>
      </template>
      <ReviewChanges v-if="session.platformReviewDiff && session.editor" :key="session.platformReview.id"
        :comparison="hosted" :statements="session.platformReviewDiff" :model="session.editor" />
      <p v-else-if="session.platformReview.state === 'ready'" class="law-muted">{{t('review.candidateUnavailable')}}</p>
      <p v-if="session.canPublishHosted && session.platformReview.state === 'ready' && session.platformReview.branchId !== session.activeBranchId"
        class="law-muted">{{t('review.switchTarget', { branch: candidateBranch })}}</p>
      <button v-if="session.canPublishHosted && session.reviewStateKnown && !session.finishedReview" type="button" class="law-primary" :disabled="!canPublish"
        @click="session.publishHosted">{{t('review.publish')}}</button>
    </section>
    <section v-if="local && session.editor" class="law-panel">
      <h2>{{ t('review.localDraft') }}</h2>
      <ReviewChanges :comparison="local" :statements="local.diff.lines" :model="session.editor" />
    </section>
    <!-- The draft of a move changes no statement: the notice above says what it changes (PD-16). -->
    <p v-else-if="!session.scoped && !session.platformReview && !session.moving">{{ t('review.empty') }}</p>
    <section v-if="session.validation" class="law-panel">
      <h2>{{t('validation.title')}}</h2>
      <p v-if="!session.validation.results.length">{{t('validation.clean')}}</p>
      <ul v-else>
        <li v-for="({ result: finding, name, contact }, index) in findings" :key="index">
          <strong>{{finding.severity}}</strong> ·
          {{ contact ? t('validation.contactPrivate') : (name ? name + ' · ' : '') + finding.message }}
          <code class="law-iri">{{(finding.withinShape ?? finding.sourceShape).value}}</code>
        </li>
      </ul>
    </section>
    <details v-if="!session.scoped" class="law-panel" @toggle="showModelRdf = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>{{ t('review.modelRdf') }}</summary>
      <pre v-if="showModelRdf">{{ session.rdf(config.privacy.showContactDetails) }}</pre>
    </details>
  </section>
</template>
