<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue';
import type { PlatformGraphRole } from '../../sources/model-source';
import {
  accessLevel, accessLevels, effectiveGrant, levelGrants, memberAccess, roleLevel, workspaceRoles,
  type AccessLevel, type CreatedInvitation, type MemberModel, type MemberSettings, type ModelGrant, type WorkspaceMember,
  type WorkspaceRole,
} from '../../sources/workspace-members';
import { useSessionStore } from '../../stores/session';
import { useWorkspace } from '../../app/context';
import { useFormats } from '../../app/formats';
import { useFormFocus } from './form-focus';

const NEW = 'new';
const INVITE = 'invite';
// A field's name is its label; its help and its effect are its description (Req 15.1).
const subjectHelp = useId();
const emailHelp = useId();
const roleHelp = useId();
const effect = useId();
const linkHelp = useId();
const allModelsHelp = useId();
const formTitle = useId();

const session = useSessionStore();
const { t } = useWorkspace();
const formats = useFormats();
const { opened, fallback, enter, leave } = useFormFocus();
const directory = computed(() => session.memberDirectory);
const editing = ref<string>();
const removing = ref<string>();
const revoking = ref<string>();
// The link of the invitation just made: shown once, never stored (Req 14.4).
const created = ref<CreatedInvitation>();
const copied = ref<'copied' | 'select'>();
const linkField = ref<HTMLInputElement>();
// Access is chosen per model (Req 14.4). The platform's grants per graph stay as they are underneath.
const form = reactive<{
  subject: string; email: string; role: WorkspaceRole;
  /** Gives access to each model as the role allows, in place of `levels`. */
  allModels: boolean; levels: Record<string, AccessLevel>;
}>({
  subject: '', email: '', role: 'viewer', allModels: false, levels: {},
});
const edited = computed(() => directory.value?.members.find(member => member.id === editing.value));

// The members are the open model's workspace's, read for each model the session opens: a branch, a newer version.
watch(() => session.openModel, () => { void session.loadMembers(); }, { immediate: true });
// A list replaced by someone else's change no longer matches an open form.
watch(directory, shown => {
  const models = shown?.models ?? [];
  if (editing.value && (models.length !== Object.keys(form.levels).length || models.some(model => !form.levels[model.id])
      || (editing.value !== NEW && editing.value !== INVITE && !shown?.members.some(member => member.id === editing.value))))
    editing.value = undefined;
  if (removing.value && !shown?.members.some(member => member.id === removing.value)) removing.value = undefined;
  if (revoking.value && !shown?.invitations?.some(invitation => invitation.id === revoking.value)) revoking.value = undefined;
  // The link of an invitation that is no longer listed does not work. A list that could not be read says nothing of it.
  if (shown && created.value && !shown.invitations?.some(invitation => invitation.id === created.value?.id)) created.value = undefined;
});

/**
 * Opens the form for a member, for a new member or for an invitation, in place of the form that was open. If that
 * form is open already, it keeps what was typed and only takes the focus.
 */
function open(event: Event, member?: WorkspaceMember, mode: typeof NEW | typeof INVITE = NEW) {
  const wanted = member?.id ?? mode;
  if (editing.value !== wanted) {
    removing.value = undefined;
    revoking.value = undefined;
    created.value = undefined;
    editing.value = wanted;
    form.subject = '';
    form.email = '';
    form.role = member?.role ?? 'viewer';
    form.allModels = false;
    form.levels = Object.fromEntries((directory.value?.models ?? []).map(model => [model.id, accessLevel(model.id, member?.grants ?? [])]));
  }
  void enter(event);
}

function cancel() {
  editing.value = undefined;
  void leave();
}

function closeLink() {
  created.value = undefined;
  void leave();
}

/** How the list names an account: the address its provider verified, else the subject it issued. */
function accountName(member: WorkspaceMember): string {
  return member.email ?? member.subject;
}

function time(value: string): string {
  return new Date(value).toLocaleString(formats.value);
}

const formLevels = computed((): Readonly<Record<string, AccessLevel>> => form.allModels
  ? Object.fromEntries(Object.keys(form.levels).map(id => [id, roleLevel(form.role)])) : form.levels);

function formGrants(): ModelGrant[] {
  return levelGrants(formLevels.value, edited.value?.grants ?? []);
}

