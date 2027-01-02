<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue';
import { useWorkspace } from '../../app/context';
import type { MessageKey } from '../../i18n';
import { PERSON_NAME_LENGTH, memberMark, type AccountChange } from '../../sources/account';
import { useSessionStore } from '../../stores/session';
import { FORMAT_CHOICES, formatsExample, formatsName } from './format-choices';

// The account's own settings (Req 4.7, WD-96): its name, the model that opens first, and how dates and numbers are
// written. The source keeps them. Each setting has a form of its own, which saves that setting and nothing else.
type Setting = 'name' | 'firstModel' | 'formats';

const { t, config } = useWorkspace();
const session = useSessionStore();
const account = computed(() => session.account);
const busy = computed(() => session.accountBusy || session.accountStatus === 'loading');
const nameHelp = useId();
const firstModelHelp = useId();
const formatsHelp = useId();

// What each form shows follows the account when the stored value changes, and only then. So a save in one form, or a
// change on another page, leaves what the person typed in the other forms.
const name = ref('');
const firstModel = ref('');
const formats = ref('');
watch(() => account.value?.chosenName, chosen => { name.value = chosen ?? ''; }, { immediate: true });
watch(() => account.value?.settings.firstModel, chosen => { firstModel.value = chosen ?? ''; }, { immediate: true });
watch(() => account.value?.settings.formats, chosen => { formats.value = chosen ?? ''; }, { immediate: true });

// How the other members see the account while it has no name of its own choosing.
const withoutName = computed(() => {
  const provider = account.value?.providerName;
  if (provider) return t('settings.nameFromSignIn', { name: provider });
  const actorId = session.capabilities?.identity?.actorId;
  const mark = actorId === undefined ? undefined : memberMark(actorId);
  return mark ? t('settings.nameNone', { member: t('review.authorMember', { mark }) }) : '';
});

// The model that opens first is a choice only where the host's page can open different models: the source lists
// them, and the host gave their addresses, as for the list behind the model's name in the top bar (Req 4.6).
const offersFirstModel = computed(() => !!config.modelAddress && session.offersModelChoices);
const byName = (a: { name: string; id: string }, b: { name: string; id: string }) =>
  a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
const workspaces = computed(() => session.modelChoices.map(workspace => ({
  id: workspace.id,
  name: workspace.name,
  models: workspace.models.map(model => {
    // The open model is listed under the name that the top bar shows, which can be the draft's.
    const label = (model.current === true && session.openModel !== null && session.modelLabel) || model.label || model.id;
    return { id: model.id, name: label === model.id ? label : t('settings.firstModelChoice', { name: label, id: model.id }) };
  }).sort(byName),
})).sort(byName));
const listed = computed(() => new Set(session.modelChoices.flatMap(workspace => workspace.models.map(model => model.id))));
// The model that the account chose and can no longer open. It is known only once the list has been read.
const lostModel = computed(() => {
  const chosen = account.value?.settings.firstModel;
  return chosen !== undefined && session.modelChoicesStatus === 'ready' && !listed.value.has(chosen) ? chosen : undefined;
});
// The field's value needs a choice also while the list is read, and when the list does not have the model.
const unlisted = computed(() => firstModel.value !== '' && !listed.value.has(firstModel.value) ? firstModel.value : undefined);
onMounted(() => { if (offersFirstModel.value) void session.loadModelChoices(); });

// The date and the number that each choice is shown with are those of the moment the screen opened.
const now = new Date();
const formatChoices = computed(() => {
  const chosen = account.value?.settings.formats;
  const tags = chosen === undefined || FORMAT_CHOICES.includes(chosen) ? FORMAT_CHOICES : [...FORMAT_CHOICES, chosen];
  return tags.map(tag => ({ tag, text: `${formatsName(tag, config.locale)} · ${formatsExample(tag, now)}` }));
});

// What the screen last said, under the form that it is about.
const said = ref<{ readonly setting: Setting; readonly text: string; readonly failed: boolean }>();
const saidOf = (setting: Setting) => said.value?.setting === setting ? said.value : undefined;
const INVALID: Readonly<Record<Setting, MessageKey>> = {
  name: 'settings.nameInvalid', firstModel: 'settings.firstModelInvalid', formats: 'settings.invalid',
};

async function save(setting: Setting, change: AccountChange) {
  if (busy.value) return;
  said.value = undefined;
  const outcome = await session.changeAccount(change);
  const text = outcome === 'done' ? t('settings.saved') : outcome === 'invalid' ? t(INVALID[setting]) : t(`settings.${outcome}`);
  said.value = { setting, text, failed: outcome !== 'done' };
  // The platform refuses a model that the account can no longer open. The list then shows which ones it can.
  if (setting === 'firstModel' && outcome === 'invalid') void session.loadModelChoices();
}

function saveName() {
  const wanted = name.value.trim();
  // The platform decides what a name is. What is certain is refused here, without a request.
  if ([...wanted].length > PERSON_NAME_LENGTH || wanted.includes('@')) {
    said.value = { setting: 'name', text: t('settings.nameInvalid'), failed: true };
    return;
  }
  void save('name', { chosenName: wanted === '' ? null : wanted });
}
</script>

