<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, useId, watch } from 'vue';
import { MODEL_FILE_TYPES, isNamespaceBase, proposeModelId, type NewModelDraft, type NewModelProblem } from '../../model/new-model';
import {
  newModelAccess, type ModelAddition, type ModelManagement, type NewModelAccess, type WorkspaceModel,
} from '../../sources/workspace-models';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import { modelAddressOf } from '../../app/model-address';
import { useFormFocus } from './form-focus';

const starts = ['file', 'empty'] as const;
// A field's name is its label; its help is its description (Req 15.1).
const formTitle = useId();
const fileHelp = useId();
const namespaceHelp = useId();
const idHelp = useId();
const startName = useId();
const accessName = useId();
const questionTitle = useId();
const questionText = useId();

const session = useSessionStore();
const { config, t } = useWorkspace();
const { opened, fallback, enter, leave } = useFormFocus();
// The question before a model is changed or removed can be open beside the form that adds one.
const { opened: questioned, fallback: reloadButton, enter: enterQuestion, leave: leaveQuestion } = useFormFocus();
const list = computed(() => session.workspaceModels);
const adding = ref(false);
const form = reactive<{
  start: typeof starts[number]; name: string; language: string; id: string; access: NewModelAccess;
  /** Absent until the person changes the proposed one. */
  namespace?: string;
}>({ start: 'file', name: '', language: '', id: '', access: 'members' });
// The identifier follows the model's name until the person types one.
const idTyped = ref(false);
const reading = ref(false);
/** The model that was read from the file. */
const fromFile = shallowRef<NewModelDraft>();
/** Why the file, or the empty model, cannot be added. Each is shown with its own fields. */
const problem = shallowRef<{ readonly start: typeof starts[number]; readonly found: NewModelProblem }>();
/**
 * The empty model that was made for the entries `key`. When the form is sent again with the same entries, this model is
 * sent again, because a second one would have other addresses, and the platform would take it for another model.
 */
let made: { readonly key: string; readonly draft: NewModelDraft } | undefined;
/** How the last addition ended, and the draft that was sent, which names what the findings are about. */
const outcome = shallowRef<{ readonly result: ModelAddition; readonly draft: NewModelDraft }>();
let choice = 0;
type ManagedAction = 'enable' | 'remove';
/** The model that the person is asked about, before anything is sent. */
const question = shallowRef<{ readonly action: ManagedAction; readonly id: string; readonly name: string; readonly byGrant: boolean }>();
/** How the last request about a model ended. */
const managed = shallowRef<{ readonly action: ManagedAction; readonly name: string; readonly result: ModelManagement }>();

// The list is the open model's workspace's. It is read for each model the session opens, as the members are.
watch(() => session.openModel, () => { void session.loadWorkspaceModels(); }, { immediate: true });

/** Every identifier that the workspace is known to use, also of the models that this account cannot open. */
const usedIds = computed(() => new Set([...list.value?.models ?? [], ...session.memberDirectory?.models ?? []].map(({ id }) => id)));