/** The levels offered for a model: a partial grant only where the member has one. */
function offered(model: MemberModel): readonly AccessLevel[] {
  return accessLevel(model.id, edited.value?.grants ?? []) === 'partial' ? [...accessLevels, 'partial'] : accessLevels;
}

function levelName(model: MemberModel, level: AccessLevel): string {
  if (level !== 'default') return t(`admin.members.level.${level}`);
  return t(model.requireGraphGrants ? 'admin.members.level.defaultDenied' : 'admin.members.level.defaultOpen');
}

/** A member's access to a model, and what it lets them do in the workspace with their role. */
function describe(model: MemberModel, role: WorkspaceRole, grants: readonly ModelGrant[]): string {
  const level = accessLevel(model.id, grants);
  const { readRoles, writeRoles } = effectiveGrant(model, grants);
  if (!readRoles.length) return t(level === 'default' ? 'admin.members.access.needsGrant' : 'admin.members.access.none');
  const names = (roles: readonly PlatformGraphRole[]) => roles.map(graph => t(`admin.members.graph.${graph}`)).join(', ');
  const held = level === 'partial'
    ? t('admin.members.access.partial', { read: names(readRoles), write: names(writeRoles) || t('admin.members.access.nothing') })
    : t(`admin.members.access.${level}`);
  const access = memberAccess(model, role, grants);
  const can = (['open', 'diagram', 'submit', 'publish'] as const).filter(operation => access[operation])
    .map(operation => t(`admin.members.can.${operation}`));
  return [held, can.length ? t('admin.members.can', { operations: can.join(', ') }) : t('admin.members.can.nothing')].join(' ');
}

async function save() {
  const settings: MemberSettings = { role: form.role, grants: formGrants() };
  const id = editing.value;
  const subject = form.subject.trim();
  const email = form.email.trim();
  if (!id || (id === NEW && !subject) || (id === INVITE && !email)) return;
  let invitation: CreatedInvitation | undefined;
  const accepted = await session.changeMembers(async (members, revision) => {
    if (id === NEW) return members.add(revision, subject, settings);
    if (id !== INVITE) return members.update(revision, id, settings);
    const result = await members.invite(revision, email, settings);
    invitation = result.invitation;
    return result.directory;
  });
  if (!accepted) return;
  editing.value = undefined;
  created.value = invitation;
  copied.value = undefined;
  // The link is shown only now, so the focus goes to it. Otherwise it goes back to the button that opened the form.
  void (invitation ? enter() : leave());
}

async function remove(id: string) {
  if (await session.changeMembers((members, revision) => members.remove(revision, id))) removing.value = undefined;
}

async function revoke(id: string) {
  if (await session.changeMembers((members, revision) => members.revokeInvitation(revision, id))) revoking.value = undefined;
}

