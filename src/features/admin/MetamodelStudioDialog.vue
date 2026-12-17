<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRaw, useId, watch } from 'vue';
import type { StudioHostProblem, StudioHostReply, StudioHostRequest } from '@linked.archi/metamodel-studio/host';
import { useWorkspace } from '../../app/context';
import type { StudioEdit } from '../../model/studio-edit';
import { useSessionStore } from '../../stores/session';

/**
 * The Metamodel Studio's own page in a frame, to make an extension or the next revision of one (Req 14.2, PD-21).
 * The page is served beside the workspace, on its origin, and is told what to open over a private message port.
 * It keeps nothing itself: the frame lives as long as the session, so closing the dialog hides it, and what the
 * studio shows stays as it was left, with its own history.
 */
const props = defineProps<{ edit: StudioEdit }>();
const { config, t } = useWorkspace();
const session = useSessionStore();
const title = useId();
const dialog = ref<HTMLDialogElement>();
const frame = ref<HTMLIFrameElement>();
const ready = ref(false);
const changed = ref(false);
const taking = ref(false);
const error = ref('');
// Why the studio opened nothing, and what stops it handing its documents over: its own findings.
const refusal = ref<StudioHostProblem>();
const blocked = ref<readonly StudioHostProblem[]>([]);
const entry = new URL('metamodel-studio/index.html?host', new URL(config.assetBase, document.baseURI));
const sameOrigin = entry.origin === location.origin;
const heading = computed(() => props.edit.set
  ? t('admin.sets.studio.heading.revision', { namespace: props.edit.set.namespace })
  : t('admin.sets.studio.heading.new'));
let connectionTimer: ReturnType<typeof setTimeout> | undefined;
let port: MessagePort | undefined;

function show() {
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}

onMounted(() => {
  if (props.edit.shown) show();
  if (!sameOrigin) error.value = t('admin.sets.studio.origin');
});

watch(() => props.edit.shown, shown => {
  if (shown) show();
  else if (dialog.value?.open) dialog.value.close();
});

onBeforeUnmount(() => {
  clearTimeout(connectionTimer);
  port?.close();
  // Closed, not only removed: the browser gives the focus back to where it was.
  if (dialog.value?.open) dialog.value.close();
});

function receive(event: MessageEvent<StudioHostReply>) {
  const reply = event.data;
  clearTimeout(connectionTimer);
  switch (reply.type) {
    case 'ready':
      ready.value = true;
      changed.value = reply.changed;
      error.value = '';
      break;
    case 'refused':
      refusal.value = reply.problem;
      break;
    case 'state':
      changed.value = reply.changed;
      // Once the studio was asked, what still stops it is kept as it is now: the studio says the same in its page.
      if (blocked.value.length) blocked.value = reply.problems;
      break;
    case 'blocked':
      changed.value = reply.changed;
      blocked.value = reply.problems;
      taking.value = false;
      break;
    case 'files':
      if (!taking.value) return;
      taking.value = false;
      changed.value = reply.changed;
      blocked.value = [];
      // What is published is text under a file name: anything else is not the studio's answer.
      if (!Array.isArray(reply.files) || !reply.files.length
          || reply.files.some(file => typeof file?.name !== 'string' || typeof file.text !== 'string')) {
        error.value = t('admin.sets.studio.takeError');
        return;
      }
      session.takeStudioFiles(props.edit.id, reply.files.map(({ name, text }) => ({ name, text })));
      break;
  }
}

function connect() {
  if (!sameOrigin || port || !frame.value?.contentWindow) return;
  const channel = new MessageChannel();
  port = channel.port1;
  port.onmessage = receive;
  // The page takes one message, from the window that frames it, on its own origin.
  frame.value.contentWindow.postMessage(toRaw(props.edit.input), entry.origin, [channel.port2]);
  connectionTimer = setTimeout(() => { error.value = t('admin.sets.studio.loadError'); }, 10000);
}

function take() {
  if (!ready.value || taking.value || !port) return;
  error.value = '';
  taking.value = true;
  const request: StudioHostRequest = { type: 'collect' };
  port.postMessage(request);
}

function close(event?: Event) {
  // The store decides whether the session goes on: the dialog follows what it says.
  event?.preventDefault();
  if (!taking.value) session.hideStudioEdit(props.edit.id, changed.value);
}

function closed() {
  // A browser closes a dialog on a second Escape whatever the page says: the session stays within reach.
  if (props.edit.shown) session.hideStudioEdit(props.edit.id, changed.value);
}

function refusalText(problem: StudioHostProblem): string {
  // What a stored revision would lose is said in the workspace's words; the rest is the studio's own sentence.
  return problem.kind === 'lossy'
    ? t('admin.sets.studio.refused.lossy', { missing: problem.missing?.count ?? 0, extra: problem.extra?.count ?? 0 })
    : t('admin.sets.studio.refused.other', { message: problem.message });
}
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="title" class="law-editing-session law-studio-session" @cancel="close" @close="closed">
    <div class="law-inventory-bulk-heading">
      <h2 :id="title">{{ heading }}</h2>
      <div class="law-actions">
        <button type="button" autofocus :disabled="taking" @click="close()">{{ t('admin.sets.studio.close') }}</button>
        <button type="button" class="law-primary" :disabled="!ready || taking" @click="take">
          {{ t('admin.sets.studio.take') }}
        </button>
      </div>
    </div>
    <p v-if="taking || (!ready && !refusal && !error)" role="status">
      {{ t(taking ? 'admin.sets.studio.taking' : 'admin.sets.studio.loading') }}
    </p>
    <p v-if="error" class="law-alert" role="alert">{{ error }}</p>
    <!-- The studio's sentences are about documents another account may have published: text, never markup. -->
    <p v-if="refusal" class="law-alert" role="alert">{{ refusalText(refusal) }}</p>
    <div v-if="blocked.length" class="law-alert" role="alert">
      {{ t('admin.sets.studio.blocked') }}
      <ul>
        <li v-for="(problem, index) in blocked" :key="index">{{ problem.message }}</li>
      </ul>
    </div>
    <iframe v-if="sameOrigin" ref="frame" :src="entry.href" :title="t('admin.sets.studio.frame')"
      :inert="(!ready && !refusal) || taking" @load="connect"></iframe>
  </dialog>
</template>