const rows = computed(() => {
  const readable = new Map((list.value?.models ?? []).map(model => [model.id, model]));
  const settings = new Map((session.memberDirectory?.models ?? []).map(model => [model.id, model]));
  const listed = [...new Set([...readable.keys(), ...settings.keys()])].map(id => {
    const model = readable.get(id);
    const open = session.openModel?.platform?.branch.modelId === id;
    return {
      id, open, readable: !!model, editing: settings.get(id)?.editingEnabled, byGrant: settings.get(id)?.requireGraphGrants === true,
      // As in the list behind the model's name: the open model's name comes from the model itself.
      name: (open && session.modelLabel) || model?.label || id,
      address: model && !open ? addressOf(id) : undefined,
    };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  // Models can have the same name. A button, a question and an outcome then name the identifier too, so that nobody
  // removes the wrong one.
  return listed.map(row => ({ ...row,
    title: listed.some(({ id, name }) => id !== row.id && name === row.name) ? `${row.name} (${row.id})` : row.name }));
});

// A list that was read again can show that the question no longer applies to the model.
watch(rows, shown => {
  const asked = question.value && shown.find(({ id }) => id === question.value!.id);
  if (question.value && !session.managingModel && list.value && (!asked || (question.value.action === 'enable' ? asked.editing : asked.open)))
    question.value = undefined;
});

function ask(event: Event, action: ManagedAction, { id, title, byGrant }: typeof rows.value[number]) {
  managed.value = undefined;
  question.value = { action, id, name: title, byGrant };
  void enterQuestion(event);
}

function dismiss() {
  question.value = undefined;
  void leaveQuestion();
}

async function confirm() {
  if (!question.value || session.managingModel) return;
  const { action, id, name } = question.value;
  const result = await (action === 'enable' ? session.enableModelEditing(id) : session.removeWorkspaceModel(id));
  question.value = undefined;
  managed.value = { action, name, result };
  void leaveQuestion();
}

const language = computed(() => session.newModelLanguages.find(({ iri }) => iri === form.language) ?? session.newModelLanguages[0]);
const namespace = computed(() => (form.namespace ?? session.newModelNamespace).trim());
const namespaceProblem = computed(() => form.start === 'empty' && namespace.value !== '' && !isNamespaceBase(namespace.value));
const sameModel = computed(() => form.start === 'file' && fromFile.value
  ? list.value?.models.find(({ iri }) => iri === fromFile.value?.iri) : undefined);
const ready = computed(() => !session.addingModel && !busy.value && form.id !== '' && (form.start === 'file'
  ? !!fromFile.value : form.name.trim() !== '' && namespace.value !== '' && !namespaceProblem.value));
// While an empty model is made, or the platform checks a model.
const busy = ref(false);
const findings = computed(() => outcome.value?.result.outcome === 'refused'
  ? outcome.value.draft.describe(outcome.value.result.findings, config.privacy.showContactDetails) : []);

function addressOf(id: string): string | undefined {
  return list.value && modelAddressOf(config, id, list.value.workspaceId);
}

function proposeId(name: string) {
  if (!idTyped.value) form.id = proposeModelId(name, usedIds.value);
}
watch(() => form.name, name => { if (form.start === 'empty') proposeId(name); });
watch(() => form.start, start => {
  outcome.value = undefined;
  proposeId(start === 'empty' ? form.name : fromFile.value?.label ?? '');
});

function forget() {
  choice++;
  fromFile.value?.close();
  fromFile.value = undefined;
  made?.draft.close();
  made = undefined;
  problem.value = undefined;
  reading.value = false;
}

function open(event: Event) {
  if (!adding.value) {
    outcome.value = undefined;
    adding.value = true;
    idTyped.value = false;
    Object.assign(form, { start: 'file', name: '', language: '', namespace: undefined, id: '', access: 'members' });
  }
  void enter(event);
}

function close() {
  forget();
  outcome.value = undefined;
  adding.value = false;
  void leave();
}

async function choose(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  forget();
  outcome.value = undefined;
  proposeId('');
  if (!file) return;
  const request = choice;
  reading.value = true;
  const read = await session.prepareNewModel({ file });
  if (request !== choice) {
    if (!('problem' in read)) read.close();
    return;
  }
  reading.value = false;
  if ('problem' in read) problem.value = { start: 'file', found: read.problem };
  else {
    fromFile.value = read;
    proposeId(read.label);
  }
}

/** Returns the empty model for the form's entries. Shows the problem and returns nothing if it cannot be made. */
async function emptyModel(): Promise<NewModelDraft | undefined> {
  if (!language.value) return;
  const label = form.name.trim();
  const base = namespace.value;
  const key = JSON.stringify([label, base, language.value.iri, language.value.set?.id]);
  if (made?.key === key) return made.draft;
  const request = choice;
  const read = await session.prepareNewModel({ label, base, language: language.value });
  if ('problem' in read) {
    if (request === choice) problem.value = { start: 'empty', found: read.problem };
    return;
  }
  if (request !== choice) {
    read.close();
    return;
  }
  made?.draft.close();
  made = { key, draft: read };
  return read;
}

async function add() {
  if (!ready.value) return;
  const { id, access, start } = form;
  busy.value = true;
  if (start === 'empty') problem.value = undefined;
  outcome.value = undefined;
  try {
    const draft = start === 'file' ? fromFile.value : await emptyModel();
    if (!draft) return;
    const result = await session.addWorkspaceModel(draft, id, access);
    const sent = { result, draft };
    if ('model' in result) {
      forget();
      adding.value = false;
      void leave();
    }
    outcome.value = sent;
  } finally {
    busy.value = false;
  }
}

function problemText(found: NewModelProblem): string {
  const languages = () => session.newModelLanguages.map(({ label }) => label).join(', ');
  switch (found.kind) {
    case 'blank-nodes': return t('admin.models.problem.blankNodes', { count: found.count });
    case 'language': return t('admin.models.problem.language', { iris: found.iris.join(', '), languages: languages() });
    case 'several-sets': return t('admin.models.problem.severalSets', { iris: found.iris.join(', ') });
    case 'too-large': return t('admin.models.problem.tooLarge');
    case 'unreadable': return t('admin.models.problem.unreadable');
  }
}

const nameOf = (model: WorkspaceModel) => model.label ?? model.id;

onBeforeUnmount(forget);
</script>
<template>
  <section class="law-panel law-stack law-models-admin">
    <h2>{{ t('admin.models.title') }}</h2>
    <p>{{ t('admin.models.lede') }}</p>
    <p v-if="session.workspaceModelStatus === 'loading' && !list" role="status">{{ t('admin.models.loading') }}</p>
    <p v-if="session.workspaceModelStatus === 'error'" class="law-alert" role="alert">
      {{ t('admin.models.failed') }} {{ session.workspaceModelError }}
    </p>
    <div v-if="list || session.workspaceModelStatus === 'error'" class="law-actions">
      <button v-if="list?.add" ref="fallback" type="button" :class="{ 'law-primary': !adding }" :disabled="busy" @click="open">
        {{ t('admin.models.add') }}
      </button>
      <button ref="reloadButton" type="button" :disabled="busy || session.workspaceModelStatus === 'loading'" @click="session.loadModelSettings()">
        {{ t('admin.models.reload') }}
      </button>
    </div>
    <p v-if="list && !list.add" class="law-muted">{{ t('admin.models.notOffered') }}</p>
    <form v-if="adding" ref="opened" class="law-stack law-models-form" :aria-labelledby="formTitle" @submit.prevent="add">
      <h3 :id="formTitle">{{ t('admin.models.add') }}</h3>
      <fieldset class="law-models-choices" :disabled="busy">
        <legend>{{ t('admin.models.start') }}</legend>
        <div v-for="start in starts" :key="start">
          <label><input v-model="form.start" type="radio" :name="startName" :value="start"> {{ t(`admin.models.start.${start}`) }}</label>
        </div>
      </fieldset>
      <!-- Kept while Empty model is chosen, so that the browser still shows the chosen file afterwards. -->
      <label v-show="form.start === 'file'">
        {{ t('admin.models.file') }}
        <input type="file" :accept="MODEL_FILE_TYPES" :aria-label="t('admin.models.file')" :aria-describedby="fileHelp"
          :disabled="busy" @change="choose">
        <span :id="fileHelp" class="law-muted">{{ t('admin.models.fileHelp') }}</span>
      </label>
      <template v-if="form.start === 'file'">
        <p v-if="reading" role="status">{{ t('admin.models.reading') }}</p>
        <section v-if="fromFile" role="status" :aria-label="t('admin.models.found')">
          <dl class="law-models-found">
            <dt>{{ t('admin.models.found.name') }}</dt>
            <dd>{{ fromFile.label }}</dd>
            <dt>{{ t('admin.models.found.language') }}</dt>
            <dd>{{ fromFile.languages.join(', ') }}</dd>
            <dt>{{ t('admin.models.found.contents') }}</dt>
            <dd>{{ t('admin.models.found.counts', { elements: fromFile.elements, relationships: fromFile.relationships, diagrams: fromFile.diagrams }) }}</dd>
            <template v-if="fromFile.completed.added || fromFile.completed.removed">
              <dt>{{ t('admin.models.found.completed') }}</dt>
              <dd>{{ t('admin.models.found.completedCounts', fromFile.completed) }}</dd>
            </template>
          </dl>
          <p v-if="sameModel">{{ t('admin.models.sameModel', { id: sameModel.id }) }}</p>
        </section>
      </template>
      <template v-else>
        <label>
          {{ t('admin.models.name') }}
          <input v-model="form.name" type="text" required maxlength="200" autocomplete="off" :disabled="busy">
        </label>
        <label>
          {{ t('admin.models.language') }}
          <select :value="language?.iri" :disabled="busy" @change="form.language = ($event.target as HTMLSelectElement).value">
            <option v-for="entry in session.newModelLanguages" :key="entry.iri" :value="entry.iri">
              {{ entry.set ? t('admin.models.languageSet', { name: entry.label, revision: entry.set.revision }) : entry.label }}
            </option>
          </select>
        </label>
        <label>
          {{ t('admin.models.namespace') }}
          <input :value="form.namespace ?? session.newModelNamespace" type="text" inputmode="url" required maxlength="1024" autocomplete="off" spellcheck="false"
            :aria-label="t('admin.models.namespace')" :aria-describedby="namespaceHelp" :aria-invalid="namespaceProblem" :disabled="busy"
            @input="form.namespace = ($event.target as HTMLInputElement).value">
          <span :id="namespaceHelp" class="law-muted">{{ t('admin.models.namespaceHelp') }}</span>
          <span v-if="namespaceProblem" class="law-alert" role="alert">{{ t('admin.models.namespaceInvalid') }}</span>
        </label>
      </template>
      <div v-if="problem?.start === form.start" class="law-alert" role="alert">
        {{ problemText(problem.found) }}
        <!-- The kernel's sentence can quote the file: text, never markup. -->
        <span v-if="problem.found.kind === 'unreadable'" class="law-sets-reason">{{ problem.found.reason }}</span>
      </div>
      <label>
        {{ t('admin.models.id') }}
        <input v-model="form.id" type="text" required maxlength="128" pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" autocomplete="off" spellcheck="false"
          :aria-label="t('admin.models.id')" :aria-describedby="idHelp" :title="t('admin.models.idHelp')" :disabled="busy"
          @input="idTyped = form.id !== ''">
        <span :id="idHelp" class="law-muted">{{ t('admin.models.idHelp') }}</span>
      </label>
      <fieldset class="law-models-choices" :disabled="busy">
        <legend>{{ t('admin.models.access') }}</legend>
        <div v-for="access in newModelAccess" :key="access">
          <label>
            <input v-model="form.access" type="radio" :name="accessName" :value="access" :aria-describedby="`${accessName}-${access}`">
            {{ t(`admin.models.access.${access}`) }}
          </label>
          <span :id="`${accessName}-${access}`" class="law-muted">{{ t(`admin.models.access.${access}Help`) }}</span>
        </div>
      </fieldset>
      <p v-if="busy || session.addingModel" role="status">{{ t('admin.models.adding') }}</p>
      <div v-if="outcome && !('model' in outcome.result)" class="law-alert" role="alert">
        {{ t(`admin.models.outcome.${outcome.result.outcome}`) }}
        <!-- The reason and the findings are the platform's, and quote the model: text, never markup. -->
        <span v-if="'reason' in outcome.result" class="law-sets-reason">{{ outcome.result.reason }}</span>
        <ul v-if="findings.length" class="law-models-findings">
          <li v-for="(finding, index) in findings" :key="index">
            <strong>{{ finding.severity }}</strong>
            <template v-if="finding.contact"> · {{ t('validation.contactPrivate') }}</template>
            <template v-else>
              <template v-if="finding.about"> · {{ finding.about }}</template> · {{ finding.message }}
            </template>
          </li>
        </ul>
      </div>
      <div class="law-actions">
        <button type="submit" class="law-primary" :disabled="!ready">{{ t('admin.models.submit') }}</button>
        <button type="button" :disabled="busy" @click="close">{{ t('action.cancel') }}</button>
      </div>
    </form>
    <p v-if="outcome && 'model' in outcome.result" role="status">
      {{ t(`admin.models.outcome.${outcome.result.outcome}`, { model: nameOf(outcome.result.model) }) }}
      <a v-if="addressOf(outcome.result.model.id)" :href="addressOf(outcome.result.model.id)">{{
        t('admin.models.openOf', { model: nameOf(outcome.result.model) }) }}</a>
    </p>
    <!-- Above the list, as the forms are, because a long list would push it out of sight (Req 14.8). -->
    <section v-if="question" ref="questioned" class="law-stack law-models-form" tabindex="-1" role="group"
      :aria-labelledby="questionTitle" :aria-describedby="questionText">
      <h3 :id="questionTitle">{{ t(question.action === 'enable' ? 'admin.models.enableOf' : 'admin.models.removeOf', { model: question.name }) }}</h3>
      <div :id="questionText" class="law-stack">
        <template v-if="question.action === 'enable'">
          <p>{{ t(question.byGrant ? 'admin.models.enable.byGrant' : 'admin.models.enable.openToAll') }}</p>
          <p>{{ t('admin.models.enable.operator') }}</p>
        </template>
        <template v-else>
          <p>{{ t('admin.models.remove.effect') }}</p>
          <p>{{ t('admin.models.remove.kept') }}</p>
        </template>
      </div>
      <div class="law-actions">
        <button type="button" :class="question.action === 'enable' ? 'law-primary' : 'law-danger'"
          :disabled="session.managingModel || session.busy" @click="confirm">
          {{ t(question.action === 'enable' ? 'admin.models.enable' : 'action.remove') }}
        </button>
        <button type="button" :disabled="session.managingModel" @click="dismiss">{{ t('action.cancel') }}</button>
      </div>
    </section>
    <p v-if="managed?.result.outcome === 'done'" role="status">
      {{ t(`admin.models.${managed.action}.outcome.done`, { model: managed.name }) }}
    </p>
    <div v-else-if="managed" class="law-alert" role="alert">
      {{ t(`admin.models.${managed.action}.outcome.${managed.result.outcome}`, { model: managed.name }) }}
      <!-- The reason is the platform's: text, never markup. -->
      <span v-if="'reason' in managed.result" class="law-sets-reason">{{ managed.result.reason }}</span>
    </div>
    <p v-if="list && !rows.length" class="law-muted">{{ t('admin.models.none') }}</p>
    <div v-else-if="list" class="law-table-wrap">
      <table class="law-table">
        <thead><tr>
          <th scope="col">{{ t('admin.models.model') }}</th>
          <th scope="col">{{ t('admin.models.editing') }}</th>
          <th v-if="list.manage" scope="col">{{ t('admin.models.actions') }}</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <th scope="row">
              <a v-if="row.address" :href="row.address">{{ row.name }}</a>
              <template v-else>{{ row.name }}</template>
              <span v-if="row.open" class="law-members-self">{{ t('models.openNow') }}</span>
              <code v-if="row.name !== row.id">{{ row.id }}</code>
              <span v-if="!row.readable" class="law-muted">{{ t('admin.models.noAccess') }}</span>
            </th>
            <td>
              <template v-if="row.editing">{{ t('admin.models.editing.on') }}</template>
              <template v-else-if="row.editing === false">{{ t(list.manage ? 'admin.models.editing.off' : 'admin.models.editing.offOperator') }}</template>
            </td>
            <td v-if="list.manage">
              <div class="law-actions">
                <button v-if="row.editing === false" type="button" :aria-label="t('admin.models.enableOf', { model: row.title })"
                  :disabled="session.managingModel || session.busy" @click="ask($event, 'enable', row)">{{ t('admin.models.enable') }}</button>
                <span v-if="row.open" class="law-muted">{{ t('admin.models.remove.open') }}</span>
                <button v-else type="button" :aria-label="t('admin.models.removeOf', { model: row.title })"
                  :disabled="session.managingModel || session.busy" @click="ask($event, 'remove', row)">{{ t('action.remove') }}</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
