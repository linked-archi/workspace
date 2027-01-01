<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useSessionStore } from '../stores/session';
import { useWorkspace } from './context';
import { useFormats } from './formats';
import { MODEL_FILE_TYPES } from '../model/new-model';
import { MODEL_FORMATS, type ModelFormat } from '@linked.archi/kernel/import-export/model-io.js';
const session=useSessionStore(),{t,config}=useWorkspace(),format=ref<ModelFormat>('trig'),formats=useFormats();
// The latest draft that an earlier page left on this branch. The next one is shown when this one is recovered or
// discarded (WD-95).
const kept = computed(() => {
  const draft = session.keptDrafts[0];
  if (!draft) return undefined;
  const fit = session.keptDraftFit(draft);
  const conflict = session.conflictingDraft === draft.id;
  return {
    draft, recoverable: !fit.otherMetamodels && !conflict, downloadable: fit.newer || fit.otherMetamodels || conflict,
    text: [
      t('file.keptDraft', { date: new Date(draft.savedAt).toLocaleString(formats.value) }),
      ...(fit.newer ? [t('file.keptDraft.newer')] : []),
      ...(conflict ? [t('file.keptDraft.conflict')] : fit.otherMetamodels ? [t('file.keptDraft.otherMetamodels')]
        : fit.otherAssets ? [t('file.keptDraft.otherAssets')] : []),
    ].join(' '),
  };
});
const branchLocked = computed(() => session.dirty || session.busy || session.stagedEditOpen);
// A branch starts at the open head: the name is all a member chooses (Req 9.10).
const newBranch = ref<string>();
const BRANCH_NAME = '[A-Za-z0-9][A-Za-z0-9_.\\-]{0,127}';
async function createBranch() {
  if (newBranch.value && await session.createBranch(newBranch.value)) newBranch.value = undefined;
}
watch(() => session.openModel, () => { newBranch.value = undefined; });
const visibleGraphs = computed(() => session.visibleGraphRoles?.map(role => t(`model.graphRole.${role}`)).join(', '));
watch(() => session.editor, editor => { if (editor) format.value = editor.format; }, { immediate: true });
function open(event:Event){const input=event.target as HTMLInputElement;const file=input.files?.[0];if(file)void session.importFile(file);input.value='';}
async function switchBranch(event: Event) {
  const select = event.target as HTMLSelectElement;
  await session.switchBranch(select.value);
  // Keep the selection on the attached branch after a failed switch.
  select.value = session.activeBranchId;
}
</script>
<template>
  <div class="law-filebar" v-if="session.editor">
    <template v-if="session.hosted">
      <label class="law-actions">
        {{t('file.branch')}}
        <select :aria-label="t('file.branch')" :value="session.activeBranchId" :disabled="branchLocked" @change="switchBranch">
          <option v-for="branch in session.branches" :key="branch.id" :value="branch.id">{{branch.name}}</option>
        </select>
      </label>
      <button type="button" :disabled="branchLocked" @click="session.refreshVersion">{{t('file.refreshVersion')}}</button>
      <template v-if="session.canCreateBranch">
        <button v-if="newBranch === undefined" type="button" :disabled="!session.atCleanHead" @click="newBranch = ''">{{t('file.newBranch')}}</button>
        <form v-else class="law-actions" @submit.prevent="createBranch">
          <input v-model.trim="newBranch" :aria-label="t('file.newBranchName')" :placeholder="t('file.newBranchName')"
            :title="t('file.newBranchHelp')" :pattern="BRANCH_NAME" maxlength="128" required autocomplete="off" spellcheck="false"
            :disabled="session.busy">
          <button type="submit" class="law-primary" :disabled="!newBranch || !session.atCleanHead">{{t('file.createBranch')}}</button>
          <button type="button" :disabled="session.busy" @click="newBranch = undefined">{{t('action.cancel')}}</button>
        </form>
      </template>
    </template>
    <label v-else class="law-button">{{t('file.open')}}<input class="law-file-input" type="file" :accept="MODEL_FILE_TYPES" :disabled="session.busy||session.dirty" @change="open"></label>
    <button type="button" :disabled="!session.canUndo||session.busy" @click="session.undo">{{t('action.undo')}}</button>
    <button type="button" :disabled="!session.canRedo||session.busy" @click="session.redo">{{t('action.redo')}}</button>
    <RouterLink :to="{name:'review'}" class="law-button">{{t('action.review')}} <span class="law-count">{{session.draftChanges}}</span></RouterLink>
    <button v-if="!session.scoped" type="button" :disabled="session.busy || session.validating || !session.editor.writable" @click="session.validate()">
      {{t(session.validating ? 'action.validating' : 'action.validate')}}
    </button>
    <button v-if="session.canSaveDirect && $route.name !== 'review'" type="button" class="law-primary"
      :disabled="!session.dirty || session.busy || session.stagedEditOpen"
      @click="session.submitHosted(undefined, true)">{{ t('review.saveDirect') }}</button>
    <template v-if="!session.hosted">
      <span class="law-toolbar-spacer"></span>
      <select v-model="format" :aria-label="t('file.format')">
        <option v-for="option in MODEL_FORMATS" :key="option.id" :value="option.id">{{option.label}}</option>
      </select>
      <button type="button" class="law-primary" :disabled="session.busy||!session.canWrite" @click="session.save(format)">{{t('file.save')}}</button>
    </template>
  </div>
  <section v-if="session.scoped" class="law-alert law-metamodel-warning" role="status">
    <strong>{{ t('model.scoped') }}</strong>
    <p>{{ t('model.scopedAccess') }}</p>
    <p v-if="visibleGraphs">{{ t('model.scopedGraphs', { graphs: visibleGraphs }) }}</p>
  </section>
  <section v-if="session.editor?.originalFile" class="law-alert law-metamodel-warning" role="status">
    <strong>{{ t('model.readOnly') }}</strong>
    <ul><li v-for="error in session.editor.errors" :key="error">{{ error }}</li></ul>
    <button type="button" @click="session.downloadOriginal">{{ t('model.downloadOriginal') }}</button>
  </section>
  <div v-if="session.recovery" class="law-banner"><span>{{t('file.draft')}}</span><button @click="session.recover">{{t('file.recover')}}</button><button @click="session.discard">{{t('file.discard')}}</button></div>
  <div v-if="kept" class="law-banner law-draft-banner" role="status">
    <span>{{ kept.text }}</span>
    <button v-if="kept.recoverable" type="button" :disabled="session.busy || session.stagedEditOpen"
      @click="session.recoverKept(kept.draft, t('file.keptDraft.alreadyThere'))">{{ t('file.recover') }}</button>
    <button v-if="kept.downloadable" type="button" @click="session.downloadKept(kept.draft)">{{ t('review.download') }}</button>
    <button type="button" :disabled="session.busy" @click="session.discardKept(kept.draft)">{{ t('file.discard') }}</button>
  </div>
  <p v-if="session.actionError" class="law-alert" role="alert">{{session.actionError}}</p>
  <p v-if="session.notice" class="law-banner" role="status">{{session.notice}}<button @click="session.notice=''">{{t('action.close')}}</button></p>
</template>