<template>
  <section class="law-screen law-settings">
    <h1 tabindex="-1">{{ t('settings.title') }}</h1>
    <p class="law-lede">{{ t('settings.lede') }}</p>
    <p v-if="session.accountStatus === 'loading' && !account" role="status">{{ t('settings.loading') }}</p>
    <div v-if="session.accountStatus === 'error'" class="law-alert" role="alert">
      <p>{{ t('settings.loadError') }}</p>
      <button type="button" @click="session.loadAccount()">{{ t('settings.tryAgain') }}</button>
    </div>
    <p v-if="session.accountStatus === 'none'" class="law-muted">{{ t('settings.none') }}</p>
    <template v-if="account && session.accountStatus !== 'none'">
      <form class="law-panel law-stack" @submit.prevent="saveName">
        <h2>{{ t('settings.name') }}</h2>
        <label class="law-stack">
          {{ t('settings.name') }}
          <input v-model="name" type="text" autocomplete="name" spellcheck="false" :placeholder="account.providerName"
            :aria-label="t('settings.name')" :aria-describedby="nameHelp">
        </label>
        <p :id="nameHelp" class="law-muted">{{ t('settings.nameHelp') }} {{ withoutName }}</p>
        <div class="law-actions">
          <button type="submit" class="law-primary" :disabled="busy"
            :aria-label="t('settings.saveOf', { setting: t('settings.name') })">{{ t('settings.save') }}</button>
          <span v-if="saidOf('name') && !saidOf('name')?.failed" role="status">{{ saidOf('name')?.text }}</span>
        </div>
        <p v-if="saidOf('name')?.failed" class="law-alert" role="alert">{{ saidOf('name')?.text }}</p>
      </form>

      <form v-if="offersFirstModel" class="law-panel law-stack" @submit.prevent="save('firstModel', { settings: { firstModel: firstModel || null } })">
        <h2>{{ t('settings.firstModel') }}</h2>
        <label class="law-stack">
          {{ t('settings.firstModel') }}
          <select v-model="firstModel" :aria-label="t('settings.firstModel')" :aria-describedby="firstModelHelp">
            <option value="">{{ t('settings.firstModelInstallation') }}</option>
            <option v-if="unlisted" :value="unlisted">
              {{ lostModel === unlisted ? t('settings.firstModelLost', { model: unlisted }) : unlisted }}
            </option>
            <optgroup v-for="workspace in workspaces" :key="workspace.id" :label="workspace.name">
              <option v-for="model in workspace.models" :key="model.id" :value="model.id">{{ model.name }}</option>
            </optgroup>
          </select>
        </label>
        <p :id="firstModelHelp" class="law-muted">{{ t('settings.firstModelHelp') }}</p>
        <p v-if="lostModel" class="law-alert" role="status">{{ t('settings.firstModelLostHelp', { model: lostModel }) }}</p>
        <p v-if="session.modelChoicesStatus === 'loading'" class="law-muted" role="status">{{ t('models.loading') }}</p>
        <div v-if="session.modelChoicesStatus === 'error'" class="law-alert" role="alert">
          <p>{{ t('models.failed') }} {{ session.modelChoicesError }}</p>
          <button type="button" @click="session.loadModelChoices()">{{ t('models.tryAgain') }}</button>
        </div>
        <div class="law-actions">
          <button type="submit" class="law-primary" :disabled="busy"
            :aria-label="t('settings.saveOf', { setting: t('settings.firstModel') })">{{ t('settings.save') }}</button>
          <span v-if="saidOf('firstModel') && !saidOf('firstModel')?.failed" role="status">{{ saidOf('firstModel')?.text }}</span>
        </div>
        <p v-if="saidOf('firstModel')?.failed" class="law-alert" role="alert">{{ saidOf('firstModel')?.text }}</p>
      </form>

      <form class="law-panel law-stack" @submit.prevent="save('formats', { settings: { formats: formats || null } })">
        <h2>{{ t('settings.formats') }}</h2>
        <label class="law-stack">
          {{ t('settings.formats') }}
          <select v-model="formats" :aria-label="t('settings.formats')" :aria-describedby="formatsHelp">
            <option value="">{{ t('settings.formatsBrowser', { example: formatsExample(undefined, now) }) }}</option>
            <option v-for="choice in formatChoices" :key="choice.tag" :value="choice.tag">{{ choice.text }}</option>
          </select>
        </label>
        <p :id="formatsHelp" class="law-muted">{{ t('settings.formatsHelp') }}</p>
        <div class="law-actions">
          <button type="submit" class="law-primary" :disabled="busy"
            :aria-label="t('settings.saveOf', { setting: t('settings.formats') })">{{ t('settings.save') }}</button>
          <span v-if="saidOf('formats') && !saidOf('formats')?.failed" role="status">{{ saidOf('formats')?.text }}</span>
        </div>
        <p v-if="saidOf('formats')?.failed" class="law-alert" role="alert">{{ saidOf('formats')?.text }}</p>
      </form>
    </template>
  </section>
</template>
