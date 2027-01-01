<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue';
import type { PlatformGraphRole } from '../../sources/model-source';
import type { MemberModel, ModelGrant } from '../../sources/workspace-members';
import {
  DEFAULT_KEY_LIFETIME, KEYS_IN_FORCE, SERVICE_PRINCIPAL_NAME_LENGTH, isServicePrincipalName, keyInForce, keyLifetimes,
  servicePrincipalAccess, servicePrincipalGrant, servicePrincipalGrants, servicePrincipalLevel, servicePrincipalLevels,
  servicePrincipalRoles,
  type IssuedKey, type KeyLifetime, type ServiceKey, type ServicePrincipal, type ServicePrincipalLevel,
  type ServicePrincipalRole, type ServicePrincipalSettings,
} from '../../sources/workspace-service-principals';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import { useFormats } from '../../app/formats';
import { useFormFocus } from './form-focus';

const NEW = 'new';
// A field's name is its label; its help and its effect are its description (Req 15.1).
const nameHelp = useId();
const roleHelp = useId();
const lifetimeHelp = useId();
const keyLifetimeHelp = useId();
const effect = useId();
const keyHelp = useId();
const formTitle = useId();

const session = useSessionStore();
const { t } = useWorkspace();
const formats = useFormats();
const { opened, fallback, enter, leave } = useFormFocus();
const directory = computed(() => session.servicePrincipalDirectory);
const editing = ref<string>();
// The service principal a new key is being issued for.
const keying = ref<string>();
const removing = ref<string>();
const revoking = ref<string>();
// The key just issued: shown once, never stored, dropped on Done, on another form or with the section (Req 14.8, Req 16.2).
const issued = ref<{ readonly name: string; readonly key: IssuedKey }>();
const copied = ref<'copied' | 'select'>();
const keyField = ref<HTMLInputElement>();
const keyLifetime = ref<KeyLifetime>(DEFAULT_KEY_LIFETIME);
// Access is chosen per model, as for members (Req 14.8). The platform's grants per graph stay as they are underneath.
const form = reactive<{ name: string; role: ServicePrincipalRole; levels: Record<string, ServicePrincipalLevel>; lifetime: KeyLifetime }>({
  name: '', role: 'viewer', levels: {}, lifetime: DEFAULT_KEY_LIFETIME,
});
const edited = computed(() => directory.value?.servicePrincipals.find(principal => principal.id === editing.value));
const keyed = computed(() => directory.value?.servicePrincipals.find(principal => principal.id === keying.value));
const validName = computed(() => isServicePrincipalName(form.name.trim()));

// The service principals are the open model's workspace's, read for each model the session opens.
watch(() => session.openModel, () => { void session.loadServicePrincipals(); }, { immediate: true });
// A list replaced by someone else's change no longer matches an open form, and a key no longer listed is not in force.
watch(directory, shown => {
  const principals = shown?.servicePrincipals ?? [];
  const models = shown?.models ?? [];
  if (editing.value && (models.length !== Object.keys(form.levels).length || models.some(model => !form.levels[model.id])
      || (editing.value !== NEW && !principals.some(principal => principal.id === editing.value))))
    editing.value = undefined;
  if (keying.value && !principals.some(principal => principal.id === keying.value)) keying.value = undefined;
  if (removing.value && !principals.some(principal => principal.id === removing.value)) removing.value = undefined;
  if (revoking.value && !principals.some(principal => principal.keys.some(key => key.id === revoking.value))) revoking.value = undefined;
  const key = issued.value?.key;
  if (key && !principals.some(principal => principal.keys.some(listed => listed.id === key.keyId))) issued.value = undefined;
});

/** Ends what a row asks to confirm, and drops the key shown so far. An open form keeps what was typed. */
function clearRows() {
  removing.value = undefined;
  revoking.value = undefined;
  issued.value = undefined;
  copied.value = undefined;
}

/**
 * Opens the form for a service principal or for a new one, in place of the form that was open. If that form is open
 * already, it keeps what was typed and only takes the focus.
 */
