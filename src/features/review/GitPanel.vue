<script setup lang="ts">
import { computed, watch } from 'vue';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import { gitBranchName, gitDeliveryDue, gitWebAddress } from '../../sources/platform-git';

// Git delivery and submission for the open branch of a model with a Git binding (Req 9.10, WD-70).
const session = useSessionStore();
const { t } = useWorkspace();
const status = computed(() => session.gitStatus);
const short = (commit?: string) => commit?.slice(0, 12) ?? '';
const published = computed(() => {
  const shown = status.value;
  if (!shown) return '';
  if (shown.delivered) return t('git.published.current', { commit: short(shown.publishedCommit) });
  return shown.publishedCommit ? t('git.published.earlier', { commit: short(shown.publishedCommit) }) : t('git.published.none');
});
const working = computed(() => {
  const shown = status.value;
  if (!shown) return '';
  const commit = short(shown.workingCommit);
  if (shown.workingState === 'absent') return t(shown.startsWorkingRef ? 'git.working.absentStarted' : 'git.working.absent');
  if (shown.workingState === 'behind') return t(shown.startsWorkingRef ? 'git.working.behindStarted' : 'git.working.behind', { commit });
  if (shown.workingState === 'ahead') return t(shown.delivered ? 'git.working.ahead' : 'git.working.aheadUnpublished', { commit });
  return t('git.working.current', { commit });
});
const loading = computed(() => session.gitStatusState === 'loading');
const canDeliver = computed(() => !!status.value && gitDeliveryDue(status.value) && session.atCleanHead && !loading.value);
// The platform accepts a working commit only on top of the delivery of this version.
const canSubmit = computed(() => status.value?.workingState === 'ahead' && status.value.delivered && session.atCleanHead && !loading.value);

watch(() => session.openModel, () => { if (session.git) void session.refreshGitStatus(); }, { immediate: true });
</script>
<template>
  <section v-if="session.git" class="law-panel law-stack law-git">
    <h2>{{ t('git.title') }}</h2>
    <p class="law-muted">{{ t('git.lede') }}</p>
    <p v-if="loading && !status" role="status">{{ t('git.loading') }}</p>
    <p v-if="session.gitError" role="alert">{{ session.gitError }}</p>
    <dl v-if="status">
      <dt>{{ t('git.published') }}</dt>
      <dd>
        <span>{{ published }}</span>
        <span class="law-muted">{{ t('git.location', { branch: gitBranchName(status.publicationRef), address: gitWebAddress(status.publicationRepository) }) }}</span>
      </dd>
      <dt>{{ t('git.working') }}</dt>
      <dd>
        <span>{{ working }}</span>
        <span class="law-muted">{{ t('git.location', { branch: gitBranchName(status.workingRef), address: gitWebAddress(status.workingRepository) }) }}</span>
      </dd>
    </dl>
    <p v-if="status" class="law-muted">{{ t('git.edit', { file: status.modelFile, branch: gitBranchName(status.workingRef) }) }}</p>
    <p v-if="status && !session.atCleanHead && !session.busy" class="law-muted">{{ t('git.needsCleanHead') }}</p>
    <div class="law-actions">
      <button v-if="session.git.canDeliver" type="button" :class="{ 'law-primary': canDeliver }" :disabled="!canDeliver"
        @click="session.deliverGit">{{ t('git.deliver') }}</button>
      <button v-if="session.git.canSubmit" type="button" :class="{ 'law-primary': canSubmit }" :disabled="!canSubmit"
        @click="session.submitGitChanges">{{ t('git.submit') }}</button>
      <button type="button" :disabled="loading || session.busy" @click="session.refreshGitStatus">{{ t('git.refresh') }}</button>
    </div>
  </section>
</template>
