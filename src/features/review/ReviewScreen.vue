<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';

const session = useSessionStore();
const { config, t } = useWorkspace();
const review = computed(() => session.review(config.privacy.showContactDetails));
const findings = computed(() => session.validation?.results.map(result => ({
  result, contact: session.privateFinding(result, config.privacy.showContactDetails),
})) ?? []);
const reviewId = ref('');
const mergeSource = ref('');
const hostedLocked = computed(() => session.busy || session.stagedEditOpen);
const mergeSources = computed(() => session.branches.filter(branch => branch.id !== session.activeBranchId));
const canPreviewMerge = computed(() => !hostedLocked.value && !session.dirty
  && mergeSources.value.some(branch => branch.id === mergeSource.value));
const candidateBranch = computed(() => {
  const branchId = session.platformReview?.branchId;
  return session.branches.find(branch => branch.id === branchId)?.name ?? branchId ?? '';
});
const canPublish = computed(() => session.capabilities?.publish && !hostedLocked.value && !session.dirty
  && session.platformReview?.state === 'ready' && session.platformReview.branchId === session.activeBranchId
  && !!session.platformReview.candidateSha256
  && !!session.platformReviewDiff);

watch(() => session.activeBranchId, () => { mergeSource.value = ''; });

function loadReview() {
  if (reviewId.value && !hostedLocked.value) void session.loadPlatformReview(reviewId.value);
}

function previewMerge() {
  if (session.canWrite && canPreviewMerge.value) void session.previewPlatformMerge(mergeSource.value);
}
</script>
<template>
  <section class="law-screen law-wide">
    <h1 tabindex="-1">{{t('review.title')}}</h1>
    <p class="law-lede">{{t('review.lede')}}</p>
    <div class="law-actions">
      <button v-if="session.hosted && session.canWrite" type="button" class="law-primary"
        :disabled="!session.dirty || hostedLocked" @click="session.submitHosted">{{t('review.submitHosted')}}</button>
      <button @click="session.downloadChanges" :disabled="!session.dirty">{{t('review.download')}}</button>
      <button @click="session.discard" :disabled="!session.dirty || session.busy || (session.hosted && session.stagedEditOpen)">{{t('file.discard')}}</button>
    </div>
    <section v-if="session.hosted" class="law-panel law-stack">
      <h2>{{t('review.platform')}}</h2>
      <form class="law-actions" @submit.prevent="loadReview">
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
          <select v-model="mergeSource" :aria-label="t('review.mergeSource')" required :disabled="hostedLocked || session.dirty">
            <option value="" disabled></option>
            <option v-for="branch in mergeSources" :key="branch.id" :value="branch.id">{{branch.name}}</option>
          </select>
        </label>
        <button type="submit" :disabled="!canPreviewMerge">{{t('review.previewMerge')}}</button>
      </form>
    </section>
    <section v-if="session.hosted && session.platformReview" class="law-panel">
      <h2>{{t(`review.platformState.${session.platformReview.state}`)}}</h2>
      <p class="law-muted">{{t('review.target', { branch: candidateBranch, version: session.platformReview.targetVersion })}}</p>
      <div class="law-actions">
        <span>{{t('review.id')}} <code>{{session.platformReview.id}}</code></span>
        <span>{{t('review.origin')}} {{session.platformReview.origin}}</span>
        <span v-if="config.privacy.showContactDetails">{{t('review.author')}} {{session.platformReview.authorId}}</span>
      </div>
      <p v-if="session.platformReview.candidateSha256">
        {{t('review.candidate')}} <code class="law-iri">{{session.platformReview.candidateSha256}}</code>
      </p>
      <template v-if="session.platformReview.conflicts?.length">
        <h3>{{t('review.conflicts')}}</h3>
        <ul>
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
      <template v-if="session.platformReview.findings?.length">
        <h3>{{t('validation.title')}}</h3>
        <ul>
          <li v-for="(finding, index) in session.platformReview.findings" :key="index">
            <strong>{{finding.severity || t('review.finding')}}</strong>
            <template v-if="config.privacy.showContactDetails && finding.message"> · {{finding.message}}</template>
          </li>
        </ul>
      </template>
      <div v-if="session.platformReviewDiff" class="law-columns">
        <div>
          <h3>{{t('review.removed')}} · {{session.platformReviewDiff.removed.length}}</h3>
          <pre v-if="session.platformReviewDiff.removed.length" class="law-diff-removed">{{session.platformReviewDiff.removed.join('\n')}}</pre>
        </div>
        <div>
          <h3>{{t('review.added')}} · {{session.platformReviewDiff.added.length}}</h3>
          <pre v-if="session.platformReviewDiff.added.length" class="law-diff-added">{{session.platformReviewDiff.added.join('\n')}}</pre>
        </div>
      </div>
      <p v-else-if="session.platformReview.state === 'ready'" class="law-muted">{{t('review.candidateUnavailable')}}</p>
      <p v-if="session.capabilities?.publish && session.platformReview.state === 'ready' && session.platformReview.branchId !== session.activeBranchId"
        class="law-muted">{{t('review.switchTarget', { branch: candidateBranch })}}</p>
      <button v-if="session.capabilities?.publish" type="button" class="law-primary" :disabled="!canPublish"
        @click="session.publishHosted">{{t('review.publish')}}</button>
    </section>
    <p v-if="!review">{{t('review.empty')}}</p>
    <template v-else>
      <section v-if="review.changes.length" class="law-panel">
        <h2>{{t('review.byElement')}}</h2>
        <div v-for="change in review.changes" :key="change.subject" class="law-field">
          <h3>{{review.about[change.subject]?.name || session.labelOf(change.subject)}}</h3>
          <p class="law-muted">
            {{t(`review.change.${change.status}`)}}
            <template v-if="change.edit?.tool"> · {{change.edit.tool}}</template>
          </p>
          <p v-if="change.ends?.source && change.ends.target">
            {{session.labelOf(change.ends.source)}} → {{session.labelOf(change.ends.target)}}
          </p>
          <details>
            <summary>{{t('review.statements')}}</summary>
            <pre v-if="change.lines.removed.length" class="law-diff-removed">{{change.lines.removed.join('\n')}}</pre>
            <pre v-if="change.lines.added.length" class="law-diff-added">{{change.lines.added.join('\n')}}</pre>
          </details>
        </div>
      </section>
      <details class="law-panel">
        <summary>{{t('review.statements')}}</summary>
        <div class="law-columns">
          <div>
            <h2>{{t('review.removed')}} · {{review.lines.removed.length}}</h2>
            <pre class="law-diff-removed">{{review.lines.removed.join('\n')}}</pre>
          </div>
          <div>
            <h2>{{t('review.added')}} · {{review.lines.added.length}}</h2>
            <pre class="law-diff-added">{{review.lines.added.join('\n')}}</pre>
          </div>
        </div>
      </details>
    </template>
    <section v-if="session.validation" class="law-panel">
      <h2>{{t('validation.title')}}</h2>
      <p v-if="!session.validation.results.length">{{t('validation.clean')}}</p>
      <ul v-else>
        <li v-for="({ result: finding, contact }, index) in findings" :key="index">
          <strong>{{finding.severity}}</strong> ·
          {{ contact ? t('validation.contactPrivate') : session.labelOf(finding.focusNode.value) + ' · ' + finding.message }}
          <code class="law-iri">{{(finding.withinShape ?? finding.sourceShape).value}}</code>
        </li>
      </ul>
    </section>
    <details class="law-panel"><summary>{{t('element.rdf')}}</summary><pre>{{session.rdf(config.privacy.showContactDetails)}}</pre></details>
  </section>
</template>
