<script setup lang="ts">
import { ref, watch } from 'vue';
import type { ReviewPolicy } from '../../sources/model-source';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import MembersPanel from './MembersPanel.vue';
import MetamodelSetsPanel from './MetamodelSetsPanel.vue';
import ModelsPanel from './ModelsPanel.vue';
import ServicePrincipalsPanel from './ServicePrincipalsPanel.vue';

const session = useSessionStore();
const { t } = useWorkspace();
const policies: readonly ReviewPolicy[] = ['four-eyes', 'self-publish', 'optional'];
const selectedPolicy = ref<ReviewPolicy>();
watch(() => session.reviewSettings?.policy, policy => { selectedPolicy.value = policy; }, { immediate: true });
// A hosted model belongs to one of the platform's workspaces, and this screen administers that one (Req 14.9).
watch(() => session.openModel, () => { void session.loadWorkspaceName(); }, { immediate: true });
</script>
<template>
  <section class="law-screen law-wide">
    <h1 tabindex="-1">{{ session.workspaceName ? t('admin.titleOf', { workspace: session.workspaceName }) : t('admin.title') }}</h1>
    <section v-if="session.reviewSettings && session.canManageReviewPolicy" class="law-panel law-stack">
      <h2>{{ t('admin.reviewSettings') }}</h2>
      <p>{{ t('admin.policyScope') }}</p>
      <form class="law-stack" @submit.prevent="selectedPolicy && session.setReviewPolicy(selectedPolicy)">
        <label class="law-stack">
          {{ t('admin.reviewPolicy') }}
          <select v-model="selectedPolicy" :aria-label="t('admin.reviewPolicy')" :disabled="session.busy || session.stagedEditOpen">
            <option v-for="policy in policies" :key="policy" :value="policy">{{ t(`admin.policy.${policy}`) }}</option>
          </select>
        </label>
        <p v-if="selectedPolicy" class="law-muted">{{ t(`review.policy.${selectedPolicy}`) }}</p>
        <div><button type="submit" class="law-primary" :disabled="!selectedPolicy || selectedPolicy === session.reviewSettings.policy || session.busy || session.stagedEditOpen">
          {{ t('admin.saveReviewPolicy') }}
        </button></div>
      </form>
    </section>
    <ModelsPanel v-if="session.listsWorkspaceModels" />
    <MembersPanel v-if="session.canManageMembers" />
    <ServicePrincipalsPanel v-if="session.canManageServicePrincipals" />
    <MetamodelSetsPanel v-if="session.listsMetamodelSets" />
    <p class="law-lede">{{ t('admin.lede.loaded') }}</p>
    <p v-if="!session.metamodelInventory.length">{{ t('admin.none') }}</p>
    <section v-for="entry in session.metamodelInventory" :key="entry.iri" class="law-panel">
      <h2>{{ entry.label }}</h2>
      <code class="law-iri">{{ entry.iri }}</code>
      <dl>
        <dt>{{ t('admin.version') }}</dt>
        <dd>{{ entry.asset?.info.version || t('admin.versionUnknown') }}</dd>
        <dt>{{ t('admin.status') }}</dt>
        <dd>{{ t(`admin.load.${entry.status}`) }}</dd>
      </dl>
      <p v-if="entry.error">{{ entry.error }}</p>
      <table v-if="entry.asset?.assets.length" class="law-table">
        <thead><tr><th scope="col">{{ t('admin.document') }}</th><th scope="col">{{ t('admin.status') }}</th></tr></thead>
        <tbody>
          <tr v-for="(document, index) in entry.asset.assets" :key="index">
            <td><code class="law-iri">{{ document.documentIri }}</code></td>
            <td>{{ document.outcome }} {{ document.message }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <details v-if="session.editor" class="law-panel">
      <summary>{{ t('admin.digest') }}</summary>
      <dl>
        <template v-for="(hash, iri) in session.editor.assetDigests" :key="iri">
          <dt><code class="law-iri">{{ iri }}</code></dt>
          <dd><code class="law-iri">{{ hash }}</code></dd>
        </template>
      </dl>
    </details>
  </section>
</template>
