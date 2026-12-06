<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import type { SessionOpen, SessionReply, SessionRequest } from '@linked.archi/la-gram-session';
import { useWorkspace } from '../../app/context';
import { useSessionStore } from '../../stores/session';

const props = defineProps<{ input: SessionOpen }>();
const emit = defineEmits<{ close: [] }>();
const { config, t } = useWorkspace();
const session = useSessionStore();
const title = useId();
const dialog = ref<HTMLDialogElement>();
const frame = ref<HTMLIFrameElement>();
const ready = ref(false);
const applying = ref(false);
const error = ref('');
const entry = new URL('la-gram-session/index.html', new URL(config.assetBase, document.baseURI));
const sameOrigin = entry.origin === location.origin;
let connectionTimer: ReturnType<typeof setTimeout> | undefined;
let port: MessagePort | undefined;

onMounted(() => {
  dialog.value?.showModal();
  if (!sameOrigin) error.value = t('diagrams.sessionOrigin');
});

onBeforeUnmount(() => {
  clearTimeout(connectionTimer);
  port?.close();
  session.closeStagedEdit(props.input);
});

async function receive(event: MessageEvent<SessionReply>) {
  const reply = event.data;
  clearTimeout(connectionTimer);
  switch (reply.type) {
    case 'connected':
      break;
    case 'ready':
      ready.value = true;
      error.value = '';
      break;
    case 'error':
      error.value = reply.message;
      applying.value = false;
      break;
    case 'snapshot':
      if (!applying.value) return;
      if (await session.applyStagedEdit(props.input, reply)) close();
      else error.value = session.actionError || t('diagrams.sessionApplyError');
      applying.value = false;
      break;
  }
}

function connect() {
  if (!sameOrigin || port || !frame.value?.contentWindow) return;
  const channel = new MessageChannel();
  port = channel.port1;
  port.onmessage = receive;
  frame.value.contentWindow.postMessage(props.input, entry.origin, [channel.port2]);
  connectionTimer = setTimeout(() => { error.value = t('diagrams.sessionLoadError'); }, 10000);
}

async function apply() {
  if (!ready.value || applying.value || !port) return;
  error.value = '';
  applying.value = true;
  await nextTick();
  const request: SessionRequest = { type: 'collect' };
  port.postMessage(request);
}

function close() {
  dialog.value?.close();
  emit('close');
}

function cancel(event?: Event) {
  event?.preventDefault();
  if (!applying.value) close();
}
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="title" class="law-editing-session" @cancel="cancel">
    <div class="law-inventory-bulk-heading">
      <h2 :id="title">{{ t('diagrams.editInLaGram') }}</h2>
      <div class="law-actions">
        <button type="button" autofocus :disabled="applying" @click="cancel()">{{ t('action.cancel') }}</button>
        <button type="button" class="law-primary" :disabled="!ready || applying" @click="apply">
          {{ t('diagrams.sessionApply') }}
        </button>
      </div>
    </div>
    <p v-if="applying || (!ready && !error)" role="status">
      {{ t(applying ? 'diagrams.sessionApplying' : 'diagrams.sessionLoading') }}
    </p>
    <p v-if="error" class="law-alert" role="alert">{{ error }}</p>
    <iframe v-if="sameOrigin" ref="frame" :src="entry.href" :title="t('diagrams.sessionFrame')"
      :inert="!ready || applying" @load="connect"></iframe>
  </dialog>
</template>
