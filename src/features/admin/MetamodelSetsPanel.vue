<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue';
import { chosenSetFiles, readSetFiles, type SetDraft, type SetProblem } from '../../model/metamodel-set-files';
import { studioSetFiles } from '../../model/studio-edit';
import {
  SET_BYTES, SET_DOCUMENT_BYTES, SET_DOCUMENT_LIMIT, latestRevision, type PublishedSet, type SetAdoption, type SetCheckRun,
  type SetPublication, type StudioStart,
} from '../../sources/metamodel-sets';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import { useFormats } from '../../app/formats';

const MIB = 1024 * 1024;
const title = useId();
// A field's name is its label; its help is its description (Req 15.1).
const filesHelp = useId();
const publicNotice = useId();
const studioHelp = useId();

const session = useSessionStore();
const { t } = useWorkspace();
const formats = useFormats();
const list = computed(() => session.metamodelSets);
const pinned = computed(() => session.openModel?.platform?.assetBundle.id);
const input = ref<HTMLInputElement>();
const draft = ref<SetDraft>();
const reading = ref(false);
const readFailed = ref(false);
// Said for the chosen files: another choice asks again (Req 14.5).
const confirmed = ref(false);
const outcome = ref<SetPublication>();
let choice = 0;
// How the last adoption ended, for the model it was asked of or the draft it opened (Req 14.6).
const adopted = shallowRef<{ readonly result: SetAdoption; readonly model: unknown }>();
const adoptionOutcome = computed(() => adopted.value?.model === session.openModel ? adopted.value.result : undefined);
const adopting = ref(false);
// The column of the open model: where the account may put it on a set or on another revision of its set, and
// while its draft adopts one or moves to one (Req 14.6, PD-16).
const offersMove = computed(() => session.revisionsToMoveTo.length > 0);
const showsModel = computed(() => session.offersSetAdoption || offersMove.value || !!session.adoption);
// The platform's kernel on each listed set, once a check has an answer for one; how the last check ended, for the
// model it was asked of (Req 14.7, WD-80).
const checks = computed(() => session.metamodelSetChecks);
const showsCheck = computed(() => checks.value.size > 0);
const offersCheck = computed(() => !!list.value?.check && list.value.sets.length > 0);
const checkRun = shallowRef<{ readonly result: SetCheckRun; readonly model: unknown }>();
const checkOutcome = computed(() => checkRun.value?.model === session.openModel ? checkRun.value.result : undefined);
const checkSummary = computed(() => {
  const checked = list.value?.sets.filter(set => checks.value.has(set.id)) ?? [];
  if (!checked.length || session.metamodelSetChecking) return undefined;
  const failed = checked.filter(set => !checks.value.get(set.id)?.loads).length;
  if (failed) return t('admin.sets.check.someFail', { failed, checked: checked.length });
  return checked.length === list.value?.sets.length ? t('admin.sets.check.allLoad')
    : t('admin.sets.check.partLoad', { checked: checked.length, total: list.value?.sets.length ?? 0 });
});

// The Metamodel Studio, to make an extension here and not in another tool (Req 14.2, PD-21): for an account that
// may publish, at the address the platform named, extending a language of the installation that the open model
// declares. The next revision of a set, where its stored documents can be read back.
const bases = computed(() => session.extensionBases);
const offersStudio = computed(() => !!list.value?.publish && list.value.namespace !== undefined && bases.value.length > 0);
const offersRevision = computed(() => offersStudio.value && session.readsSetDocuments && !!list.value?.sets.length);
const base = ref('');
const chosenBase = computed(() => bases.value.find(entry => entry.iri === base.value) ?? bases.value[0]);
// The session in the studio: the store keeps it, so that it outlives this screen and the open model.
const edit = computed(() => session.studioEdit);
// While it has handed documents over, they are what this form shows.
const studioFed = computed(() => !!edit.value?.files);
const starting = ref(false);
const started = shallowRef<{ readonly result: StudioStart; readonly model: unknown }>();
const startOutcome = computed(() => started.value?.model === session.openModel ? started.value.result : undefined);
const opener = shallowRef<HTMLButtonElement>();
const newButton = ref<HTMLButtonElement>();
const continueButton = ref<HTMLButtonElement>();