/** Copy where the host allows the clipboard; otherwise select the link for the administrator to copy. */
async function copyLink() {
  const link = created.value?.link;
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    copied.value = 'copied';
  } catch {
    linkField.value?.select();
    copied.value = 'select';
  }
}
</script>
<template>
  <section class="law-panel law-stack law-members">
    <h2>{{ t('admin.members.title') }}</h2>
    <p>{{ t('admin.members.lede') }}</p>
    <p v-if="session.memberStatus === 'loading' && !directory" role="status">{{ t('admin.members.loading') }}</p>
    <p v-if="session.memberStatus === 'error'" class="law-alert" role="alert">{{ session.memberError }}</p>
    <template v-if="directory">
      <!-- Always shown, and above the lists, where a long list does not push them out of sight (Req 14.4). -->
      <div class="law-actions">
        <button v-if="directory.invitations" type="button" :class="{ 'law-primary': !editing && !created }" :disabled="session.busy"
          @click="open($event, undefined, INVITE)">
          {{ t('admin.members.invite') }}
        </button>
        <button ref="fallback" type="button" :class="{ 'law-primary': !editing && !directory.invitations }" :disabled="session.busy"
          @click="open($event)">
          {{ t('admin.members.add') }}
        </button>
        <button type="button" :disabled="session.busy || session.memberStatus === 'loading'" @click="session.loadMembers()">
          {{ t('admin.members.reload') }}
        </button>
      </div>
      <form v-if="editing" ref="opened" class="law-stack law-members-form" :aria-labelledby="formTitle" @submit.prevent="save">
        <h3 :id="formTitle">{{ edited ? t('admin.members.editOf', { account: accountName(edited) })
          : t(editing === INVITE ? 'admin.members.invite' : 'admin.members.add') }}</h3>
        <label v-if="editing === INVITE">
          {{ t('admin.members.email') }}
          <input v-model="form.email" type="email" required maxlength="254" autocomplete="off" spellcheck="false"
            :aria-label="t('admin.members.email')" :aria-describedby="emailHelp">
          <span :id="emailHelp" class="law-muted">{{ t('admin.members.emailHelp') }}</span>
        </label>
        <label v-else-if="!edited">
          {{ t('admin.members.subject') }}
          <input v-model="form.subject" type="text" required maxlength="255" autocomplete="off" spellcheck="false"
            :aria-label="t('admin.members.subject')" :aria-describedby="subjectHelp">
          <span :id="subjectHelp" class="law-muted">{{ t('admin.members.subjectHelp') }}</span>
        </label>
        <label>
          {{ t('admin.members.role') }}
          <select v-model="form.role" :aria-label="t('admin.members.role')" :aria-describedby="roleHelp">
            <option v-for="role in workspaceRoles" :key="role" :value="role">{{ t(`admin.members.role.${role}`) }}</option>
          </select>
          <span :id="roleHelp" class="law-muted">{{ t(`admin.members.roleHelp.${form.role}`) }}</span>
        </label>
        <p v-if="edited?.self && form.role !== 'administrator'" class="law-alert" role="status">{{ t('admin.members.selfDemotion') }}</p>
        <fieldset class="law-members-grant">
          <legend>{{ t('admin.members.models') }}</legend>
          <p v-if="!directory.models.length" class="law-muted">{{ t('admin.members.noModels') }}</p>
          <!-- With one model this choice would say the same as the model's own. -->
          <div v-if="directory.models.length > 1" class="law-members-all">
            <label>
              <input v-model="form.allModels" type="checkbox" :aria-describedby="allModelsHelp">
              {{ t('admin.members.allModels') }}
            </label>
            <span :id="allModelsHelp" class="law-muted">{{ t('admin.members.allModelsHelp', { count: directory.models.length }) }}</span>
          </div>
          <div v-for="(model, index) in directory.models" :key="model.id" class="law-members-model">
            <label>
              {{ t('admin.members.modelAccess', { model: model.id }) }}
              <select :value="formLevels[model.id]" :disabled="form.allModels"
                @change="form.levels[model.id] = ($event.target as HTMLSelectElement).value as AccessLevel" :aria-label="t('admin.members.modelAccess', { model: model.id })"
                :aria-describedby="`${effect}-${index}`">
                <option v-for="level in offered(model)" :key="level" :value="level">{{ levelName(model, level) }}</option>
              </select>
            </label>
            <p :id="`${effect}-${index}`" class="law-members-effect">
              {{ describe(model, form.role, formGrants()) }}
              <span v-if="!model.editingEnabled" class="law-muted">{{ t('admin.members.readOnlyModel') }}</span>
            </p>
          </div>
        </fieldset>
        <div class="law-actions">
          <button type="submit" class="law-primary" :disabled="session.busy">
            {{ edited ? t('admin.members.save') : t(editing === INVITE ? 'admin.members.createInvitation' : 'admin.members.addAccount') }}
          </button>
          <button type="button" :disabled="session.busy" @click="cancel">{{ t('action.cancel') }}</button>
        </div>
      </form>
      <div v-else-if="created" ref="opened" class="law-members-link law-stack" role="status">
        <h3>{{ t('admin.members.link.title', { email: created.email }) }}</h3>
        <label>
          {{ t('admin.members.link.label') }}
          <input ref="linkField" type="text" readonly :value="created.link" spellcheck="false"
            :aria-label="t('admin.members.link.label')" :aria-describedby="linkHelp" @focus="linkField?.select()">
          <span :id="linkHelp" class="law-muted">{{ t('admin.members.link.help', { date: time(created.expiresAt) }) }}</span>
        </label>
        <div class="law-actions">
          <button type="button" class="law-primary" @click="copyLink">{{ t('admin.members.link.copy') }}</button>
          <button type="button" @click="closeLink">{{ t('admin.members.link.done') }}</button>
          <span v-if="copied" class="law-muted">{{ t(`admin.members.link.${copied}`) }}</span>
        </div>
      </div>
      <div class="law-table-wrap">
        <table class="law-table">
          <thead><tr>
            <th scope="col">{{ t('admin.members.account') }}</th>
            <th scope="col">{{ t('admin.members.role') }}</th>
            <th scope="col">{{ t('admin.members.models') }}</th>
            <th scope="col">{{ t('admin.members.lastSignIn') }}</th>
            <th scope="col">{{ t('admin.members.actions') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="member in directory.members" :key="member.id">
              <th scope="row">
                <span v-if="member.name" class="law-members-name">{{ member.name }}</span>
                <span v-if="member.email" class="law-members-email">{{ member.email }}</span>
                <code>{{ member.subject }}</code>
                <span v-if="member.self" class="law-members-self">{{ t('admin.members.self') }}</span>
                <span class="law-members-issuer law-muted">{{ member.issuer }}</span>
              </th>
              <td>{{ t(`admin.members.role.${member.role}`) }}</td>
              <td>
                <p v-if="!directory.models.length" class="law-muted">{{ t('admin.members.noModels') }}</p>
                <ul v-else class="law-members-models">
                  <li v-for="model in directory.models" :key="model.id">
                    <strong>{{ model.id }}</strong> {{ describe(model, member.role, member.grants) }}
                  </li>
                </ul>
              </td>
              <td>
                <time v-if="member.lastSignInAt" :datetime="member.lastSignInAt">{{ time(member.lastSignInAt) }}</time>
                <span v-else class="law-muted">{{ t('admin.members.notSignedIn') }}</span>
              </td>
              <td>
                <div v-if="removing === member.id" class="law-actions">
                  <button type="button" class="law-danger" :disabled="session.busy" @click="remove(member.id)">
                    {{ t('admin.members.confirmRemove') }}
                  </button>
                  <button type="button" :disabled="session.busy" @click="removing = undefined">{{ t('action.cancel') }}</button>
                </div>
                <div v-else class="law-actions">
                  <button type="button" :disabled="session.busy" :aria-label="t('admin.members.editOf', { account: accountName(member) })"
                    @click="open($event, member)">{{ t('admin.members.edit') }}</button>
                  <button type="button" :disabled="session.busy" :aria-label="t('admin.members.removeOf', { account: accountName(member) })"
                    @click="revoking = undefined; removing = member.id">{{ t('action.remove') }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <template v-if="directory.invitations?.length">
        <h3>{{ t('admin.members.invitations') }}</h3>
        <div class="law-table-wrap">
          <table class="law-table">
            <thead><tr>
              <th scope="col">{{ t('admin.members.invitations.address') }}</th>
              <th scope="col">{{ t('admin.members.role') }}</th>
              <th scope="col">{{ t('admin.members.models') }}</th>
              <th scope="col">{{ t('admin.members.invitations.expires') }}</th>
              <th scope="col">{{ t('admin.members.actions') }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="invitation in directory.invitations" :key="invitation.id">
                <th scope="row">{{ invitation.email }}</th>
                <td>{{ t(`admin.members.role.${invitation.role}`) }}</td>
                <td>
                  <p v-if="!directory.models.length" class="law-muted">{{ t('admin.members.noModels') }}</p>
                  <ul v-else class="law-members-models">
                    <li v-for="model in directory.models" :key="model.id">
                      <strong>{{ model.id }}</strong> {{ describe(model, invitation.role, invitation.grants) }}
                    </li>
                  </ul>
                </td>
                <td><time :datetime="invitation.expiresAt">{{ time(invitation.expiresAt) }}</time></td>
                <td>
                  <div v-if="revoking === invitation.id" class="law-actions">
                    <button type="button" class="law-danger" :disabled="session.busy" @click="revoke(invitation.id)">
                      {{ t('admin.members.confirmRevoke') }}
                    </button>
                    <button type="button" :disabled="session.busy" @click="revoking = undefined">{{ t('action.cancel') }}</button>
                  </div>
                  <button v-else type="button" :disabled="session.busy"
                    :aria-label="t('admin.members.revokeOf', { email: invitation.email })"
                    @click="removing = undefined; revoking = invitation.id">{{ t('admin.members.revoke') }}</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>
  </section>
</template>