function open(event: Event, principal?: ServicePrincipal) {
  const wanted = principal?.id ?? NEW;
  if (editing.value !== wanted) {
    clearRows();
    keying.value = undefined;
    editing.value = wanted;
    form.name = principal?.name ?? '';
    form.role = principal?.role ?? 'viewer';
    form.lifetime = DEFAULT_KEY_LIFETIME;
    form.levels = Object.fromEntries((directory.value?.models ?? [])
      .map(model => [model.id, servicePrincipalLevel(model.id, principal?.grants ?? [])]));
  }
  void enter(event);
}

/** Opens the form that issues a new key, in the same way. */
function openKey(event: Event, principal: ServicePrincipal) {
  if (keying.value !== principal.id) {
    clearRows();
    editing.value = undefined;
    keying.value = principal.id;
    keyLifetime.value = DEFAULT_KEY_LIFETIME;
  }
  void enter(event);
}

function cancel() {
  editing.value = undefined;
  keying.value = undefined;
  void leave();
}

function closeKey() {
  issued.value = undefined;
  copied.value = undefined;
  void leave();
}

function time(value: string): string {
  return new Date(value).toLocaleString(formats.value);
}

function keysInForce(principal: ServicePrincipal): number {
  return principal.keys.filter(key => keyInForce(key)).length;
}

function expiry(key: ServiceKey): string {
  return t(keyInForce(key) ? 'admin.servicePrincipals.key.expires' : 'admin.servicePrincipals.key.expired', { date: time(key.expiresAt) });
}

function formGrants(): ModelGrant[] {
  return servicePrincipalGrants(form.levels, edited.value?.grants ?? []);
}

/** The levels offered for a model: a partial grant only where the service principal has one. */
function offered(model: MemberModel): readonly ServicePrincipalLevel[] {
  return servicePrincipalLevel(model.id, edited.value?.grants ?? []) === 'partial'
    ? [...servicePrincipalLevels, 'partial'] : servicePrincipalLevels;
}

/** A service principal's access to a model, and what it lets the program do with its role. */
function describe(model: MemberModel, role: ServicePrincipalRole, grants: readonly ModelGrant[]): string {
  const { readRoles, writeRoles } = servicePrincipalGrant(model, grants);
  if (!readRoles.length) return t('admin.servicePrincipals.access.none');
  const level = servicePrincipalLevel(model.id, grants);
  const names = (roles: readonly PlatformGraphRole[]) => roles.map(graph => t(`admin.members.graph.${graph}`)).join(', ');
  const held = level === 'partial'
    ? t('admin.servicePrincipals.access.partial', { read: names(readRoles), write: names(writeRoles) || t('admin.members.access.nothing') })
    : t(`admin.servicePrincipals.access.${level === 'change' ? 'change' : 'read'}`);
  const access = servicePrincipalAccess(model, role, grants);
  const can = (['read', 'propose'] as const).filter(operation => access[operation])
    .map(operation => t(`admin.servicePrincipals.can.${operation}`));
  return [held, t('admin.servicePrincipals.can', { operations: can.join(', ') })].join(' ');
}

/** Shows the key that a change issued and gives it the focus, because it is shown only now. Without one, goes back. */
function show(name: string, key: IssuedKey | undefined) {
  issued.value = key && { name, key };
  copied.value = undefined;
  void (key ? enter() : leave());
}

async function save() {
  const id = editing.value;
  const name = form.name.trim();
  if (!id || !isServicePrincipalName(name)) return;
  const settings: ServicePrincipalSettings = { name, role: form.role, grants: formGrants() };
  const lifetime = form.lifetime;
  let key: IssuedKey | undefined;
  const accepted = await session.changeServicePrincipals(async (principals, revision) => {
    if (id !== NEW) return principals.update(revision, id, settings);
    const result = await principals.create(revision, settings, lifetime);
    key = result.key;
    return result.directory;
  });
  if (!accepted) return;
  editing.value = undefined;
  show(name, key);
}