// The list is the open model's workspace's, read for each model the session opens: a branch, a newer
// version, the draft of an adoption. What was chosen for another one is not kept.
watch(() => session.openModel, () => {
  clear();
  outcome.value = undefined;
  void session.loadMetamodelSets();
}, { immediate: true });

// What the studio handed over is read as chosen files are (Req 14.5), and again under each list that is read:
// its session is the store's, and this form is not.
watch([() => edit.value?.files, () => list.value?.namespace], ([files, namespace], before) => {
  if (!files) {
    // The session has ended: its documents go with it.
    if (before?.[0]) clear();
    return;
  }
  if (namespace === undefined) return;
  clear();
  outcome.value = undefined;
  draft.value = readSetFiles(studioSetFiles(files), namespace);
}, { immediate: true });

// The studio's dialog closed: the focus was on a button that no longer takes it. It goes to where the session
// continues, or back to what opened it (Req 15.1).
watch(edit, async (now, before) => {
  if (!before?.shown || now?.shown) return;
  await nextTick();
  if (now) continueButton.value?.focus();
  else (opener.value?.isConnected && !opener.value.disabled ? opener.value : newButton.value)?.focus();
});

const ready = computed(() => !!draft.value?.documents.length && !draft.value.problems.length);
// While the list is read again, what is stored and what the account may do are not known.
const waiting = computed(() => session.metamodelSetBusy || session.metamodelSetStatus !== 'ready');
// Files for an address that has a set are its next revision, which keeps what the latest one defines (PD-16).
const latest = computed(() => draft.value?.namespace ? latestRevision(list.value, draft.value.namespace) : undefined);
// The latest revision at an address. A model takes that one; the earlier ones stay for the models on them, which
// may move back to one by a change of their own (Req 14.6, PD-16). The next revision follows it (Req 14.2).
const isLatest = (set: PublishedSet) => latestRevision(list.value, set.namespace) === set;
// One session at a time, started from a list that is known.
const studioHeld = computed(() => starting.value || waiting.value || adopting.value || !!edit.value || !chosenBase.value);
// A revision published since the one the studio opened: the platform compares what is sent with that one (PD-16).
const overtaken = computed(() => {
  const opened = edit.value?.set;
  const now = opened && latestRevision(list.value, opened.namespace);
  return opened && now && now.id !== opened.id ? { opened: opened.revision, latest: now.revision } : undefined;
});

function time(value: string): string {
  return new Date(value).toLocaleString(formats.value);
}

async function choose(event: Event) {
  // The studio's documents are what is published while its session lasts.
  if (edit.value) return;
  const files = [...((event.target as HTMLInputElement).files ?? [])];
  const current = ++choice;
  draft.value = undefined;
  confirmed.value = false;
  outcome.value = undefined;
  readFailed.value = false;
  reading.value = files.length > 0;
  if (!files.length) return;
  try {
    const chosen = await chosenSetFiles(files);
    if (current === choice) draft.value = readSetFiles(chosen, list.value?.namespace);
  } catch {
    if (current === choice) readFailed.value = true;
  } finally {
    if (current === choice) reading.value = false;
  }
}

function clear() {
  choice++;
  draft.value = undefined;
  confirmed.value = false;
  reading.value = false;
  readFailed.value = false;
  if (input.value) input.value.value = '';
}

async function publish() {
  const sent = draft.value;
  if (!sent || !ready.value || !confirmed.value || waiting.value) return;
  const made = studioFed.value;
  const result = await session.publishMetamodelSet(sent.documents);
  outcome.value = result;
  if (result.outcome !== 'published' && result.outcome !== 'unchanged') return;
  clear();
  // What the studio made is stored: its session has ended.
  if (made) session.endStudioEdit();
  // The button that had the focus is gone with the files.
  await nextTick();
  input.value?.focus();
}

async function openStudio(event: Event, set?: PublishedSet) {
  const language = chosenBase.value;
  if (!language || studioHeld.value) return;
  const model = session.openModel;
  opener.value = event.currentTarget as HTMLButtonElement;
  started.value = undefined;
  starting.value = true;
  try {
    const result = await session.startStudioEdit(language.iri, set);
    if (result.outcome !== 'open') started.value = { result, model };
  } finally {
    starting.value = false;
  }
}

async function discardStudio() {
  session.endStudioEdit();
  // The button that had the focus is gone with the session.
  await nextTick();
  newButton.value?.focus();
}

async function adopt(set: PublishedSet, move = false) {
  if (adopting.value || waiting.value || !session.atCleanHead) return;
  adopting.value = true;
  try {
    const result = await (move ? session.moveToRevision(set) : session.adoptMetamodelSet(set));
    adopted.value = { result, model: session.openModel };
  } finally {
    adopting.value = false;
  }
}

async function check() {
  if (!offersCheck.value || waiting.value || adopting.value) return;
  const model = session.openModel;
  checkRun.value = undefined;
  const result = await session.checkMetamodelSets();
  checkRun.value = { result, model };
}

function checkOutcomeText(result: SetCheckRun): string {
  // A check that reached every set says so in its summary.
  return result.outcome === 'checked' ? '' : t(`admin.sets.check.outcome.${result.outcome}`);
}

function outcomeText(result: Extract<SetPublication, { readonly set: PublishedSet }>): string {
  // A later revision is told as one: the address had a set already (PD-16).
  return result.set.revision > 1
    ? t(`admin.sets.outcome.${result.outcome}Revision`, { namespace: result.set.namespace, revision: result.set.revision })
    : t(`admin.sets.outcome.${result.outcome}`, { namespace: result.set.namespace });
}