async function issueKey(principal: ServicePrincipal) {
  const lifetime = keyLifetime.value;
  let key: IssuedKey | undefined;
  const accepted = await session.changeServicePrincipals(async (principals, revision) => {
    const result = await principals.issueKey(revision, principal.id, lifetime);
    key = result.key;
    return result.directory;
  });
  if (!accepted) return;
  keying.value = undefined;
  show(principal.name, key);
}

async function revokeKey(principal: ServicePrincipal, keyId: string) {
  if (await session.changeServicePrincipals((principals, revision) => principals.revokeKey(revision, principal.id, keyId)))
    revoking.value = undefined;
}

async function remove(principal: ServicePrincipal) {
  if (await session.changeServicePrincipals((principals, revision) => principals.remove(revision, principal.id)))
    removing.value = undefined;
}

/** Copy where the host allows the clipboard; otherwise select the key for the administrator to copy. */
async function copyKey() {
  const key = issued.value?.key.key;
  if (!key) return;
  try {
    await navigator.clipboard.writeText(key);
    copied.value = 'copied';
  } catch {
    keyField.value?.select();
    copied.value = 'select';
  }
}
</script>
<template>
  <section class="law-panel law-stack law-service-principals">
    <h2>{{ t('admin.servicePrincipals.title') }}</h2>
    <p>{{ t('admin.servicePrincipals.lede') }}</p>
    <p v-if="session.servicePrincipalStatus === 'loading' && !directory" role="status">{{ t('admin.servicePrincipals.loading') }}</p>
    <p v-if="session.servicePrincipalStatus === 'error'" class="law-alert" role="alert">{{ session.servicePrincipalError }}</p>
    <template v-if="directory">
      <!-- Always shown, and above the list, where a long list does not push them out of sight (Req 14.8). -->
      <div class="law-actions">
        <button ref="fallback" type="button" :class="{ 'law-primary': !editing && !keyed && !issued }" :disabled="session.busy"
          @click="open($event)">{{ t('admin.servicePrincipals.add') }}</button>
        <button type="button" :disabled="session.busy || session.servicePrincipalStatus === 'loading'" @click="session.loadServicePrincipals()">
          {{ t('admin.servicePrincipals.reload') }}
        </button>
      </div>
      <form v-if="keyed" ref="opened" class="law-stack law-service-principals-form" :aria-labelledby="formTitle"
        @submit.prevent="issueKey(keyed)">
        <h3 :id="formTitle">{{ t('admin.servicePrincipals.newKeyOf', { name: keyed.name }) }}</h3>
        <label>
          {{ t('admin.servicePrincipals.lifetime') }}
          <select v-model="keyLifetime" :aria-label="t('admin.servicePrincipals.lifetime')" :aria-describedby="keyLifetimeHelp">
            <option v-for="days in keyLifetimes" :key="days" :value="days">{{ t(`admin.servicePrincipals.lifetime.${days}`) }}</option>
          </select>
          <span :id="keyLifetimeHelp" class="law-muted">{{ t('admin.servicePrincipals.lifetimeHelp') }}</span>
        </label>
        <div class="law-actions">
          <button type="submit" class="law-primary" :disabled="session.busy">{{ t('admin.servicePrincipals.issueKey') }}</button>
          <button type="button" :disabled="session.busy" @click="cancel">{{ t('action.cancel') }}</button>
        </div>
      </form>
      <form v-else-if="editing" ref="opened" class="law-stack law-service-principals-form" :aria-labelledby="formTitle"
        @submit.prevent="save">
        <h3 :id="formTitle">{{ edited ? t('admin.servicePrincipals.editOf', { name: edited.name }) : t('admin.servicePrincipals.add') }}</h3>
        <label>
          {{ t('admin.servicePrincipals.name') }}
          <input v-model="form.name" type="text" required :maxlength="SERVICE_PRINCIPAL_NAME_LENGTH" autocomplete="off"
            :aria-label="t('admin.servicePrincipals.name')" :aria-describedby="nameHelp">
          <span :id="nameHelp" class="law-muted">{{ t('admin.servicePrincipals.nameHelp') }}</span>
        </label>
        <label>
          {{ t('admin.servicePrincipals.role') }}
          <select v-model="form.role" :aria-label="t('admin.servicePrincipals.role')" :aria-describedby="roleHelp">
            <option v-for="role in servicePrincipalRoles" :key="role" :value="role">{{ t(`admin.servicePrincipals.role.${role}`) }}</option>
          </select>
          <span :id="roleHelp" class="law-muted">{{ t(`admin.servicePrincipals.roleHelp.${form.role}`) }}</span>
        </label>
        <fieldset class="law-service-principals-grant">
          <legend>{{ t('admin.servicePrincipals.models') }}</legend>
          <p v-if="!directory.models.length" class="law-muted">{{ t('admin.members.noModels') }}</p>
          <div v-for="(model, index) in directory.models" :key="model.id" class="law-service-principals-model">
            <label>
              {{ t('admin.servicePrincipals.modelAccess', { model: model.id }) }}
              <select v-model="form.levels[model.id]" :aria-label="t('admin.servicePrincipals.modelAccess', { model: model.id })"
                :aria-describedby="`${effect}-${index}`">
                <option v-for="level in offered(model)" :key="level" :value="level">{{ t(`admin.servicePrincipals.level.${level}`) }}</option>
              </select>
            </label>
            <p :id="`${effect}-${index}`" class="law-service-principals-effect">
              {{ describe(model, form.role, formGrants()) }}
              <span v-if="!model.editingEnabled" class="law-muted">{{ t('admin.members.readOnlyModel') }}</span>
            </p>
          </div>
        </fieldset>
        <label v-if="!edited">
          {{ t('admin.servicePrincipals.lifetime') }}
          <select v-model="form.lifetime" :aria-label="t('admin.servicePrincipals.lifetime')" :aria-describedby="lifetimeHelp">
            <option v-for="days in keyLifetimes" :key="days" :value="days">{{ t(`admin.servicePrincipals.lifetime.${days}`) }}</option>
          </select>
          <span :id="lifetimeHelp" class="law-muted">{{ t('admin.servicePrincipals.lifetimeHelp') }}</span>
        </label>
        <div class="law-actions">
          <button type="submit" class="law-primary" :disabled="session.busy || !validName">
            {{ edited ? t('admin.servicePrincipals.save') : t('admin.servicePrincipals.create') }}
          </button>
          <button type="button" :disabled="session.busy" @click="cancel">{{ t('action.cancel') }}</button>
        </div>
      </form>
      <div v-else-if="issued" ref="opened" class="law-service-principals-key law-stack" role="status">
        <h3>{{ t('admin.servicePrincipals.issued.title', { name: issued.name }) }}</h3>
        <label>
          {{ t('admin.servicePrincipals.issued.label') }}
          <input ref="keyField" type="text" readonly :value="issued.key.key" spellcheck="false" autocomplete="off"
            :aria-label="t('admin.servicePrincipals.issued.label')" :aria-describedby="keyHelp" @focus="keyField?.select()">
          <span :id="keyHelp" class="law-muted">{{ t('admin.servicePrincipals.issued.help', { date: time(issued.key.expiresAt) }) }}</span>
        </label>
        <div class="law-actions">
          <button type="button" class="law-primary" @click="copyKey">{{ t('admin.servicePrincipals.issued.copy') }}</button>
          <button type="button" @click="closeKey">{{ t('admin.servicePrincipals.issued.done') }}</button>
          <span v-if="copied" class="law-muted">{{ t(`admin.servicePrincipals.issued.${copied}`) }}</span>
        </div>
      </div>
      <p v-if="!directory.servicePrincipals.length" class="law-muted">{{ t('admin.servicePrincipals.none') }}</p>
      <div v-else class="law-table-wrap">
        <table class="law-table">
          <thead><tr>
            <th scope="col">{{ t('admin.servicePrincipals.name') }}</th>
            <th scope="col">{{ t('admin.servicePrincipals.role') }}</th>
            <th scope="col">{{ t('admin.servicePrincipals.models') }}</th>
            <th scope="col">{{ t('admin.servicePrincipals.keys') }}</th>
            <th scope="col">{{ t('admin.servicePrincipals.actions') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="principal in directory.servicePrincipals" :key="principal.id">
              <th scope="row">
                <span class="law-service-principals-name">{{ principal.name }}</span>
                <span class="law-service-principals-created law-muted">
                  {{ t('admin.servicePrincipals.created', { date: time(principal.createdAt) }) }}
                </span>
              </th>
              <td>{{ t(`admin.servicePrincipals.role.${principal.role}`) }}</td>
              <td>
                <p v-if="!directory.models.length" class="law-muted">{{ t('admin.members.noModels') }}</p>
                <ul v-else class="law-service-principals-models">
                  <li v-for="model in directory.models" :key="model.id">
                    <strong>{{ model.id }}</strong> {{ describe(model, principal.role, principal.grants) }}
                  </li>
                </ul>
              </td>
              <td>
                <p v-if="!principal.keys.length" class="law-muted">{{ t('admin.servicePrincipals.noKeys') }}</p>
                <ul v-else class="law-service-principals-keys">
                  <li v-for="key in principal.keys" :key="key.id">
                    <code>{{ key.hint }}</code>
                    <time :datetime="key.expiresAt">{{ expiry(key) }}</time>
                    <time v-if="key.lastUsedAt" :datetime="key.lastUsedAt" class="law-muted">
                      {{ t('admin.servicePrincipals.key.lastUsed', { date: time(key.lastUsedAt) }) }}
                    </time>
                    <span v-else class="law-muted">{{ t('admin.servicePrincipals.key.notUsed') }}</span>
                    <span v-if="revoking === key.id" class="law-actions">
                      <button type="button" class="law-danger" :disabled="session.busy" @click="revokeKey(principal, key.id)">
                        {{ t('admin.servicePrincipals.confirmRevokeKey') }}
                      </button>
                      <button type="button" :disabled="session.busy" @click="revoking = undefined">{{ t('action.cancel') }}</button>
                    </span>
                    <button v-else type="button" :disabled="session.busy"
                      :aria-label="t('admin.servicePrincipals.revokeKeyOf', { hint: key.hint, name: principal.name })"
                      @click="clearRows(); revoking = key.id">{{ t('admin.servicePrincipals.revokeKey') }}</button>
                  </li>
                </ul>
                <p v-if="keysInForce(principal) >= KEYS_IN_FORCE" class="law-muted">{{ t('admin.servicePrincipals.keyLimit') }}</p>
              </td>
              <td>
                <div v-if="removing === principal.id" class="law-actions">
                  <button type="button" class="law-danger" :disabled="session.busy" @click="remove(principal)">
                    {{ t('admin.servicePrincipals.confirmRemove') }}
                  </button>
                  <button type="button" :disabled="session.busy" @click="removing = undefined">{{ t('action.cancel') }}</button>
                </div>
                <div v-else class="law-actions">
                  <button type="button" :disabled="session.busy" :aria-label="t('admin.servicePrincipals.editOf', { name: principal.name })"
                    @click="open($event, principal)">{{ t('admin.servicePrincipals.edit') }}</button>
                  <button type="button" :disabled="session.busy || keysInForce(principal) >= KEYS_IN_FORCE"
                    :aria-label="t('admin.servicePrincipals.newKeyOf', { name: principal.name })"
                    @click="openKey($event, principal)">{{ t('admin.servicePrincipals.newKey') }}</button>
                  <button type="button" :disabled="session.busy" :aria-label="t('admin.servicePrincipals.removeOf', { name: principal.name })"
                    @click="clearRows(); removing = principal.id">{{ t('action.remove') }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