function problemText(problem: SetProblem): string {
  switch (problem.kind) {
    case 'none': case 'no-metamodel': case 'apart': return t(`admin.sets.problem.${problem.kind}`);
    case 'many': return t('admin.sets.problem.many', { count: SET_DOCUMENT_LIMIT });
    case 'total': return t('admin.sets.problem.total', { size: SET_BYTES / MIB });
    case 'large': return t('admin.sets.problem.large', { file: problem.file, size: SET_DOCUMENT_BYTES / MIB });
    // The kernel's own sentence about the file's text.
    case 'unreadable': return t('admin.sets.problem.unreadable', { file: problem.file, detail: problem.detail });
    case 'same-name': case 'same-address': return t(`admin.sets.problem.${problem.kind}`, { file: problem.file, other: problem.other });
    case 'outside': return t('admin.sets.problem.outside', { file: problem.file, iri: problem.iri });
    default: return t(`admin.sets.problem.${problem.kind}`, { file: problem.file });
  }
}
</script>
<template>
  <section class="law-panel law-stack law-sets" :aria-labelledby="title">
    <h2 :id="title">{{ t('admin.sets.title') }}</h2>
    <p>{{ t('admin.sets.lede') }}</p>
    <p v-if="session.metamodelSetStatus === 'loading' && !list" role="status">{{ t('admin.sets.loading') }}</p>
    <p v-if="session.metamodelSetStatus === 'error'" class="law-alert" role="alert">{{ t('admin.sets.error') }}</p>
    <template v-if="list">
      <p v-if="!list.sets.length" class="law-muted">{{ t('admin.sets.none') }}</p>
      <div v-else class="law-table-wrap">
        <table class="law-table">
          <thead><tr>
            <th scope="col">{{ t('admin.sets.metamodels') }}</th>
            <th scope="col">{{ t('admin.sets.address') }}</th>
            <th scope="col">{{ t('admin.sets.revision') }}</th>
            <th scope="col">{{ t('admin.sets.documents') }}</th>
            <th scope="col">{{ t('admin.sets.published') }}</th>
            <th v-if="showsCheck" scope="col">{{ t('admin.sets.check.column') }}</th>
            <th v-if="showsModel" scope="col">{{ t('admin.sets.model') }}</th>
            <th v-if="offersRevision" scope="col">{{ t('admin.sets.studio.column') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="set in list.sets" :key="set.id">
              <th scope="row">
                <ul class="law-sets-names">
                  <li v-for="metamodel in set.metamodels" :key="metamodel.iri">
                    {{ metamodel.version ? t('admin.sets.metamodelVersion', { name: metamodel.name, version: metamodel.version }) : metamodel.name }}
                    <code class="law-iri">{{ metamodel.iri }}</code>
                  </li>
                </ul>
                <span v-if="set.id === pinned" class="law-sets-pinned">{{ t('admin.sets.pinned') }}</span>
              </th>
              <td><code class="law-iri">{{ set.namespace }}</code></td>
              <td>{{ set.revision }}</td>
              <td>{{ set.documents.length }}</td>
              <td><time :datetime="set.publishedAt">{{ time(set.publishedAt) }}</time></td>
              <td v-if="showsCheck">
                <template v-if="checks.get(set.id)?.loads">{{ t('admin.sets.check.loads') }}</template>
                <template v-else-if="checks.get(set.id)">
                  <span class="law-sets-fails">{{ t('admin.sets.check.fails') }}</span>
                  <!-- The kernel's or the platform's sentence about documents another account published: text, never markup. -->
                  <span class="law-sets-reason">{{ checks.get(set.id)?.reason }}</span>
                </template>
                <span v-else class="law-muted">{{ t('admin.sets.check.unchecked') }}</span>
              </td>
              <td v-if="showsModel">
                <span v-if="set.id === session.adoption?.id" class="law-sets-pinned">
                  {{ t(session.moving ? 'admin.sets.move.moving' : 'admin.sets.adopt.adopting') }}
                </span>
                <button v-else-if="session.offersSetAdoption && isLatest(set)" type="button"
                  :aria-label="t('admin.sets.adopt.label', { namespace: set.namespace })"
                  :disabled="adopting || waiting || !session.atCleanHead" @click="adopt(set)">{{ t('admin.sets.adopt.action') }}</button>
                <button v-else-if="session.revisionsToMoveTo.includes(set)" type="button"
                  :aria-label="t('admin.sets.move.label', { revision: set.revision, namespace: set.namespace })"
                  :disabled="adopting || waiting || !session.atCleanHead" @click="adopt(set, true)">{{ t('admin.sets.move.action') }}</button>
              </td>
              <td v-if="offersRevision">
                <button v-if="isLatest(set)" type="button" :aria-label="t('admin.sets.studio.editLabel', { namespace: set.namespace })"
                  :disabled="studioHeld" @click="openStudio($event, set)">{{ t('admin.sets.studio.edit') }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="law-actions">
        <button type="button" :disabled="session.metamodelSetBusy || session.metamodelSetStatus === 'loading'"
          @click="session.loadMetamodelSets()">{{ t('admin.sets.reload') }}</button>
        <button v-if="offersCheck" type="button" :disabled="waiting || adopting" @click="check">{{ t('admin.sets.check.action') }}</button>
      </div>
      <p v-if="offersCheck" class="law-muted">{{ t('admin.sets.check.help') }}</p>
      <p v-if="session.metamodelSetChecking" role="status">
        {{ t('admin.sets.check.busy', { current: session.metamodelSetChecking.done + 1, total: session.metamodelSetChecking.total }) }}
      </p>
      <p v-else-if="checkSummary" role="status">{{ checkSummary }}</p>
      <p v-if="checkOutcome && checkOutcome.outcome !== 'checked'" class="law-alert" role="alert">{{ checkOutcomeText(checkOutcome) }}</p>
      <template v-if="session.offersSetAdoption && list.sets.length">
        <p class="law-muted">{{ t('admin.sets.adopt.help') }}</p>
        <p v-if="!session.atCleanHead && !session.busy" class="law-muted">{{ t('admin.sets.adopt.needsHead') }}</p>
      </template>
      <template v-if="offersMove">
        <p class="law-muted">{{ t('admin.sets.move.help') }}</p>
        <p v-if="!session.atCleanHead && !session.busy" class="law-muted">{{ t('admin.sets.move.needsHead') }}</p>
      </template>
      <p v-if="offersRevision" class="law-muted">{{ t('admin.sets.studio.editHelp') }}</p>
    </template>
    <p v-if="adopting" role="status">{{ t('admin.sets.adopt.busy') }}</p>
    <template v-if="adoptionOutcome">
      <p v-if="adoptionOutcome.outcome === 'adopting'" role="status">{{ t('admin.sets.adopt.outcome.adopting') }}</p>
      <p v-else-if="adoptionOutcome.outcome === 'moving'" role="status">
        {{ t('admin.sets.move.outcome', { revision: adoptionOutcome.revision }) }}
      </p>
      <div v-else class="law-alert" role="alert">
        {{ t(`admin.sets.adopt.outcome.${adoptionOutcome.outcome}`) }}
        <!-- The reason is the platform's or the kernel's sentence about documents another account published: text, never markup. -->
        <span v-if="adoptionOutcome.reason" class="law-sets-reason">{{ adoptionOutcome.reason }}</span>
      </div>
    </template>
    <template v-if="outcome">
      <p v-if="'set' in outcome" role="status">{{ outcomeText(outcome) }}</p>
      <div v-else class="law-alert" role="alert">
        {{ t(`admin.sets.outcome.${outcome.outcome}`) }}
        <!-- The platform's reason is about the documents another tool made: text, never markup. -->
        <span v-if="outcome.reason" class="law-sets-reason">{{ outcome.reason }}</span>
      </div>
    </template>
    <!-- Shown for a session too when the list is not: its session is continued or discarded from here alone. -->
    <div v-if="offersStudio || edit" class="law-stack law-sets-studio">
      <h3>{{ t('admin.sets.studio.title') }}</h3>
      <template v-if="offersStudio">
        <p :id="studioHelp" class="law-muted">{{ t('admin.sets.studio.help') }}</p>
        <div class="law-sets-studio-start">
          <label>
            {{ t('admin.sets.studio.base') }}
            <select :value="chosenBase?.iri" :disabled="starting || !!edit" @change="base = ($event.target as HTMLSelectElement).value">
              <option v-for="entry in bases" :key="entry.iri" :value="entry.iri">
                {{ entry.version ? t('admin.sets.metamodelVersion', { name: entry.label, version: entry.version }) : entry.label }}
              </option>
            </select>
          </label>
          <button ref="newButton" type="button" :aria-describedby="studioHelp" :disabled="studioHeld"
            @click="openStudio($event)">{{ t('admin.sets.studio.new') }}</button>
        </div>
      </template>
      <p v-if="starting" role="status">{{ t('admin.sets.studio.starting') }}</p>
      <div v-if="startOutcome && startOutcome.outcome !== 'open'" class="law-alert" role="alert">
        {{ t(`admin.sets.studio.outcome.${startOutcome.outcome}`) }}
        <!-- The reason is the platform's sentence about documents another account published: text, never markup. -->
        <span v-if="startOutcome.reason" class="law-sets-reason">{{ startOutcome.reason }}</span>
      </div>
      <div v-if="edit" class="law-stack law-sets-studio-open">
        <p>
          {{ edit.set ? t('admin.sets.studio.open.revision', { namespace: edit.set.namespace }) : t('admin.sets.studio.open.new') }}
          {{ t('admin.sets.studio.open.help') }}
        </p>
        <p v-if="overtaken">{{ t('admin.sets.studio.open.overtaken', overtaken) }}</p>
        <div class="law-actions">
          <button ref="continueButton" type="button" :disabled="edit.shown || session.metamodelSetBusy"
            @click="session.showStudioEdit()">{{ t('admin.sets.studio.continue') }}</button>
          <button type="button" :disabled="edit.shown || session.metamodelSetBusy" @click="discardStudio">
            {{ t('admin.sets.studio.discard') }}
          </button>
        </div>
      </div>
    </div>
    <form v-if="list?.publish" class="law-stack law-sets-form" @submit.prevent="publish">
      <h3>{{ t('admin.sets.publish.title') }}</h3>
      <label>
        {{ t('admin.sets.publish.files') }}
        <input ref="input" type="file" multiple accept=".ttl,text/turtle" :aria-label="t('admin.sets.publish.files')"
          :aria-describedby="filesHelp" :disabled="session.metamodelSetBusy || !!edit" @change="choose">
        <span :id="filesHelp" class="law-muted">
          {{ t('admin.sets.publish.help') }}
          <template v-if="list.namespace">{{ t('admin.sets.publish.under', { namespace: list.namespace }) }}</template>
        </span>
      </label>
      <p v-if="reading" role="status">{{ t('admin.sets.publish.reading') }}</p>
      <p v-if="readFailed" class="law-alert" role="alert">{{ t('admin.sets.publish.readFailed') }}</p>
      <template v-if="draft">
        <p v-if="studioFed" class="law-muted">{{ t('admin.sets.studio.taken') }}</p>
        <div v-if="draft.problems.length" class="law-alert" role="alert">
          <strong>{{ t('admin.sets.publish.problems') }}</strong>
          <ul>
            <li v-for="(problem, index) in draft.problems" :key="index">{{ problemText(problem) }}</li>
          </ul>
        </div>
        <dl v-if="draft.metamodels.length || draft.namespace" class="law-sets-summary">
          <template v-if="draft.metamodels.length">
            <dt>{{ t('admin.sets.publish.found') }}</dt>
            <dd v-for="metamodel in draft.metamodels" :key="metamodel.iri">
              {{ metamodel.label }} <code class="law-iri">{{ metamodel.iri }}</code>
            </dd>
          </template>
          <template v-if="draft.namespace">
            <dt>{{ t('admin.sets.publish.setAddress') }}</dt>
            <dd><code class="law-iri">{{ draft.namespace }}</code></dd>
          </template>
        </dl>
        <div v-if="draft.documents.length" class="law-table-wrap">
          <table class="law-table">
            <thead><tr>
              <th scope="col">{{ t('admin.sets.publish.file') }}</th>
              <th scope="col">{{ t('admin.sets.publish.answeredAt') }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="document in draft.documents" :key="document.name">
                <th scope="row">{{ document.name }}</th>
                <td><code class="law-iri">{{ document.address }}</code></td>
              </tr>
            </tbody>
          </table>
        </div>
        <template v-if="ready">
          <p v-if="latest" class="law-muted">{{ t('admin.sets.publish.revision', { latest: latest.revision, next: latest.revision + 1 }) }}</p>
          <p :id="publicNotice" class="law-sets-notice">{{ t('admin.sets.publish.public') }}</p>
          <label class="law-sets-confirm">
            <input v-model="confirmed" type="checkbox" :aria-describedby="publicNotice" :disabled="session.metamodelSetBusy">
            {{ t('admin.sets.publish.confirm') }}
          </label>
        </template>
        <!-- The studio's documents go with its session, which is discarded above. -->
        <div v-if="ready || !studioFed" class="law-actions">
          <button v-if="ready" type="submit" class="law-primary" :disabled="!confirmed || waiting">
            {{ t(session.metamodelSetBusy ? 'admin.sets.publish.busy' : 'admin.sets.publish.action') }}
          </button>
          <button v-if="!studioFed" type="button" :disabled="session.metamodelSetBusy" @click="clear">{{ t('admin.sets.publish.clear') }}</button>
        </div>
      </template>
    </form>
    <p v-else-if="list" class="law-muted">{{ t('admin.sets.notOffered') }}</p>
  </section>
</template>
